use crate::protocol::normalize_pairing_code;
use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get, post};
use axum::Router;
use serde::Deserialize;
use std::future::Future;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::pin::Pin;
use std::sync::Arc;

const MAX_PAIR_BODY_BYTES: usize = 1024;
const CSP_HEADER: &str = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; frame-ancestors 'none'";

pub type PairCallback = Arc<
    dyn Fn(String) -> Pin<Box<dyn Future<Output = Result<String, String>> + Send>> + Send + Sync,
>;

#[derive(Clone)]
struct LoopbackState {
    port: u16,
    on_pair: PairCallback,
}

#[derive(Deserialize)]
struct PairBody {
    code: Option<String>,
    allow: Option<bool>,
}

/// Exact Host check (threat T3: prevents DNS rebinding from reaching loopback).
pub fn is_loopback_host(host: Option<&str>, port: u16) -> bool {
    let Some(host) = host else { return false };
    host == format!("127.0.0.1:{port}") || host == format!("localhost:{port}")
}

/// Exact Origin check (threat T3: blocks cross-origin browser requests).
pub fn is_same_origin(origin: Option<&str>, port: u16) -> bool {
    let Some(origin) = origin else { return false };
    origin == format!("http://127.0.0.1:{port}") || origin == format!("http://localhost:{port}")
}

pub fn is_json_content_type(content_type: Option<&str>) -> bool {
    let Some(ct) = content_type else { return false };
    ct.split(';')
        .next()
        .map(|s| s.trim().eq_ignore_ascii_case("application/json"))
        .unwrap_or(false)
}

fn security_headers(content_type: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert("cache-control", HeaderValue::from_static("no-store"));
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    headers.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "content-security-policy",
        HeaderValue::from_static(CSP_HEADER),
    );
    if let Ok(ct) = HeaderValue::from_str(content_type) {
        headers.insert("content-type", ct);
    }
    headers
}

fn json_response(status: StatusCode, body: serde_json::Value) -> Response {
    (
        status,
        security_headers("application/json; charset=utf-8"),
        body.to_string(),
    )
        .into_response()
}

fn prefers_portuguese(accept_language: Option<&str>) -> bool {
    let Some(header) = accept_language else {
        return false;
    };
    let mut best_pt: f32 = -1.0;
    let mut best_en: f32 = -1.0;
    for part in header.split(',') {
        let mut pieces = part.trim().split(';');
        let lang = pieces.next().unwrap_or("").trim().to_ascii_lowercase();
        let q = pieces
            .find_map(|p| p.trim().strip_prefix("q="))
            .and_then(|v| v.parse::<f32>().ok())
            .unwrap_or(1.0);
        if lang == "pt" || lang.starts_with("pt-") {
            best_pt = best_pt.max(q);
        } else if lang == "en" || lang.starts_with("en-") {
            best_en = best_en.max(q);
        }
    }
    best_pt > 0.0 && best_pt >= best_en
}

fn pairing_page_html(portuguese: bool) -> &'static str {
    if portuguese {
        return r#"<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lemon Pairing</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f5f0; color: #171715; font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
  main { width: min(390px, 90vw); background: #ffffff; border: 1px solid rgba(23,23,21,.08); border-radius: 24px; padding: 28px 24px; box-shadow: 0 8px 28px rgba(23,23,21,.06); }
  h1 { margin: 0 0 8px; font-size: 21px; letter-spacing: -0.025em; }
  p { margin: 0 0 20px; color: #6b6a64; font-size: 14px; }
  input { width: 100%; box-sizing: border-box; padding: 14px 16px; border-radius: 16px; border: 1px solid rgba(23,23,21,.12); background: #faf9f6; color: #171715; font: 600 22px/1 ui-monospace, monospace; letter-spacing: .16em; text-align: center; text-transform: uppercase; }
  input:focus { outline: none; border-color: rgba(23,23,21,.4); background: #ffffff; }
  button { width: 100%; margin-top: 14px; padding: 14px; border: 0; border-radius: 999px; background: #f4bf1a; color: #171715; font: 600 15px system-ui, sans-serif; cursor: pointer; }
  button:hover { background: #e5ae0f; }
  button:disabled { opacity: .6; cursor: wait; }
  #msg { margin-top: 16px; font-size: 13.5px; min-height: 20px; text-align: center; }
  .ok { color: #2e8540; font-weight: 500; }
  .err { color: #c93b2b; }
</style>
</head>
<body>
<main>
  <h1>🍋 Conectar ao Lemon</h1>
  <p>Permita que o Lemon teste o jogo no Roblox Studio deste computador para o chat que enviou este código.</p>
  <form id="f">
    <input id="code" autocomplete="off" spellcheck="false" maxlength="12" placeholder="ABCD-EFGH" required>
    <button id="btn" type="submit">Conectar</button>
  </form>
  <div id="msg"></div>
</main>
<script>
  const input = document.getElementById('code');
  const btn = document.getElementById('btn');
  const msg = document.getElementById('msg');
  const frag = location.hash.replace(/^#/, '').trim();
  if (frag) {
    const clean = frag.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    input.value = clean.length === 8 ? clean.slice(0,4) + '-' + clean.slice(4) : frag;
    history.replaceState(null, '', '/');
  }
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    btn.disabled = true;
    msg.className = '';
    msg.textContent = 'Conectando…';
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: input.value, allow: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível conectar');
      msg.className = 'ok';
      msg.textContent = 'Conectado ao Lemon! Você já pode fechar esta aba.';
    } catch (err) {
      msg.className = 'err';
      msg.textContent = err.message || 'Não foi possível conectar';
      btn.disabled = false;
    }
  });
</script>
</body>
</html>"#;
    }
    r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lemon Pairing</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f5f0; color: #171715; font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
  main { width: min(390px, 90vw); background: #ffffff; border: 1px solid rgba(23,23,21,.08); border-radius: 24px; padding: 28px 24px; box-shadow: 0 8px 28px rgba(23,23,21,.06); }
  h1 { margin: 0 0 8px; font-size: 21px; letter-spacing: -0.025em; }
  p { margin: 0 0 20px; color: #6b6a64; font-size: 14px; }
  input { width: 100%; box-sizing: border-box; padding: 14px 16px; border-radius: 16px; border: 1px solid rgba(23,23,21,.12); background: #faf9f6; color: #171715; font: 600 22px/1 ui-monospace, monospace; letter-spacing: .16em; text-align: center; text-transform: uppercase; }
  input:focus { outline: none; border-color: rgba(23,23,21,.4); background: #ffffff; }
  button { width: 100%; margin-top: 14px; padding: 14px; border: 0; border-radius: 999px; background: #f4bf1a; color: #171715; font: 600 15px system-ui, sans-serif; cursor: pointer; }
  button:hover { background: #e5ae0f; }
  button:disabled { opacity: .6; cursor: wait; }
  #msg { margin-top: 16px; font-size: 13.5px; min-height: 20px; text-align: center; }
  .ok { color: #2e8540; font-weight: 500; }
  .err { color: #c93b2b; }
</style>
</head>
<body>
<main>
  <h1>🍋 Connect to Lemon</h1>
  <p>Let Lemon playtest in Roblox Studio on this computer for the chat that gave you this code.</p>
  <form id="f">
    <input id="code" autocomplete="off" spellcheck="false" maxlength="12" placeholder="ABCD-EFGH" required>
    <button id="btn" type="submit">Connect</button>
  </form>
  <div id="msg"></div>
</main>
<script>
  const input = document.getElementById('code');
  const btn = document.getElementById('btn');
  const msg = document.getElementById('msg');
  const frag = location.hash.replace(/^#/, '').trim();
  if (frag) {
    const clean = frag.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    input.value = clean.length === 8 ? clean.slice(0,4) + '-' + clean.slice(4) : frag;
    history.replaceState(null, '', '/');
  }
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    btn.disabled = true;
    msg.className = '';
    msg.textContent = 'Connecting…';
    try {
      const res = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: input.value, allow: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not connect');
      msg.className = 'ok';
      msg.textContent = 'Connected to Lemon! You can close this tab.';
    } catch (err) {
      msg.className = 'err';
      msg.textContent = err.message || 'Could not connect';
      btn.disabled = false;
    }
  });
</script>
</body>
</html>"#
}

async fn handle_index(State(state): State<LoopbackState>, headers: HeaderMap) -> Response {
    let host = headers.get("host").and_then(|v| v.to_str().ok());
    if !is_loopback_host(host, state.port) {
        return (StatusCode::FORBIDDEN, "forbidden host").into_response();
    }
    let accept_lang = headers.get("accept-language").and_then(|v| v.to_str().ok());
    (
        StatusCode::OK,
        security_headers("text/html; charset=utf-8"),
        pairing_page_html(prefers_portuguese(accept_lang)),
    )
        .into_response()
}

async fn handle_pair(
    State(state): State<LoopbackState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let host = headers.get("host").and_then(|v| v.to_str().ok());
    if !is_loopback_host(host, state.port) {
        return json_response(StatusCode::FORBIDDEN, serde_json::json!({ "error": "forbidden host" }));
    }

    let origin = headers.get("origin").and_then(|v| v.to_str().ok());
    if !is_same_origin(origin, state.port) {
        return json_response(StatusCode::FORBIDDEN, serde_json::json!({ "error": "forbidden origin" }));
    }

    let ct = headers.get("content-type").and_then(|v| v.to_str().ok());
    if !is_json_content_type(ct) {
        return json_response(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            serde_json::json!({ "error": "expected application/json" }),
        );
    }

    if body.len() > MAX_PAIR_BODY_BYTES {
        return json_response(
            StatusCode::PAYLOAD_TOO_LARGE,
            serde_json::json!({ "error": "body too large" }),
        );
    }

    let parsed: PairBody = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => {
            return json_response(StatusCode::BAD_REQUEST, serde_json::json!({ "error": "invalid JSON" }))
        }
    };

    if parsed.allow != Some(true) {
        return json_response(
            StatusCode::BAD_REQUEST,
            serde_json::json!({ "error": "pairing was not allowed" }),
        );
    }

    let Some(raw_code) = parsed.code else {
        return json_response(StatusCode::BAD_REQUEST, serde_json::json!({ "error": "missing code" }));
    };

    let Some(code) = normalize_pairing_code(&raw_code) else {
        return json_response(
            StatusCode::BAD_REQUEST,
            serde_json::json!({ "error": "invalid pairing code" }),
        );
    };

    match (state.on_pair)(code).await {
        Ok(thread_id) => json_response(
            StatusCode::OK,
            serde_json::json!({ "paired": true, "threadId": thread_id }),
        ),
        Err(error) => json_response(StatusCode::NOT_FOUND, serde_json::json!({ "error": error })),
    }
}

async fn handle_fallback(method: Method) -> Response {
    if method == Method::OPTIONS {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    json_response(StatusCode::NOT_FOUND, serde_json::json!({ "error": "not found" }))
}

pub fn build_router(port: u16, on_pair: PairCallback) -> Router {
    let state = LoopbackState { port, on_pair };
    Router::new()
        .route("/", get(handle_index))
        .route("/api/pair", post(handle_pair))
        .fallback(any(handle_fallback))
        .with_state(state)
}

pub async fn serve_loopback(port: u16, on_pair: PairCallback) -> Result<(), String> {
    let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| format!("bind {addr}: {e}"))?;
    let router = build_router(port, on_pair);
    axum::serve(listener, router)
        .await
        .map_err(|e| format!("loopback server error: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn t3_accepts_only_exact_loopback_hosts_and_origins() {
        assert!(is_loopback_host(Some("127.0.0.1:2938"), 2938));
        assert!(is_loopback_host(Some("localhost:2938"), 2938));
        assert!(!is_loopback_host(Some("evil.example:2938"), 2938));
        assert!(!is_loopback_host(Some("127.0.0.1:9999"), 2938));
        assert!(!is_loopback_host(None, 2938));

        assert!(is_same_origin(Some("http://127.0.0.1:2938"), 2938));
        assert!(is_same_origin(Some("http://localhost:2938"), 2938));
        assert!(!is_same_origin(Some("https://evil.example"), 2938));
        assert!(!is_same_origin(Some("null"), 2938));
        assert!(!is_same_origin(None, 2938));
    }

    #[test]
    fn t3_requires_application_json_content_type() {
        assert!(is_json_content_type(Some("application/json")));
        assert!(is_json_content_type(Some("application/json; charset=utf-8")));
        assert!(!is_json_content_type(Some("text/plain")));
        assert!(!is_json_content_type(Some("application/x-www-form-urlencoded")));
        assert!(!is_json_content_type(None));
    }
}
