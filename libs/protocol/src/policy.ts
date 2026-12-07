/**
 * Two lists, in opposite directions:
 *
 * - the companion never forwards a denied tool, even if the relay asks;
 * - the relay only forwards tools on its allowlist, so a compromised or overly
 *   broad Studio MCP cannot widen what Lemon may do.
 *
 * Anything not listed is refused. New Studio MCP tools have to be added here
 * on purpose, which is the maintenance cost we accept for a small surface.
 */
export const STUDIO_TOOL_ALLOWLIST = [
  'list_roblox_studios',
  'get_studio_state',
  'start_stop_play',
  'screen_capture',
  'get_console_output',
  'character_navigation',
  'script_read',
  'inspect_instance',
  'execute_luau',
] as const;

/**
 * Read-only playtesting still needs `execute_luau` for navigation and state
 * checks. Everything that publishes, deletes, or opens a cloud operation is
 * refused on both sides.
 */
export const STUDIO_TOOL_DENYLIST = [
  'open_cloud_invoke',
  'publish_place',
  'delete_instance',
  'set_instance_property',
  'insert_model',
  'upload_asset',
] as const;

export interface ToolPolicy {
  readonly allow: readonly string[];
  readonly deny: readonly string[];
}

export const defaultToolPolicy: ToolPolicy = {
  allow: STUDIO_TOOL_ALLOWLIST,
  deny: STUDIO_TOOL_DENYLIST,
};

export function isToolAllowed(
  name: string,
  policy: ToolPolicy = defaultToolPolicy,
): boolean {
  // Mirrors the 1..128 bound the frame schema gives every tool name, so an
  // absurd name is refused before it reaches either list.
  if (name.length === 0 || name.length > 128) return false;
  if (policy.deny.includes(name)) return false;
  return policy.allow.includes(name);
}
