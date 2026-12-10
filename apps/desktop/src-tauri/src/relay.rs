use crate::config::ThreadPairing;
use crate::protocol::{
    parse_relay_frame, CompanionFrame, RelayFrame, StudioHelloState, StudioTool, PROTOCOL_VERSION,
};
use crate::state::ThreadConnectionStatus;
use crate::studio_mcp::StudioMcp;
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;
use url::Url;

const RECONNECT_DELAY: Duration = Duration::from_secs(5);
const PING_INTERVAL: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimedPairing {
    pub token: String,
    pub companion_id: String,
    pub thread_id: String,
    #[allow(dead_code)]
    pub user_id: String,
}

pub fn relay_socket_url(relay_url: &str) -> Result<String, String> {
    let mut url = Url::parse(relay_url).map_err(|e| format!("invalid relay URL: {e}"))?;
    let ws_scheme = match url.scheme() {
        "https" | "wss" => "wss",
        "http" | "ws" => "ws",
        other => return Err(format!("unsupported relay scheme: {other}")),
    };
    url.set_scheme(ws_scheme)
        .map_err(|_| "failed to set WebSocket scheme".to_string())?;
    url.set_path("/ws");
    url.set_query(None);
    url.set_fragment(None);
    Ok(url.to_string())
}

pub async fn claim_pairing_code(
    relay_url: &str,
    code: &str,
    label: &str,
    companion_id: &str,
) -> Result<ClaimedPairing, String> {
    let endpoint = format!("{}/pair/claim", relay_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("http client error: {e}"))?;

    let response = client
        .post(&endpoint)
        .json(&serde_json::json!({
            "code": code,
            "label": label,
            "companionId": companion_id,
        }))
        .send()
        .await
        .map_err(|_| "could not reach the relay".to_string())?;

    if !response.status().is_success() {
        if response.status().as_u16() == 404 {
            return Err("that code is wrong or expired".to_string());
        }
        return Err(format!("pairing refused (HTTP {})", response.status().as_u16()));
    }

    response
        .json::<ClaimedPairing>()
        .await
        .map_err(|_| "the relay answered with something unexpected".to_string())
}

pub fn platform_tag() -> String {
    format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
}

pub struct WorkerCallbacks {
    pub on_status: Arc<dyn Fn(&str, ThreadConnectionStatus, Option<String>, Option<String>) + Send + Sync>,
    pub on_log: Arc<dyn Fn(&str, String) + Send + Sync>,
    pub on_activity: Arc<dyn Fn(&str) + Send + Sync>,
}

/// Runs a persistent WebSocket worker for ONE paired thread. Multiple workers run
/// concurrently when the user is working across several Discord/Telegram threads.
pub async fn run_thread_worker(
    pairing: ThreadPairing,
    studio: Arc<StudioMcp>,
    mut tools_rx: watch::Receiver<Vec<StudioTool>>,
    callbacks: WorkerCallbacks,
) {
    let ws_url = match relay_socket_url(&pairing.relay_url) {
        Ok(u) => u,
        Err(err) => {
            (callbacks.on_status)(
                &pairing.id,
                ThreadConnectionStatus::Error,
                None,
                Some(err.clone()),
            );
            (callbacks.on_log)("error", format!("[{}] {err}", pairing.label));
            return;
        }
    };

    loop {
        (callbacks.on_status)(
            &pairing.id,
            ThreadConnectionStatus::Connecting,
            None,
            None,
        );

        let tools_snapshot = tools_rx.borrow_and_update().clone();
        match run_single_session(&ws_url, &pairing, &studio, &mut tools_rx, tools_snapshot, &callbacks).await {
            Ok(SessionExit::ToolsChanged) => {
                (callbacks.on_log)(
                    "info",
                    format!("[{}] Studio tools changed; re-announcing", pairing.label),
                );
                continue;
            }
            Ok(SessionExit::Closed(reason)) => {
                (callbacks.on_status)(
                    &pairing.id,
                    ThreadConnectionStatus::Reconnecting,
                    None,
                    Some(reason.clone()),
                );
                (callbacks.on_log)(
                    "warn",
                    format!("[{}] relay disconnected: {reason}", pairing.label),
                );
            }
            Err(err) => {
                (callbacks.on_status)(
                    &pairing.id,
                    ThreadConnectionStatus::Reconnecting,
                    None,
                    Some(err.clone()),
                );
                (callbacks.on_log)(
                    "warn",
                    format!("[{}] connect failed: {err}", pairing.label),
                );
            }
        }

        tokio::select! {
            _ = tokio::time::sleep(RECONNECT_DELAY) => {}
            changed = tools_rx.changed() => {
                if changed.is_err() {
                    return;
                }
            }
        }
    }
}

enum SessionExit {
    ToolsChanged,
    Closed(String),
}

async fn run_single_session(
    ws_url: &str,
    pairing: &ThreadPairing,
    studio: &Arc<StudioMcp>,
    tools_rx: &mut watch::Receiver<Vec<StudioTool>>,
    tools: Vec<StudioTool>,
    callbacks: &WorkerCallbacks,
) -> Result<SessionExit, String> {
    let mut request = ws_url
        .into_client_request()
        .map_err(|e| format!("build ws request: {e}"))?;
    let auth = HeaderValue::from_str(&format!("Bearer {}", pairing.token))
        .map_err(|_| "invalid token header".to_string())?;
    request.headers_mut().insert("Authorization", auth);

    let (ws_stream, _) = tokio_tungstenite::connect_async(request)
        .await
        .map_err(|e| format!("WebSocket error: {e}"))?;

    let (mut sink, mut stream) = ws_stream.split();
    let (out_tx, mut out_rx) = mpsc::channel::<CompanionFrame>(64);

    let writer = tokio::spawn(async move {
        while let Some(frame) = out_rx.recv().await {
            let Ok(text) = serde_json::to_string(&frame) else {
                continue;
            };
            if sink.send(Message::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    let hello = CompanionFrame::Hello {
        protocol: PROTOCOL_VERSION,
        companion_id: pairing.companion_id.clone(),
        label: pairing.label.clone(),
        platform: platform_tag(),
        companion_version: Some(env!("CARGO_PKG_VERSION").to_string()),
        studio: StudioHelloState {
            connected: !tools.is_empty(),
            tools,
        },
    };
    let _ = out_tx.send(hello).await;

    let mut ping_ticker = tokio::time::interval(PING_INTERVAL);
    ping_ticker.tick().await; // skip immediate first tick

    let exit = loop {
        tokio::select! {
            _ = ping_ticker.tick() => {
                if out_tx.send(CompanionFrame::Ping).await.is_err() {
                    break SessionExit::Closed("send channel closed".to_string());
                }
            }
            changed = tools_rx.changed() => {
                if changed.is_ok() {
                    break SessionExit::ToolsChanged;
                }
                break SessionExit::Closed("shutdown".to_string());
            }
            incoming = stream.next() => {
                match incoming {
                    Some(Ok(Message::Text(text))) => {
                        let Some(frame) = parse_relay_frame(text.as_str()) else {
                            continue;
                        };
                        match frame {
                            RelayFrame::Welcome { connection_id, .. } => {
                                (callbacks.on_status)(
                                    &pairing.id,
                                    ThreadConnectionStatus::Connected,
                                    Some(connection_id.clone()),
                                    None,
                                );
                                (callbacks.on_log)(
                                    "info",
                                    format!("[{}] connected to relay (conn {})", pairing.label, &connection_id[..8.min(connection_id.len())]),
                                );
                            }
                            RelayFrame::Error { message, .. } => {
                                (callbacks.on_log)("warn", format!("[{}] relay: {message}", pairing.label));
                            }
                            RelayFrame::Pong => {}
                            RelayFrame::Mcp { request_id, message } => {
                                (callbacks.on_activity)(&pairing.id);
                                let studio_clone = Arc::clone(studio);
                                let tx_clone = out_tx.clone();
                                tokio::spawn(async move {
                                    let reply = studio_clone.answer_relay_call(message).await;
                                    let _ = tx_clone
                                        .send(CompanionFrame::Mcp {
                                            request_id,
                                            message: reply,
                                        })
                                        .await;
                                });
                            }
                        }
                    }
                    Some(Ok(Message::Close(frame))) => {
                        let reason = frame
                            .map(|f| f.reason.to_string())
                            .filter(|s| !s.is_empty())
                            .unwrap_or_else(|| "relay closed the connection".to_string());
                        break SessionExit::Closed(reason);
                    }
                    Some(Ok(_)) => {}
                    Some(Err(err)) => {
                        break SessionExit::Closed(format!("socket error: {err}"));
                    }
                    None => {
                        break SessionExit::Closed("relay closed the connection".to_string());
                    }
                }
            }
        }
    };

    drop(out_tx);
    writer.abort();
    Ok(exit)
}
