use chrono::Utc;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};

const MAX_LOG_ENTRIES: usize = 200;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ThreadConnectionStatus {
    Connected,
    Connecting,
    Reconnecting,
    Paused,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadRuntime {
    pub status: ThreadConnectionStatus,
    pub connection_id: Option<String>,
    pub last_error: Option<String>,
}

impl Default for ThreadRuntime {
    fn default() -> Self {
        Self {
            status: ThreadConnectionStatus::Connecting,
            connection_id: None,
            last_error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadView {
    pub id: String,
    pub thread_id: String,
    pub label: String,
    pub relay_url: String,
    pub enabled: bool,
    pub paired_at: String,
    pub last_used_at: Option<String>,
    pub status: ThreadConnectionStatus,
    pub connection_id: Option<String>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioView {
    pub command_display: String,
    pub auto_detected: bool,
    pub online: bool,
    pub open_studios: usize,
    pub bridge_ready: bool,
    pub tool_names: Vec<String>,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub timestamp: String,
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSnapshot {
    pub version: String,
    pub relay_url: String,
    pub page_port: u16,
    pub studio_mcp_override: Option<String>,
    pub profile_name: Option<String>,
    pub os_name: String,
    pub machine_label: String,
    pub onboarding_completed: bool,
    pub language: Option<String>,
    pub studio: StudioView,
    pub threads: Vec<ThreadView>,
    pub logs: Vec<LogEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetricsSnapshot {
    pub app_rss_mb: f64,
    pub child_rss_mb: f64,
    pub total_rss_mb: f64,
    pub cpu_percent: f64,
    pub uptime_secs: u64,
}

pub struct LogRing {
    entries: VecDeque<LogEntry>,
}

impl LogRing {
    pub fn new() -> Self {
        Self {
            entries: VecDeque::with_capacity(MAX_LOG_ENTRIES),
        }
    }

    pub fn push(&mut self, level: &str, message: impl Into<String>) {
        if self.entries.len() >= MAX_LOG_ENTRIES {
            self.entries.pop_front();
        }
        self.entries.push_back(LogEntry {
            timestamp: Utc::now().format("%H:%M:%S").to_string(),
            level: level.to_string(),
            message: message.into(),
        });
    }

    pub fn list(&self) -> Vec<LogEntry> {
        self.entries.iter().cloned().collect()
    }
}

pub type RuntimeMap = HashMap<String, ThreadRuntime>;
