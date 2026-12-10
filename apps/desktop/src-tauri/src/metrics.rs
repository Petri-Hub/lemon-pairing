use crate::state::MetricsSnapshot;
use std::time::Instant;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};

/// Reads RAM and CPU for ONLY our own process and the spawned StudioMCP child.
/// Invoked on-demand by the UI window when open, so it uses 0% CPU while closed to tray.
pub struct SelfMetrics {
    system: System,
    started_at: Instant,
    cpu_count: f32,
}

impl SelfMetrics {
    pub fn new() -> Self {
        let mut system = System::new();
        system.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());
        let cpu_count = system.cpus().len().max(1) as f32;
        let own_pid = Pid::from_u32(std::process::id());
        system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&[own_pid]),
            true,
            ProcessRefreshKind::nothing().with_memory().with_cpu(),
        );
        Self {
            system,
            started_at: Instant::now(),
            cpu_count,
        }
    }

    pub fn sample(&mut self, child_pid: Option<u32>) -> MetricsSnapshot {
        let own_pid = Pid::from_u32(std::process::id());
        let mut pids = vec![own_pid];
        let child_sys_pid = child_pid.map(Pid::from_u32);
        if let Some(cp) = child_sys_pid {
            pids.push(cp);
        }

        self.system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&pids),
            true,
            ProcessRefreshKind::nothing().with_memory().with_cpu(),
        );

        let (app_rss_bytes, app_cpu) = self
            .system
            .process(own_pid)
            .map(|p| (p.memory(), p.cpu_usage()))
            .unwrap_or((0, 0.0));

        let (child_rss_bytes, child_cpu) = child_sys_pid
            .and_then(|cp| self.system.process(cp))
            .map(|p| (p.memory(), p.cpu_usage()))
            .unwrap_or((0, 0.0));

        let to_mb = |b: u64| ((b as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0;
        let app_rss_mb = to_mb(app_rss_bytes);
        let child_rss_mb = to_mb(child_rss_bytes);
        let total_rss_mb = to_mb(app_rss_bytes + child_rss_bytes);
        let cpu_percent = (((app_cpu + child_cpu) / self.cpu_count) as f64 * 10.0).round() / 10.0;

        MetricsSnapshot {
            app_rss_mb,
            child_rss_mb,
            total_rss_mb,
            cpu_percent,
            uptime_secs: self.started_at.elapsed().as_secs(),
        }
    }
}
