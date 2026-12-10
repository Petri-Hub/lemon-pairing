use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const PROTOCOL_VERSION: u8 = 1;
pub const MAX_MCP_MESSAGE_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_FRAME_BYTES: usize = MAX_MCP_MESSAGE_BYTES + 16 * 1024;
pub const MAX_STUDIO_TOOL_BYTES: usize = 64 * 1024;

/// 32-character alphabet matching `libs/protocol/src/pairing.ts` (I, O, 0, 1 omitted).
const PAIRING_ALPHABET: &str = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// Normalize a user-supplied pairing code into `XXXX-XXXX`, or `None` if invalid.
pub fn normalize_pairing_code(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .trim()
        .to_ascii_uppercase()
        .chars()
        .filter(|c| *c != '-' && !c.is_ascii_whitespace())
        .collect();

    if cleaned.len() != 8 {
        return None;
    }
    if !cleaned.chars().all(|c| PAIRING_ALPHABET.contains(c)) {
        return None;
    }

    Some(format!("{}-{}", &cleaned[..4], &cleaned[4..]))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StudioTool {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(rename = "inputSchema", skip_serializing_if = "Option::is_none")]
    pub input_schema: Option<Value>,
    /// Preserves `title`, `outputSchema`, `annotations`, `_meta`, etc.
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

impl StudioTool {
    pub fn within_size_cap(&self) -> bool {
        serde_json::to_vec(self)
            .map(|bytes| bytes.len() <= MAX_STUDIO_TOOL_BYTES)
            .unwrap_or(false)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudioHelloState {
    pub connected: bool,
    pub tools: Vec<StudioTool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum CompanionFrame {
    Hello {
        protocol: u8,
        #[serde(rename = "companionId")]
        companion_id: String,
        label: String,
        platform: String,
        #[serde(rename = "companionVersion", skip_serializing_if = "Option::is_none")]
        companion_version: Option<String>,
        studio: StudioHelloState,
    },
    Mcp {
        #[serde(rename = "requestId")]
        request_id: String,
        message: Value,
    },
    Ping,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum RelayFrame {
    Welcome {
        protocol: u8,
        #[serde(rename = "connectionId")]
        connection_id: String,
        #[serde(rename = "threadId")]
        thread_id: String,
    },
    Mcp {
        #[serde(rename = "requestId")]
        request_id: String,
        message: Value,
    },
    Pong,
    Error {
        #[serde(rename = "requestId", skip_serializing_if = "Option::is_none")]
        request_id: Option<String>,
        message: String,
    },
}

/// Size is checked before JSON parsing so a hostile peer cannot cause a large
/// allocation (threat T10).
pub fn parse_relay_frame(raw: &str) -> Option<RelayFrame> {
    if raw.len() > MAX_FRAME_BYTES {
        return None;
    }
    serde_json::from_str(raw).ok()
}

pub fn json_rpc_error(id: Value, code: i64, message: &str) -> Value {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": {
            "code": code,
            "message": message,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn t5_normalizes_valid_pairing_codes_and_rejects_bad_ones() {
        assert_eq!(
            normalize_pairing_code("abcd efgh"),
            Some("ABCD-EFGH".to_string())
        );
        assert_eq!(
            normalize_pairing_code("lzqq-nbql"),
            Some("LZQQ-NBQL".to_string())
        );
        assert_eq!(normalize_pairing_code("ABCD-EFG0"), None);
        assert_eq!(normalize_pairing_code("ABCD-EFGI"), None);
        assert_eq!(normalize_pairing_code("SHORT"), None);
    }

    #[test]
    fn t10_rejects_oversized_and_malformed_relay_frames() {
        let oversized = "x".repeat(MAX_FRAME_BYTES + 1);
        assert!(parse_relay_frame(&oversized).is_none());
        assert!(parse_relay_frame("{").is_none());
        assert!(parse_relay_frame(r#"{"type":"explode"}"#).is_none());
    }

    #[test]
    fn preserves_output_schema_and_extra_tool_metadata() {
        let raw = r#"{
            "name": "execute_luau",
            "title": "Execute Luau",
            "description": "Run Luau",
            "inputSchema": {"type": "object"},
            "outputSchema": {"type": "object", "properties": {"ok": {"type": "boolean"}}}
        }"#;
        let tool: StudioTool = serde_json::from_str(raw).expect("valid tool");
        assert!(tool.within_size_cap());
        assert_eq!(tool.extra.get("title"), Some(&Value::String("Execute Luau".into())));
        assert!(tool.extra.contains_key("outputSchema"));
    }
}
