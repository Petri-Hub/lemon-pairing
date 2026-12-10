pub mod config;
pub mod loopback;
pub mod metrics;
pub mod policy;
pub mod protocol;
pub mod relay;
pub mod state;
pub mod studio_mcp;

use crate::config::{
    computed_machine_label, config_path, detect_os_name, load_config, sanitize_profile_name,
    save_config, AppConfig, ThreadPairing, DEFAULT_PAGE_PORT,
};
use crate::metrics::SelfMetrics;
use crate::protocol::{normalize_pairing_code, StudioTool};
use crate::relay::{claim_pairing_code, run_thread_worker, WorkerCallbacks};
use crate::state::{
    AppSnapshot, LogRing, MetricsSnapshot, RuntimeMap, StudioView, ThreadConnectionStatus,
    ThreadRuntime, ThreadView,
};
use crate::studio_mcp::{resolve_studio_command, StudioMcp};
use chrono::Utc;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tokio::sync::{watch, Mutex};
use tokio::task::JoinHandle;
use uuid::Uuid;

const STUDIO_POLL_BRIDGE_READY: Duration = Duration::from_secs(10);
const STUDIO_POLL_OFFLINE: Duration = Duration::from_secs(30);
const ACTIVITY_PERSIST_INTERVAL: Duration = Duration::from_secs(15);

struct Core {
    app: AppHandle,
    config_file: PathBuf,
    page_port: u16,
    config: RwLock<AppConfig>,
    runtimes: RwLock<RuntimeMap>,
    last_activity_saved: RwLock<HashMap<String, Instant>>,
    workers: Mutex<HashMap<String, JoinHandle<()>>>,
    studio: Arc<StudioMcp>,
    tools_tx: watch::Sender<Vec<StudioTool>>,
    open_studios: AtomicUsize,
    studio_error: RwLock<Option<String>>,
    logs: RwLock<LogRing>,
    metrics: Mutex<SelfMetrics>,
    quitting: AtomicBool,
}

impl Core {
    fn log(&self, level: &str, message: impl Into<String>) {
        let msg = message.into();
        if let Ok(mut logs) = self.logs.write() {
            logs.push(level, msg);
        }
        self.emit_state();
    }

    fn emit_state(&self) {
        if self.app.get_webview_window("main").is_some() {
            let _ = self.app.emit("state-changed", ());
        }
    }

    fn set_thread_status(
        &self,
        id: &str,
        status: ThreadConnectionStatus,
        connection_id: Option<String>,
        last_error: Option<String>,
    ) {
        if let Ok(mut rt) = self.runtimes.write() {
            rt.insert(
                id.to_string(),
                ThreadRuntime {
                    status,
                    connection_id,
                    last_error,
                },
            );
        }
        self.emit_state();
    }

    fn record_thread_activity(&self, id: &str) {
        let now_iso = Utc::now().to_rfc3339();
        let should_persist = self
            .last_activity_saved
            .read()
            .ok()
            .and_then(|m| m.get(id).copied())
            .map_or(true, |prev| prev.elapsed() >= ACTIVITY_PERSIST_INTERVAL);

        if let Ok(mut cfg) = self.config.write() {
            if let Some(entry) = cfg.threads.iter_mut().find(|t| t.id == id) {
                entry.last_used_at = Some(now_iso);
                if should_persist {
                    if save_config(&self.config_file, &cfg).is_ok() {
                        if let Ok(mut saved) = self.last_activity_saved.write() {
                            saved.insert(id.to_string(), Instant::now());
                        }
                    }
                }
            }
        }
        self.emit_state();
    }

    async fn snapshot(&self) -> AppSnapshot {
        let cfg = self.config.read().map(|g| g.clone()).unwrap_or_default();
        let rt_map = self.runtimes.read().map(|g| g.clone()).unwrap_or_default();
        let logs = self
            .logs
            .read()
            .map(|g| g.list())
            .unwrap_or_default();
        let studio_err = self
            .studio_error
            .read()
            .ok()
            .and_then(|g| g.clone());
        let tools = self.tools_tx.borrow().clone();
        let bridge_ready = !tools.is_empty();
        let open_studios = self.open_studios.load(Ordering::Relaxed);
        let (cmd_display, auto_detected) = self.studio.command_info().await;
        let os_name = detect_os_name();
        let machine_label = computed_machine_label(cfg.profile_name.as_deref());

        let threads = cfg
            .threads
            .into_iter()
            .map(|t| {
                let rt = rt_map.get(&t.id).cloned().unwrap_or_else(|| ThreadRuntime {
                    status: if t.enabled {
                        ThreadConnectionStatus::Connecting
                    } else {
                        ThreadConnectionStatus::Paused
                    },
                    connection_id: None,
                    last_error: None,
                });
                ThreadView {
                    id: t.id,
                    thread_id: t.thread_id,
                    label: t.label,
                    relay_url: t.relay_url,
                    enabled: t.enabled,
                    paired_at: t.paired_at,
                    last_used_at: t.last_used_at,
                    status: if t.enabled {
                        rt.status
                    } else {
                        ThreadConnectionStatus::Paused
                    },
                    connection_id: rt.connection_id,
                    last_error: rt.last_error,
                }
            })
            .collect();

        AppSnapshot {
            version: env!("CARGO_PKG_VERSION").to_string(),
            relay_url: cfg.relay_url,
            page_port: self.page_port,
            studio_mcp_override: cfg.studio_mcp_override,
            profile_name: cfg.profile_name,
            os_name,
            machine_label,
            onboarding_completed: cfg.onboarding_completed,
            language: cfg.language,
            studio: StudioView {
                command_display: cmd_display,
                auto_detected,
                online: open_studios > 0,
                open_studios,
                bridge_ready,
                tool_names: tools.into_iter().map(|t| t.name).collect(),
                last_error: studio_err,
            },
            threads,
            logs,
        }
    }

    async fn spawn_worker(self: &Arc<Self>, pairing: ThreadPairing) {
        self.stop_worker(&pairing.id).await;
        if !pairing.enabled {
            self.set_thread_status(&pairing.id, ThreadConnectionStatus::Paused, None, None);
            return;
        }

        let core_for_status = Arc::clone(self);
        let core_for_log = Arc::clone(self);
        let core_for_activity = Arc::clone(self);
        let callbacks = WorkerCallbacks {
            on_status: Arc::new(move |id, status, conn_id, err| {
                core_for_status.set_thread_status(id, status, conn_id, err);
            }),
            on_log: Arc::new(move |level, msg| {
                core_for_log.log(level, msg);
            }),
            on_activity: Arc::new(move |id| {
                core_for_activity.record_thread_activity(id);
            }),
        };

        let id = pairing.id.clone();
        let studio = Arc::clone(&self.studio);
        let tools_rx = self.tools_tx.subscribe();
        let handle = tokio::spawn(async move {
            run_thread_worker(pairing, studio, tools_rx, callbacks).await;
        });

        self.workers.lock().await.insert(id, handle);
    }

    async fn stop_worker(&self, id: &str) {
        if let Some(handle) = self.workers.lock().await.remove(id) {
            handle.abort();
        }
    }

    async fn start_all_enabled_workers(self: &Arc<Self>) {
        let threads = self
            .config
            .read()
            .map(|c| c.threads.clone())
            .unwrap_or_default();
        for thread in threads {
            if thread.enabled {
                self.spawn_worker(thread).await;
            } else {
                self.set_thread_status(&thread.id, ThreadConnectionStatus::Paused, None, None);
            }
        }
    }

    async fn refresh_studio_tools(&self) -> bool {
        match self.studio.list_allowed_tools().await {
            Ok(mut tools) => {
                tools.sort_by(|a, b| a.name.cmp(&b.name));
                let has_list_studios = tools.iter().any(|t| t.name == "list_roblox_studios");
                let detected_open = if has_list_studios {
                    self.studio.count_open_studios().await.unwrap_or(0)
                } else {
                    usize::from(!tools.is_empty())
                };
                let prev_open = self.open_studios.swap(detected_open, Ordering::Relaxed);

                let changed = *self.tools_tx.borrow() != tools;
                let count = tools.len();
                let had_err = self
                    .studio_error
                    .write()
                    .map(|mut g| g.take().is_some())
                    .unwrap_or(false);
                if changed {
                    let _ = self.tools_tx.send(tools);
                    self.log("info", format!("Studio MCP reports {count} allowed tools"));
                }
                if prev_open != detected_open {
                    if detected_open > 0 {
                        self.log(
                            "info",
                            format!("Detected {detected_open} open Roblox Studio window(s)"),
                        );
                    } else if prev_open > 0 {
                        self.log("info", "Roblox Studio closed");
                    } else {
                        self.emit_state();
                    }
                } else if had_err {
                    self.emit_state();
                }
                count > 0
            }
            Err(err) => {
                let prev_open = self.open_studios.swap(0, Ordering::Relaxed);
                let prev = self.studio_error.read().ok().and_then(|g| g.clone());
                if prev.as_deref() != Some(err.as_str()) {
                    if let Ok(mut g) = self.studio_error.write() {
                        *g = Some(err.clone());
                    }
                    self.log("warn", format!("Studio MCP unavailable: {err}"));
                } else if prev_open > 0 {
                    self.emit_state();
                }
                if !self.tools_tx.borrow().is_empty() {
                    let _ = self.tools_tx.send(Vec::new());
                }
                false
            }
        }
    }

    async fn claim_and_add_thread(
        self: &Arc<Self>,
        raw_code: String,
        raw_label: Option<String>,
        from_browser: bool,
    ) -> Result<ThreadPairing, String> {
        let code = normalize_pairing_code(&raw_code)
            .ok_or_else(|| "Enter an 8-character pairing code like ABCD-EFGH".to_string())?;

        let (relay_url, profile_name) = self
            .config
            .read()
            .map(|c| (c.relay_url.clone(), c.profile_name.clone()))
            .unwrap_or_default();
        if relay_url.is_empty() {
            return Err("Relay URL is not configured".to_string());
        }

        let label = raw_label
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| default_studio_label(profile_name.as_deref()));

        let companion_id = Uuid::new_v4().to_string();
        let claimed = claim_pairing_code(&relay_url, &code, &label, &companion_id).await?;

        let pairing = ThreadPairing {
            id: Uuid::new_v4().to_string(),
            companion_id: claimed.companion_id,
            thread_id: claimed.thread_id.clone(),
            label: label.clone(),
            token: claimed.token,
            relay_url: relay_url.clone(),
            enabled: true,
            paired_at: Utc::now().to_rfc3339(),
            last_used_at: None,
        };

        let replaced_id = {
            let mut cfg = self
                .config
                .write()
                .map_err(|_| "config lock poisoned".to_string())?;
            let existing_pos = cfg
                .threads
                .iter()
                .position(|t| t.thread_id == pairing.thread_id && t.label == pairing.label);
            let old_id = existing_pos.map(|idx| cfg.threads[idx].id.clone());
            if let Some(idx) = existing_pos {
                cfg.threads[idx] = pairing.clone();
            } else {
                cfg.threads.push(pairing.clone());
            }
            save_config(&self.config_file, &cfg)?;
            old_id
        };

        if let Some(old) = replaced_id {
            self.stop_worker(&old).await;
        }

        self.log(
            "info",
            format!("Paired '{}' with thread {}", pairing.label, pairing.thread_id),
        );
        self.spawn_worker(pairing.clone()).await;

        if from_browser {
            show_or_create_main_window(&self.app);
            let _ = self.app.emit("pairing-succeeded", &pairing.thread_id);
        }

        Ok(pairing)
    }
}

fn default_studio_label(profile_name: Option<&str>) -> String {
    if let Ok(env_label) = std::env::var("LEMON_PAIRING_STUDIO_LABEL") {
        let trimmed = env_label.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    computed_machine_label(profile_name)
}

fn configured_page_port() -> u16 {
    std::env::var("LEMON_PAIRING_PAGE_PORT")
        .ok()
        .and_then(|v| v.trim().parse::<u16>().ok())
        .filter(|&p| p > 0)
        .unwrap_or(DEFAULT_PAGE_PORT)
}

/// Recreates the main window if it was destroyed when closed to tray, or focuses
/// it if already open. Destroying on close keeps idle RAM around ~12 MB while gaming.
fn show_or_create_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    if let Ok(win) = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Lemon Pairing")
        .inner_size(340.0, 580.0)
        .resizable(false)
        .maximizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .center()
        .build()
    {
        attach_destroy_on_close(&win);
        let _ = win.set_focus();
    }
}

fn attach_destroy_on_close(window: &tauri::WebviewWindow) {
    let win_handle = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = win_handle.destroy();
        }
    });
}

#[tauri::command]
async fn get_snapshot(core: tauri::State<'_, Arc<Core>>) -> Result<AppSnapshot, String> {
    Ok(core.snapshot().await)
}

#[tauri::command]
async fn get_metrics(core: tauri::State<'_, Arc<Core>>) -> Result<MetricsSnapshot, String> {
    let child_pid = core.studio.child_pid();
    let mut guard = core.metrics.lock().await;
    Ok(guard.sample(child_pid))
}

#[tauri::command]
async fn pair_with_code(
    core: tauri::State<'_, Arc<Core>>,
    code: String,
    label: Option<String>,
) -> Result<String, String> {
    let pairing = core.claim_and_add_thread(code, label, false).await?;
    Ok(pairing.thread_id)
}

#[tauri::command]
async fn toggle_thread(
    core: tauri::State<'_, Arc<Core>>,
    id: String,
    enabled: bool,
) -> Result<(), String> {
    let updated = {
        let mut cfg = core
            .config
            .write()
            .map_err(|_| "config lock poisoned".to_string())?;
        let Some(entry) = cfg.threads.iter_mut().find(|t| t.id == id) else {
            return Err("paired thread not found".to_string());
        };
        entry.enabled = enabled;
        let cloned = entry.clone();
        save_config(&core.config_file, &cfg)?;
        cloned
    };

    if enabled {
        core.log("info", format!("Resumed '{}'", updated.label));
        core.spawn_worker(updated).await;
    } else {
        core.log("info", format!("Paused '{}'", updated.label));
        core.stop_worker(&id).await;
        core.set_thread_status(&id, ThreadConnectionStatus::Paused, None, None);
    }
    Ok(())
}

#[tauri::command]
async fn unpair_thread(core: tauri::State<'_, Arc<Core>>, id: String) -> Result<(), String> {
    core.stop_worker(&id).await;
    let removed_label = {
        let mut cfg = core
            .config
            .write()
            .map_err(|_| "config lock poisoned".to_string())?;
        let before = cfg.threads.len();
        let label = cfg
            .threads
            .iter()
            .find(|t| t.id == id)
            .map(|t| t.label.clone());
        cfg.threads.retain(|t| t.id != id);
        if cfg.threads.len() == before {
            return Err("paired thread not found".to_string());
        }
        save_config(&core.config_file, &cfg)?;
        label
    };

    if let Ok(mut rt) = core.runtimes.write() {
        rt.remove(&id);
    }
    core.log(
        "info",
        format!(
            "Unpaired '{}' and wiped its local token",
            removed_label.unwrap_or_else(|| id.clone())
        ),
    );
    Ok(())
}

#[tauri::command]
async fn reconnect_all(core: tauri::State<'_, Arc<Core>>) -> Result<(), String> {
    core.log("info", "Reconnecting Studio MCP and all active threads…");
    core.studio.reset().await;
    let _ = core.refresh_studio_tools().await;
    core.start_all_enabled_workers().await;
    Ok(())
}

#[tauri::command]
async fn update_settings(
    core: tauri::State<'_, Arc<Core>>,
    relay_url: String,
    studio_mcp_override: Option<String>,
) -> Result<(), String> {
    let trimmed_url = relay_url.trim().trim_end_matches('/').to_string();
    if !trimmed_url.starts_with("https://") && !trimmed_url.starts_with("http://") {
        return Err("Relay URL must start with https:// or http://".to_string());
    }
    let cleaned_override = studio_mcp_override
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    {
        let mut cfg = core
            .config
            .write()
            .map_err(|_| "config lock poisoned".to_string())?;
        cfg.relay_url = trimmed_url;
        cfg.studio_mcp_override = cleaned_override.clone();
        save_config(&core.config_file, &cfg)?;
    }

    let resolved = resolve_studio_command(cleaned_override.as_deref());
    core.studio.set_command(resolved).await;
    let _ = core.refresh_studio_tools().await;
    core.log("info", "Settings saved");
    Ok(())
}

#[tauri::command]
async fn get_diagnostics_text(core: tauri::State<'_, Arc<Core>>) -> Result<String, String> {
    let snap = core.snapshot().await;
    let metrics = {
        let mut m = core.metrics.lock().await;
        m.sample(core.studio.child_pid())
    };
    let mut out = String::new();
    out.push_str(&format!(
        "Lemon Pairing v{} ({}-{})\n",
        snap.version,
        std::env::consts::OS,
        std::env::consts::ARCH
    ));
    out.push_str(&format!("Relay: {}\n", snap.relay_url));
    out.push_str(&format!(
        "Studio MCP: {} (auto={}, online={}, tools={})\n",
        snap.studio.command_display,
        snap.studio.auto_detected,
        snap.studio.online,
        snap.studio.tool_names.len()
    ));
    out.push_str(&format!(
        "Resources: {:.1} MB RAM (app {:.1} MB + child {:.1} MB), {:.1}% CPU, uptime {}s\n",
        metrics.total_rss_mb,
        metrics.app_rss_mb,
        metrics.child_rss_mb,
        metrics.cpu_percent,
        metrics.uptime_secs
    ));
    out.push_str(&format!("Paired threads ({}):\n", snap.threads.len()));
    for t in &snap.threads {
        out.push_str(&format!(
            "  - {} | thread={} | enabled={} | status={:?}\n",
            t.label, t.thread_id, t.enabled, t.status
        ));
    }
    out.push_str("\nRecent logs (tokens never logged):\n");
    for log in snap.logs.iter().rev().take(40).rev() {
        out.push_str(&format!(
            "[{}] {} {}\n",
            log.timestamp, log.level, log.message
        ));
    }
    Ok(out)
}

#[tauri::command]
async fn complete_onboarding(
    core: tauri::State<'_, Arc<Core>>,
    profile_name: String,
) -> Result<(), String> {
    let clean = sanitize_profile_name(&profile_name)?;
    {
        let mut cfg = core
            .config
            .write()
            .map_err(|_| "config lock poisoned".to_string())?;
        cfg.profile_name = Some(clean.clone());
        cfg.onboarding_completed = true;
        save_config(&core.config_file, &cfg)?;
    }
    core.log("info", format!("Profile saved for '{clean}'"));
    Ok(())
}

#[tauri::command]
async fn set_profile_name(
    core: tauri::State<'_, Arc<Core>>,
    profile_name: String,
) -> Result<(), String> {
    let clean = sanitize_profile_name(&profile_name)?;
    {
        let mut cfg = core
            .config
            .write()
            .map_err(|_| "config lock poisoned".to_string())?;
        cfg.profile_name = Some(clean.clone());
        save_config(&core.config_file, &cfg)?;
    }
    core.log("info", format!("Profile name updated to '{clean}'"));
    Ok(())
}

#[tauri::command]
async fn set_language(
    core: tauri::State<'_, Arc<Core>>,
    language: Option<String>,
) -> Result<(), String> {
    let normalized = match language.as_deref().map(str::trim) {
        None | Some("") | Some("auto") => None,
        Some("en") => Some("en".to_string()),
        Some("pt-BR") | Some("pt") => Some("pt-BR".to_string()),
        Some(other) => return Err(format!("Unsupported language: {other}")),
    };
    {
        let mut cfg = core
            .config
            .write()
            .map_err(|_| "config lock poisoned".to_string())?;
        cfg.language = normalized;
        save_config(&core.config_file, &cfg)?;
    }
    core.emit_state();
    Ok(())
}

#[tauri::command]
async fn restart_app(core: tauri::State<'_, Arc<Core>>, app: AppHandle) -> Result<(), String> {
    core.quitting.store(true, Ordering::SeqCst);
    core.studio.reset().await;
    app.restart();
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_or_create_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let app_handle = app.handle().clone();
            let cfg_file = config_path();
            let mut initial_cfg = load_config(&cfg_file);
            if !initial_cfg.autostart_initialized {
                if app.autolaunch().enable().is_ok() {
                    initial_cfg.autostart_initialized = true;
                    let _ = save_config(&cfg_file, &initial_cfg);
                }
            }
            let studio_cmd = resolve_studio_command(initial_cfg.studio_mcp_override.as_deref());
            let (tools_tx, _tools_rx) = watch::channel(Vec::<StudioTool>::new());

            let mut logs = LogRing::new();
            logs.push(
                "info",
                format!("Lemon Pairing v{} started", env!("CARGO_PKG_VERSION")),
            );

            let core = Arc::new(Core {
                app: app_handle.clone(),
                config_file: cfg_file,
                page_port: configured_page_port(),
                config: RwLock::new(initial_cfg),
                runtimes: RwLock::new(HashMap::new()),
                last_activity_saved: RwLock::new(HashMap::new()),
                workers: Mutex::new(HashMap::new()),
                studio: Arc::new(StudioMcp::new(studio_cmd)),
                tools_tx,
                open_studios: AtomicUsize::new(0),
                studio_error: RwLock::new(None),
                logs: RwLock::new(logs),
                metrics: Mutex::new(SelfMetrics::new()),
                quitting: AtomicBool::new(false),
            });

            app.manage(Arc::clone(&core));

            // If launched via OS autostart (`--minimized`), destroy the initial window
            // right away so the app sits quietly in the tray using ~12 MB RAM.
            let start_minimized = std::env::args().any(|a| a == "--minimized");
            if let Some(win) = app.get_webview_window("main") {
                if start_minimized {
                    let _ = win.destroy();
                } else {
                    attach_destroy_on_close(&win);
                }
            }

            // Build system tray menu
            let open_item = MenuItem::with_id(app, "open", "Open Lemon Pairing", true, None::<&str>)?;
            let reconnect_item = MenuItem::with_id(app, "reconnect", "Reconnect", true, None::<&str>)?;
            let restart_item = MenuItem::with_id(app, "restart", "Restart App", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(
                app,
                &[&open_item, &sep1, &reconnect_item, &restart_item, &sep2, &quit_item],
            )?;

            let core_menu = Arc::clone(&core);
            let mut tray_builder = TrayIconBuilder::with_id("lemon-tray")
                .menu(&menu)
                .tooltip("Lemon Pairing")
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_or_create_main_window(tray.app_handle());
                    }
                })
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => show_or_create_main_window(app),
                    "reconnect" => {
                        let c = Arc::clone(&core_menu);
                        tauri::async_runtime::spawn(async move {
                            c.studio.reset().await;
                            let _ = c.refresh_studio_tools().await;
                            c.start_all_enabled_workers().await;
                        });
                    }
                    "restart" => {
                        let c = Arc::clone(&core_menu);
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            c.quitting.store(true, Ordering::SeqCst);
                            c.studio.reset().await;
                            handle.restart();
                        });
                    }
                    "quit" => {
                        let c = Arc::clone(&core_menu);
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            c.quitting.store(true, Ordering::SeqCst);
                            c.studio.reset().await;
                            handle.exit(0);
                        });
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder.build(app)?;

            // Start resident background tasks:
            // 1. Loopback HTTP server on 127.0.0.1:2938 for Discord/Telegram /pair links
            let core_http = Arc::clone(&core);
            let port = core.page_port;
            tauri::async_runtime::spawn(async move {
                let on_pair: loopback::PairCallback = Arc::new(move |code| {
                    let c = Arc::clone(&core_http);
                    Box::pin(async move {
                        c.claim_and_add_thread(code, None, true)
                            .await
                            .map(|p| p.thread_id)
                    })
                });
                if let Err(err) = loopback::serve_loopback(port, on_pair).await {
                    eprintln!("loopback server stopped: {err}");
                }
            });

            // 2. Initial Studio tool discovery + start all enabled thread WebSockets
            let core_boot = Arc::clone(&core);
            tauri::async_runtime::spawn(async move {
                let _ = core_boot.refresh_studio_tools().await;
                core_boot.start_all_enabled_workers().await;

                loop {
                    let bridge_ready = core_boot.refresh_studio_tools().await;
                    tokio::time::sleep(if bridge_ready {
                        STUDIO_POLL_BRIDGE_READY
                    } else {
                        STUDIO_POLL_OFFLINE
                    })
                    .await;
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            get_metrics,
            pair_with_code,
            toggle_thread,
            unpair_thread,
            reconnect_all,
            update_settings,
            complete_onboarding,
            set_profile_name,
            set_language,
            get_diagnostics_text,
            restart_app,
        ]);

    let app = builder
        .build(tauri::generate_context!())
        .expect("error building Lemon Pairing desktop app");

    app.run(|app_handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            if let Some(core) = app_handle.try_state::<Arc<Core>>() {
                if !core.quitting.load(Ordering::SeqCst) {
                    // Closing the last window leaves the tray & relay daemon alive.
                    api.prevent_exit();
                }
            }
        }
    });
}
