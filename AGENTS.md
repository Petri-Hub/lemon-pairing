# AGENTS.md

## What this repository is

Lemon is an agent that playtests Roblox games. This repository lets him drive a
Roblox Studio that someone has open on their own computer: a relay in the
homelab, a companion on the person's PC, and a Hermes plugin that pairs one
Discord thread with one or more Studios.

## Before changing anything

- Read [THREAT-MODEL.md](THREAT-MODEL.md) and [README.md](README.md). The protocol and
  the policy lists decide what is safe; everything else is plumbing.
- Check the roadmap first. Do not build the next slice's behavior inside the
  current one.
- Run `make check` before opening a pull request. It is exactly what CI runs.

## Layout and boundaries

```text
apps/relay        MCP server for Hermes + WebSocket for companions
apps/companion    headless CLI companion (Bun), loopback page, Studio MCP pipe
apps/desktop      Tauri 2 desktop companion (Rust + React/Vite/Tailwind), tray, autostart, signed updates
apps/plugin       Hermes plugin (Python); never imported by TypeScript
libs/protocol     the only package both sides import
tools/fake-studio-mcp   test stand-in, no Roblox needed
```

- `protocol` imports nothing from `apps/`. If a frame or policy value is needed
  on both sides, it belongs there.
- `companion` and `desktop` must not import `relay`, even relatively (enforced by ESLint).
- `desktop` keeps its Rust runtime in `apps/desktop/src-tauri/` and its UI in `apps/desktop/src/`. Every threat defense mirrored in Rust (`policy.rs`, `protocol.rs`, `loopback.rs`, `studio_mcp.rs`) must keep its `T#` unit tests in sync with `libs/protocol`.
- `plugin` is Python because Hermes plugins are Python. It calls the relay over
  HTTP; it does not use the TypeScript packages.
- The companion spawns the user's Studio MCP command. Never replace it with a
  bundled copy, and never add a tool handler that reimplements one of its tools.
- `assets/` holds the README diagram. Edit `how-it-works.excalidraw` and export
  it to `how-it-works.svg`; do not hand-write the SVG.

## Rules

- **No new dependency without asking.** The runtime set is MCP SDK, Zod, and
  nothing else on the relay side.
- **One slice per pull request**, with its tests. A slice updates the roadmap
  and, when it closes a threat row, THREAT-MODEL.md.
- **Threat tests are named after the threat.** If you add a defense for T#, add
  a test whose name contains T#.
- **Fail closed.** Missing configuration, an unknown tool, an unstamped call, or
  a connection with no owning thread is a refusal, not a default.
- **Never commit a secret.** Signing keys, relay tokens, and companion tokens
  live in environment variables or local files that git ignores. `.env.example`
  files contain placeholders only.
- **The pairing page speaks to loopback only.** Do not add CORS, a CDN, a
  framework, or a fetch to anywhere but the companion.
- **Keep the companion small.** It is installed on other people's computers and
  must stay easy to read and to delete.

## Verification

```bash
make check
nx affected -t test
nx run relay:dev
```

For an end-to-end check without Roblox, start the relay with a throwaway signing
key, issue a code with `POST /pair/codes`, start the companion with
`LEMON_PAIRING_STUDIO_MCP="bun tools/fake-studio-mcp/src/main.ts"`, and claim
the code from the page's API. `GET /healthz` shows the connection count, and
`list_connections` over MCP shows what the relay sees.
