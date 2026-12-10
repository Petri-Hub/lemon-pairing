/// Tool policy mirrored from `libs/protocol/src/policy.ts`.
/// The companion re-checks every incoming `tools/call` so even a compromised
/// relay cannot invoke a dangerous Studio tool (threat T2).

pub const ALLOWED_STUDIO_TOOLS: &[&str] = &[
    "list_roblox_studios",
    "get_studio_state",
    "start_stop_play",
    "screen_capture",
    "get_console_output",
    "character_navigation",
    "script_read",
    "inspect_instance",
    "execute_luau",
];

pub const DENIED_STUDIO_TOOLS: &[&str] = &[
    "open_cloud_invoke",
    "publish_place",
    "delete_instance",
    "set_instance_property",
    "insert_model",
    "upload_asset",
];

pub fn is_tool_allowed(name: &str) -> bool {
    if DENIED_STUDIO_TOOLS.contains(&name) {
        return false;
    }
    ALLOWED_STUDIO_TOOLS.contains(&name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn t2_allows_the_nine_read_and_playtest_tools() {
        for tool in ALLOWED_STUDIO_TOOLS {
            assert!(is_tool_allowed(tool), "expected {tool} to be allowed");
        }
    }

    #[test]
    fn t2_denies_every_dangerous_and_unknown_tool() {
        for tool in DENIED_STUDIO_TOOLS {
            assert!(!is_tool_allowed(tool), "expected {tool} to be denied");
        }
        assert!(!is_tool_allowed("completely_unknown_tool"));
        assert!(!is_tool_allowed(""));
    }

    #[test]
    fn t2_allow_and_deny_lists_do_not_overlap() {
        for tool in DENIED_STUDIO_TOOLS {
            assert!(!ALLOWED_STUDIO_TOOLS.contains(tool));
        }
    }
}
