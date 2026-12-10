use crate::policy::is_tool_allowed;
use crate::protocol::{json_rpc_error, StudioTool};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, Mutex};

const MCP_PROTOCOL_VERSION: &str = "2025-06-18";
const STUDIO_CALL_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone)]
pub struct ResolvedStudioCommand {
    pub program: String,
    pub args: Vec<String>,
    pub auto_detected: bool,
}

impl ResolvedStudioCommand {
    pub fn display(&self) -> String {
        if self.args.is_empty() {
            self.program.clone()
        } else {
            format!("{} {}", self.program, self.args.join(" "))
        }
    }
}

/// Resolves the Studio MCP command from explicit override -> env var -> OS auto-detection.
/// The relay never supplies this command (threat T1).
pub fn resolve_studio_command(override_cmd: Option<&str>) -> Option<ResolvedStudioCommand> {
    if let Some(raw) = override_cmd.map(str::trim).filter(|s| !s.is_empty()) {
        return parse_command_line(raw, false);
    }

    if let Ok(env_cmd) = std::env::var("LEMON_PAIRING_STUDIO_MCP") {
        let trimmed = env_cmd.trim();
        if !trimmed.is_empty() {
            return parse_command_line(trimmed, false);
        }
    }

    auto_detect_studio_mcp()
}

fn parse_command_line(raw: &str, auto_detected: bool) -> Option<ResolvedStudioCommand> {
    let mut parts = raw.split_whitespace();
    let program = parts.next()?.to_string();
    let args = parts.map(ToString::to_string).collect();
    Some(ResolvedStudioCommand {
        program,
        args,
        auto_detected,
    })
}

#[cfg(target_os = "windows")]
fn auto_detect_studio_mcp() -> Option<ResolvedStudioCommand> {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let versions_dir = PathBuf::from(local_app_data)
            .join("Roblox")
            .join("Versions");
        if let Some(found) = find_newest_windows_studio_mcp(&versions_dir) {
            return Some(ResolvedStudioCommand {
                program: found.to_string_lossy().to_string(),
                args: Vec::new(),
                auto_detected: true,
            });
        }
    }
    find_in_path("StudioMCP.exe").map(|p| ResolvedStudioCommand {
        program: p.to_string_lossy().to_string(),
        args: Vec::new(),
        auto_detected: true,
    })
}

#[cfg(target_os = "windows")]
fn find_newest_windows_studio_mcp(versions_dir: &std::path::Path) -> Option<PathBuf> {
    let entries = std::fs::read_dir(versions_dir).ok()?;
    let mut candidates: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        for rel in ["StudioMCP.exe", "mcp\\StudioMCP.exe"] {
            let exe = path.join(rel);
            if exe.is_file() {
                let mtime = std::fs::metadata(&exe)
                    .and_then(|m| m.modified())
                    .unwrap_or(std::time::UNIX_EPOCH);
                candidates.push((mtime, exe));
            }
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    candidates.into_iter().next().map(|(_, p)| p)
}

#[cfg(not(target_os = "windows"))]
fn auto_detect_studio_mcp() -> Option<ResolvedStudioCommand> {
    if let Some(found) = find_in_path("roblox-studio-mcp") {
        return Some(ResolvedStudioCommand {
            program: found.to_string_lossy().to_string(),
            args: Vec::new(),
            auto_detected: true,
        });
    }
    if let Ok(home) = std::env::var("HOME") {
        let local_bin = PathBuf::from(home)
            .join(".local")
            .join("bin")
            .join("roblox-studio-mcp");
        if local_bin.is_file() {
            return Some(ResolvedStudioCommand {
                program: local_bin.to_string_lossy().to_string(),
                args: Vec::new(),
                auto_detected: true,
            });
        }
    }
    None
}

fn find_in_path(binary: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(binary);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

struct RunningProcess {
    stdin: ChildStdin,
    child: Child,
}

type PendingMap = Arc<Mutex<HashMap<u64, oneshot::Sender<Value>>>>;

/// Supervised local Studio MCP stdio process, shared concurrently across all
/// paired threads in this companion.
pub struct StudioMcp {
    command: Mutex<Option<ResolvedStudioCommand>>,
    process: Mutex<Option<RunningProcess>>,
    init_lock: Mutex<()>,
    pending: PendingMap,
    next_id: AtomicU64,
    child_pid: AtomicU32,
}

impl StudioMcp {
    pub fn new(command: Option<ResolvedStudioCommand>) -> Self {
        Self {
            command: Mutex::new(command),
            process: Mutex::new(None),
            init_lock: Mutex::new(()),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next_id: AtomicU64::new(1),
            child_pid: AtomicU32::new(0),
        }
    }

    pub fn child_pid(&self) -> Option<u32> {
        let pid = self.child_pid.load(Ordering::Relaxed);
        if pid == 0 {
            None
        } else {
            Some(pid)
        }
    }

    pub async fn set_command(&self, command: Option<ResolvedStudioCommand>) {
        *self.command.lock().await = command;
        self.reset().await;
    }

    pub async fn command_info(&self) -> (String, bool) {
        let guard = self.command.lock().await;
        match guard.as_ref() {
            Some(cmd) => (cmd.display(), cmd.auto_detected),
            None => ("Not found".to_string(), false),
        }
    }

    pub async fn reset(&self) {
        let running = self.process.lock().await.take();
        self.child_pid.store(0, Ordering::Relaxed);
        if let Some(mut proc) = running {
            let _ = proc.child.kill().await;
        }
        let mut pending = self.pending.lock().await;
        pending.clear();
    }

    async fn ensure_ready(&self) -> Result<(), String> {
        let _guard = self.init_lock.lock().await;
        {
            let mut proc_guard = self.process.lock().await;
            if let Some(running) = proc_guard.as_mut() {
                if let Ok(None) = running.child.try_wait() {
                    return Ok(());
                }
                *proc_guard = None;
                self.child_pid.store(0, Ordering::Relaxed);
            }
        }

        let cmd_spec = self
            .command
            .lock()
            .await
            .clone()
            .ok_or_else(|| "Studio MCP executable not found; set a path in Settings".to_string())?;

        let mut cmd = Command::new(&cmd_spec.program);
        cmd.args(&cmd_spec.args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        #[cfg(target_os = "windows")]
        {
            // Prevent a flashing console window when spawning StudioMCP.exe on Windows.
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("failed to start {}: {e}", cmd_spec.program))?;

        let pid = child.id().unwrap_or(0);
        self.child_pid.store(pid, Ordering::Relaxed);

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Studio MCP stdin unavailable".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Studio MCP stdout unavailable".to_string())?;
        let stderr = child.stderr.take();

        // Drain stderr so the child never blocks on a full pipe.
        if let Some(err_stream) = stderr {
            tokio::spawn(async move {
                let mut reader = BufReader::new(err_stream);
                let mut line = String::new();
                while let Ok(n) = reader.read_line(&mut line).await {
                    if n == 0 {
                        break;
                    }
                    line.clear();
                }
            });
        }

        // Pump stdout JSON-RPC responses back to their waiting callers.
        let pending_map = Arc::clone(&self.pending);
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout);
            let mut line = String::new();
            while let Ok(n) = reader.read_line(&mut line).await {
                if n == 0 {
                    break;
                }
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                        if val.get("method").is_none() {
                            if let Some(id) = val.get("id").and_then(Value::as_u64) {
                                if let Some(tx) = pending_map.lock().await.remove(&id) {
                                    let _ = tx.send(val);
                                }
                            }
                        }
                    }
                }
                line.clear();
            }
            pending_map.lock().await.clear();
        });

        *self.process.lock().await = Some(RunningProcess { stdin, child });

        let init_result = self
            .raw_request(
                "initialize",
                json!({
                    "protocolVersion": MCP_PROTOCOL_VERSION,
                    "capabilities": {},
                    "clientInfo": {
                        "name": "lemon-pairing-desktop",
                        "version": env!("CARGO_PKG_VERSION"),
                    }
                }),
            )
            .await;

        match init_result {
            Ok(resp) if resp.get("error").is_none() => {
                let _ = self
                    .write_line(&json!({
                        "jsonrpc": "2.0",
                        "method": "notifications/initialized"
                    }))
                    .await;
                Ok(())
            }
            Ok(resp) => {
                let msg = resp
                    .pointer("/error/message")
                    .and_then(Value::as_str)
                    .unwrap_or("initialize refused");
                self.reset().await;
                Err(format!("Studio MCP refused initialize: {msg}"))
            }
            Err(err) => {
                self.reset().await;
                Err(err)
            }
        }
    }

    async fn write_line(&self, value: &Value) -> Result<(), String> {
        let mut line =
            serde_json::to_string(value).map_err(|e| format!("encode JSON-RPC: {e}"))?;
        line.push('\n');
        let mut guard = self.process.lock().await;
        let running = guard
            .as_mut()
            .ok_or_else(|| "Studio MCP process is not running".to_string())?;
        running
            .stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("write to Studio MCP: {e}"))?;
        running
            .stdin
            .flush()
            .await
            .map_err(|e| format!("flush Studio MCP stdin: {e}"))?;
        Ok(())
    }

    async fn raw_request(&self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        self.pending.lock().await.insert(id, tx);

        if let Err(err) = self
            .write_line(&json!({
                "jsonrpc": "2.0",
                "id": id,
                "method": method,
                "params": params
            }))
            .await
        {
            self.pending.lock().await.remove(&id);
            return Err(err);
        }

        match tokio::time::timeout(STUDIO_CALL_TIMEOUT, rx).await {
            Ok(Ok(response)) => Ok(response),
            Ok(Err(_)) => {
                self.pending.lock().await.remove(&id);
                Err("Studio MCP exited before answering".to_string())
            }
            Err(_) => {
                self.pending.lock().await.remove(&id);
                Err(format!("Studio MCP did not answer {method} in time"))
            }
        }
    }

    /// Queries the live Studio MCP for its tools and filters them by the local
    /// allow/deny policy (threat T2).
    pub async fn list_allowed_tools(&self) -> Result<Vec<StudioTool>, String> {
        self.ensure_ready().await?;
        let response = self.raw_request("tools/list", json!({})).await?;
        if let Some(err_msg) = response.pointer("/error/message").and_then(Value::as_str) {
            return Err(format!("Studio MCP refused tools/list: {err_msg}"));
        }

        let raw_tools = response
            .pointer("/result/tools")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();

        let mut allowed = Vec::new();
        for item in raw_tools {
            if let Ok(tool) = serde_json::from_value::<StudioTool>(item) {
                if is_tool_allowed(&tool.name) && tool.within_size_cap() {
                    allowed.push(tool);
                }
            }
        }
        Ok(allowed)
    }

    /// Queries `list_roblox_studios` to detect whether any Roblox Studio window is
    /// actually open right now (StudioMCP itself responds to `tools/list` even when
    /// zero Studio windows are running).
    pub async fn count_open_studios(&self) -> Option<usize> {
        let response = self
            .raw_request(
                "tools/call",
                json!({
                    "name": "list_roblox_studios",
                    "arguments": {}
                }),
            )
            .await
            .ok()?;
        parse_open_studio_count(&response)
    }

    /// Answers a single JSON-RPC `tools/call` forwarded from the relay, re-checking
    /// the local allowlist/denylist before touching Studio (threat T2) and preserving
    /// the relay's request `id` on the way back.
    pub async fn answer_relay_call(&self, message: Value) -> Value {
        let relay_id = message.get("id").cloned().unwrap_or(Value::Null);
        let method = message
            .get("method")
            .and_then(Value::as_str)
            .unwrap_or("");

        if method != "tools/call" {
            return json_rpc_error(relay_id, -32601, "only tools/call is forwarded");
        }

        let Some(name) = message
            .pointer("/params/name")
            .and_then(Value::as_str)
        else {
            return json_rpc_error(relay_id, -32602, "missing tool name");
        };

        if !is_tool_allowed(name) {
            return json_rpc_error(
                relay_id,
                -32601,
                &format!("the companion does not forward {name}"),
            );
        }

        let args = message
            .pointer("/params/arguments")
            .cloned()
            .unwrap_or_else(|| json!({}));

        if let Err(err) = self.ensure_ready().await {
            return json_rpc_error(relay_id, -32000, &err);
        }

        match self
            .raw_request("tools/call", json!({ "name": name, "arguments": args }))
            .await
        {
            Ok(mut response) => {
                if let Some(obj) = response.as_object_mut() {
                    obj.insert("id".to_string(), relay_id);
                }
                response
            }
            Err(err) => json_rpc_error(relay_id, -32000, &err),
        }
    }
}

fn parse_open_studio_count(response: &Value) -> Option<usize> {
    if response.get("error").is_some() {
        return None;
    }
    if let Some(arr) = response
        .pointer("/result/structuredContent/studios")
        .and_then(Value::as_array)
    {
        return Some(arr.len());
    }
    let text = response
        .pointer("/result/content/0/text")
        .and_then(Value::as_str)?;
    let parsed: Value = serde_json::from_str(text).ok()?;
    parsed
        .get("studios")
        .and_then(Value::as_array)
        .map(Vec::len)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_open_studio_count_from_list_roblox_studios() {
        let empty = json!({
            "jsonrpc": "2.0",
            "id": 3,
            "result": {
                "content": [{ "type": "text", "text": "{\"studios\":[]}" }],
                "isError": false
            }
        });
        assert_eq!(parse_open_studio_count(&empty), Some(0));

        let open = json!({
            "jsonrpc": "2.0",
            "id": 4,
            "result": {
                "content": [{ "type": "text", "text": "{\"studios\":[{\"studio_id\":\"abc\"},{\"studio_id\":\"def\"}]}" }],
                "isError": false
            }
        });
        assert_eq!(parse_open_studio_count(&open), Some(2));
    }

    #[tokio::test]
    async fn t2_companion_refuses_denied_tool_before_spawning_studio() {
        let studio = StudioMcp::new(None);
        let reply = studio
            .answer_relay_call(json!({
                "jsonrpc": "2.0",
                "id": "req-1",
                "method": "tools/call",
                "params": { "name": "publish_place", "arguments": {} }
            }))
            .await;

        assert_eq!(reply["id"], json!("req-1"));
        assert_eq!(reply["error"]["code"], json!(-32601));
        assert!(reply["error"]["message"]
            .as_str()
            .unwrap()
            .contains("does not forward publish_place"));
    }

    #[tokio::test]
    async fn t1_companion_refuses_non_tools_call_methods() {
        let studio = StudioMcp::new(None);
        let reply = studio
            .answer_relay_call(json!({
                "jsonrpc": "2.0",
                "id": "req-2",
                "method": "shell/exec",
                "params": { "cmd": "whoami" }
            }))
            .await;

        assert_eq!(reply["id"], json!("req-2"));
        assert_eq!(reply["error"]["code"], json!(-32601));
    }
}
