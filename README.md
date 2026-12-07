# lemon-pairing

**Pair the Lemon agent with remote Roblox Studio instances.**

Lemon plays the game to find bugs that static analysis and CI cannot. To do that
he needs a Studio that a person actually has open, on their own computer, and
the pairing must be something a person can approve in a few seconds without
exposing their machine to the internet.

## Why it exists

Roblox Studio MCP runs on the machine with the editor, over stdio. Lemon runs in
a container in the homelab. The gap between those two is what this repository
fills: a small relay Lemon can reach, a small companion the person installs, and
a local page that binds one Studio to one Discord thread.

The design constraints that shaped it:

- no public tunnel into anybody's PC;
- no reimplementation of Roblox Studio MCP tools, so new tools keep working;
- one Lemon thread can be paired with several Studios, possibly owned by
  different people, and Lemon chooses which one to use per call;
- pairing survives a relay restart without a database.

## How it works

```text
Discord thread ── /pair ──> Hermes plugin ── POST /pair/codes ──> relay
                                   │                                 │
                            replies with the link                    │
                                   │                                 │
  person's browser ──> 127.0.0.1:2938 ── POST /pair/claim ────────────┤
                                   │                                 │
                              companion  <── signed token ────────────┘
                                   │
                             WebSocket (Bearer token)
                                   │
                            Studio MCP (stdio)
                                   │
                              Roblox Studio
```

1. Someone in the thread sends `/pair`. The plugin asks the relay for a
   one-time code bound to that thread and user, and replies with
   `http://127.0.0.1:2938/#CODE`.
2. The page is served by the companion on loopback. The person pastes the code
   and presses Allow.
3. The companion claims the code over HTTPS, receives a token signed by the
   relay, stores it with owner-only permissions, and connects over WebSocket.
4. Lemon sees the Studio through the relay's MCP endpoint, scoped to the thread
   that paired it.

The page never learns the relay address from the link: it is built into the
running companion. The code travels in the URL fragment, so it does not reach
the page's HTTP request.

## Status

Slice 1, the skeleton, is complete: the workspace, the protocol library, the
relay with its MCP surface, the companion with its local pairing page, the
Hermes plugin with `/pair` and the call stamp, a fake Studio MCP, and CI.

Pairing, claim, token signing, the WebSocket registration, and
`list_connections` are verified end to end against the fake Studio. The tool
pass-through itself is slice 2; until then the relay answers MCP tool calls with
an explicit "not implemented yet" error.

## Technologies

| Piece                | Choice                  | Why                                                          |
| -------------------- | ----------------------- | ------------------------------------------------------------ |
| Workspace            | Nx + pnpm               | `nx affected` in CI, one protocol library, module boundaries |
| Runtime and binaries | Bun                     | one command builds Linux and Windows companions              |
| Protocol             | TypeScript + Zod        | one schema for both sides, validated at every boundary       |
| MCP                  | official TypeScript SDK | no hand-written JSON-RPC on the relay side                   |
| Relay image          | Bun distroless          | a single bundled file, no `node_modules` in production       |
| Hermes plugin        | Python + uv             | Hermes plugins are Python; that part cannot be TypeScript    |

## What's inside

```text
apps/
  relay/        MCP for Lemon, WebSocket for companions, pairing codes
  companion/    loopback pairing page, Studio MCP pipe, token storage
  plugin/       Hermes /pair command and the pre-tool-call stamp
libs/
  protocol/     frames, pairing codes, JSON-RPC, tool allow/deny policy
tools/
  fake-studio-mcp/   stdio stand-in used by tests and CI
```

## Installation

The relay belongs in the homelab, not on a laptop:

```bash
docker run -p 8080:8080 \
  -e LEMON_PAIRING_SIGNING_KEY='<32+ random characters>' \
  -e LEMON_PAIRING_RELAY_TOKEN='<long random token>' \
  -e LEMON_PAIRING_USERS='discord-id-1,discord-id-2' \
  ghcr.io/petri-hub/lemon-pairing/relay:main
```

The companion is a single binary. Set the relay address and the command that
starts the Studio MCP the person already uses, then run it:

```bash
LEMON_PAIRING_RELAY_URL=https://relay.example.test \
LEMON_PAIRING_STUDIO_MCP='npx -y <studio-mcp-package>' \
./lemon-pairing run
```

Without a saved token the companion prints its loopback page and waits for a
code. `lemon-pairing status` shows what is paired; `lemon-pairing pair` forces a
new pairing.

Install the plugin into Lemon with Hermes, then add `studio` to the Discord tool
set. The plugin's install path and the exact Hermes commands are slice 3; see
the roadmap.

## Development

Requirements: Node 24+, pnpm 12+, Bun (for binaries), uv (for the plugin).

```bash
pnpm install
make check          # format, lint, typecheck, test, build — the same as CI
nx affected -t test # only what your change touches
```

Useful targets:

```bash
nx run relay:dev
nx run companion:dev
nx run fake-studio-mcp:start
```

`make check` builds both companion binaries, which needs Bun on `PATH`
(`~/.bun/bin` by default).

## Security

Read [SECURITY.md](SECURITY.md) before changing the protocol, the policy lists,
or anything that decides who may reach a Studio. Every threat there is a test.

## Roadmap

- [x] Skeleton: workspace, protocol, relay, companion page, plugin stamp, CI
- [ ] Pipe: tool pass-through, per-call ownership, allowlist on both sides
- [ ] Lemon: install the plugin, lab service, his Discord tool set
- [ ] Friends: Windows and Linux install, autostart, the `playtest` skill
