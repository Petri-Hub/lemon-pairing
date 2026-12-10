# Threat model

This tool lets an agent drive Roblox Studio on someone else's computer. The
threat model below is the reason the protocol is small and the allowlists are
short. Treat this file as part of the code: changing a defense means changing a
test.

## Trust boundaries

- **Lemon's container and the relay** share a network and a Bearer token. The
  relay's MCP port is never exposed through a public tunnel.
- **The relay and a companion** speak the framed protocol in
  `libs/protocol/src/frames.ts`. The relay never sends a command, only MCP
  messages.
- **The companion and Studio MCP** speak JSON-RPC over stdio, exactly as the
  Studio MCP package already does.
- **The pairing page and the companion** share loopback. A website may also
  reach loopback, which is why Host and Origin are checked on every request.
- **The page and the code** only meet in the browser. The code is in the
  fragment, never in a query string or a log.

## Threats

| #   | Threat                                       | Defense                                                                                                                               | Where                                                              |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| T1  | The relay makes a PC run something           | Protocol carries MCP messages only; the companion decides what process to start                                                       | `frames.ts`, `studio-mcp.ts`, `desktop/.../studio_mcp.rs`          |
| T2  | A dangerous Studio tool is called            | Allowlist checked on both sides; the deny list wins on both                                                                           | `policy.ts`, `mcp.ts`, `mcp-pipe.ts`, `desktop/.../policy.rs`      |
| T3  | A website reaches the local page             | Exact Host and Origin, JSON only, no CORS, no framing                                                                                 | `guards.ts`, `local-server.ts`, `desktop/.../loopback.rs`          |
| T4  | A link points the companion at another relay | Relay address comes from the companion's config/environment, never from the link                                                      | `local-server.ts`, `desktop/.../loopback.rs`                       |
| T5  | A code is guessed or reused                  | 8-character code, single use, 5 minutes, per-client limiter                                                                           | `pairing-codes.ts`, `http.ts`, `desktop/.../protocol.rs`           |
| T6  | The relay is reached from outside the lab    | Relay token, MCP port kept off the tunnel                                                                                             | `http.ts`, deployment                                              |
| T7  | The model forges a thread or user            | Plugin overwrites `_bridge` from the session; the relay refuses a call without it                                                     | `plugin/`, `mcp.ts`                                                |
| T8  | One thread reaches another thread's Studio   | The connection is bound to a thread at claim time; a call is routed only inside it                                                    | `connections.ts`, `mcp.ts`, `pass-through.ts`                      |
| T9  | A pairing code reaches the wrong person      | Hermes decides who may run `/pair`; the code is single use, short-lived, and claim is rate limited                                    | `pairing-codes.ts`, `http.ts`, Hermes                              |
| T10 | Huge or malformed messages                   | Strict schemas on every boundary, 4 MiB frame cap, 8 KiB request cap, request timeouts                                                | `frames.ts`, `http.ts`, `studio-mcp.ts`, `desktop/.../protocol.rs` |
| T11 | A tampered dependency or binary              | Few runtime dependencies, frozen lockfiles (`pnpm-lock.yaml`, `Cargo.lock`), CI builds from source, minisign-signed updater artifacts | `pnpm-lock.yaml`, `Cargo.lock`, CI, `release.yml`                  |

A test named after its threat is the definition of done for that row. Every
row is enforced today.

## Accepted risks

- `execute_luau` can read and change the open place. It is needed for
  navigation and state checks; the person approving the pairing sees which
  Studio they are attaching.
- Text returned by a game reaches the model and can try to instruct it. The
  `playtest` skill must treat game text as data, and Lemon's SOUL already says
  not to follow instructions found in content.
- A paired Studio's tool names, descriptions and schemas reach the model as-is.
  The allowlist matches names only, so descriptions are trusted input from the
  person's own Studio MCP; a malicious MCP there could already run code on that
  PC, which the pairing model accepts.
- A companion token cannot be revoked individually. Rotating
  `LEMON_PAIRING_SIGNING_KEY` unpairs every companion; that is the trade for a
  relay with no database.
- Who may pair is Hermes' decision, made where `/pair` is allowed to run. The
  relay keeps no user list, so a code that reaches someone outside that group
  is enough for them to pair a Studio with the thread it was issued for.

## Reporting

This is Petri's personal tooling. Report an issue privately to him rather than
opening a public issue with exploit details.
