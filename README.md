<h1 align="center">🍋 lemon-pairing</h1>

<br>

<h3 align="center">Pair the Lemon agent with remote Roblox Studio instances.<br>Playtesting on someone else's machine, without a tunnel into it</h3>

<p align="center">
  <a href="https://github.com/Petri-Hub/lemon-pairing/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Petri-Hub/lemon-pairing/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/Petri-Hub/lemon-pairing/actions/workflows/publish.yml"><img alt="Publish" src="https://github.com/Petri-Hub/lemon-pairing/actions/workflows/publish.yml/badge.svg" /></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/Petri-Hub/lemon-pairing" /></a>
  <img alt="Time spent" src="https://img.shields.io/endpoint?url=https%3A%2F%2Flab-wakapi.petri.zip%2Fapi%2Fcompat%2Fshields%2Fv1%2FPetri%2Fproject%3Alemon-pairing%2Finterval%3Aall_time&label=time%20spent&logo=wakatime&logoColor=white&color=blue&cacheSeconds=3600" />
</p>

<br>

## About

> **TL;DR:** Lemon plays the games the group builds in Roblox to find the bugs that static analysis and CI cannot. To do that he needs a Studio that a person actually has open, on their own computer, and nobody should have to open a port at home for it. This repository is the bridge between them: a relay in my [lab](https://github.com/Petri-Hub/lab) that Lemon reaches over MCP, a small companion installed on the person's PC, and a page served only through loopback where the person approves the pairing in a few seconds. One Discord thread can pair with several Studios, possibly from different people, and Lemon picks which one to use per call.

## Download

Install the companion on the computer where you open Roblox Studio, then send `/pair` or `$pair` to Lemon in Discord or Telegram.

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/windows11/windows11-original.svg" width="56" height="56" alt="Windows" /><br>
      <strong>Windows 10 or 11</strong><br><br>
      <a href="https://github.com/Petri-Hub/lemon-pairing/releases/latest/download/Lemon-Pairing_windows_x64-setup.exe"><img alt="Download for Windows" src="https://img.shields.io/badge/Download_for_Windows-B6F23A?style=for-the-badge&labelColor=0D1406" /></a><br>
      <sub>If Windows says it protected your PC, click <b>More info</b>, then <b>Run anyway</b>.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/linux/linux-original.svg" width="56" height="56" alt="Linux" /><br>
      <strong>Linux</strong><br><br>
      <a href="https://github.com/Petri-Hub/lemon-pairing/releases/latest/download/Lemon-Pairing_linux_amd64.AppImage"><img alt="Download the AppImage" src="https://img.shields.io/badge/Download_AppImage-B6F23A?style=for-the-badge&labelColor=0D1406" /></a><br>
      <sub>On Ubuntu or Debian, the <a href="https://github.com/Petri-Hub/lemon-pairing/releases/latest/download/Lemon-Pairing_linux_amd64.deb"><code>.deb</code> package</a> installs it system-wide. Studio runs through Vinegar, which needs <a href="#linux-with-vinegar">one more step</a>.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="https://cdn.simpleicons.org/apple/A2AAAD" width="56" height="56" alt="macOS" /><br>
      <strong>macOS</strong><br><br>
      <img alt="Not available" src="https://img.shields.io/badge/Not_available-D73A49?style=for-the-badge&labelColor=0D1406" /><br>
      <sub>There is no Mac build yet, because nobody in the group has a Mac to test it on.</sub>
    </td>
  </tr>
</table>

The app updates itself after that. Every version is on the [releases page](https://github.com/Petri-Hub/lemon-pairing/releases).

### Linux with Vinegar

Roblox Studio has no Linux build, so on Linux it runs through [Vinegar](https://vinegarhq.org/), and its MCP server runs inside Vinegar's sandbox. The app can't start it there by itself, so it looks for a small script at `~/.local/bin/roblox-studio-mcp` that does.

1. Install Vinegar from [Flathub](https://flathub.org/apps/org.vinegarhq.Vinegar) and open Studio through it once.
2. In Studio, open **Assistant**, click **…** > **Manage MCP Servers** and turn on **Enable Studio as MCP server**.
3. Copy the script and make it executable:

   ```sh
   mkdir -p ~/.local/bin
   curl -fsSL https://raw.githubusercontent.com/Petri-Hub/lemon-pairing/main/tools/vinegar-studio-mcp/roblox-studio-mcp -o ~/.local/bin/roblox-studio-mcp
   chmod +x ~/.local/bin/roblox-studio-mcp
   ```

4. With Studio open, click **Refresh** in the app's settings. The home screen stops asking you to open Studio.

The script reads Vinegar's own folders, so a Vinegar update that moves them breaks it. It has been tested with Vinegar 1.9 on Ubuntu 25.10. Other MCP clients, such as Claude Code, can run the same script.

## How it works

<p align="center">
  <img src="assets/how-it-works.svg" alt="A Discord thread sends /pair to Lemon, whose Hermes plugin asks the relay for a one-time code. The person approves the code on the companion page at 127.0.0.1:2938, the companion connects to the relay with a signed token, and speaks to Roblox Studio over the Studio MCP on stdio." />
</p>

1. Someone in the thread sends `/pair` or `$pair`. The plugin asks the relay for a one-time code bound to that thread and user, and replies with `http://127.0.0.1:2938/#CODE`.
2. The page is served by the companion on loopback. The person pastes the code and presses Allow.
3. The companion claims the code over HTTPS, receives a token signed by the relay, stores it with owner-only permissions, and connects over WebSocket.
4. Lemon sees the Studio through the relay's MCP endpoint, scoped to the thread that paired it.

Four surfaces meet here, and confusing them is the usual first mistake:

| Between              | Who is the client | Who is the server      | Transport                                     |
| -------------------- | ----------------- | ---------------------- | --------------------------------------------- |
| Lemon and the relay  | Hermes            | relay, route `/mcp`    | MCP Streamable HTTP + Bearer token            |
| relay and companion  | each other        | relay, route `/ws`     | JSON frames of our own, size-capped           |
| companion and Studio | companion         | the Studio MCP process | JSON-RPC 2.0 over stdio, one line per message |
| person and companion | the browser       | the loopback page      | HTTP on `127.0.0.1:2938`                      |

The page never learns the relay address from the link: it is built into the running companion, so a link cannot point a PC at another relay. The code travels in the URL fragment, so it never reaches the page's HTTP request, its logs, or a proxy in between.

The relay never starts a process and never sends a command. It forwards MCP messages; the companion decides which Studio MCP to run and which tools it will announce.

## Philosophy

**No tunnel into anyone's PC.**
The person installs a small binary, and that binary dials out. Nothing at home listens on a public address, and there is no reverse proxy that would have to be trusted with somebody else's machine.

**The person approves on their own machine.**
A pairing is a local decision, made on a page only that computer can reach. The code in Discord only identifies the thread; the approval happens where the Studio is.

**Pass the tools through, do not reimplement them.**
The companion speaks the same Studio MCP the person already uses, so a new tool keeps working without a change here. The allowlist narrows what is reachable; it does not invent a second API.

**One thread, several Studios.**
The model of ownership is a thread, not a user. One Lemon thread can be paired with two people's editors at once, and Lemon chooses which one a call goes to. The relay reads the thread from the `_bridge` the plugin stamps; when the thread has more than one Studio, the call also carries `_connection` with an id from `list_connections`.

**A closed Studio is a pause, not a failure.**
The companion starts the Studio MCP again whenever a request needs it, and re-reads the tool list while it waits. Pairing before Studio opens, closing Studio mid-call, or crashing the MCP process all recover on their own: nobody restarts the companion or re-pairs. A single call may take up to 60 seconds, enough for a `playtest` that walks a character across the place.

**No database.**
Pairing codes live in memory for five minutes and tokens are signed, not stored. A relay restart unpairs nobody. The trade-off is revocation: a leaked token is only revoked by rotating the signing key, which unpairs everyone.

**Small enough to read.**
Four small projects and one shared protocol library. Every defense in [THREAT-MODEL.md](THREAT-MODEL.md) has a test named after its threat, because this tool drives an editor on a computer I do not control.

## Pairing a Studio

The handshake is four HTTP calls and one WebSocket upgrade, and each of them answers a different question: who is asking, what may they reach, and how does the relay know the machine is the one it paired.

**1. The plugin asks for a code.** `POST /pair/codes` is authenticated with the relay's machine token, not with a companion token. The plugin sends the thread and the user from the Hermes session; nothing in the body is trusted beyond that.

```http
POST /pair/codes
Authorization: Bearer $LEMON_PAIRING_RELAY_TOKEN
Content-Type: application/json

{"threadId":"discord-thread","userId":"discord-user"}
```

**2. The relay issues it in memory.** Eight characters from a 32-character alphabet, with `I`, `O`, `0` and `1` removed because people read these aloud and type them by hand. They expire after five minutes and are deleted the moment they are claimed.

Who may run `/pair` is Hermes' decision, made where the command is allowed to run. The relay keeps no user list of its own, so there is one place to change when someone joins or leaves.

```ts
// apps/relay/src/pairing-codes.ts, in essence
issue(threadId, userId) {
  const code = generatePairingCode(randomBytes);
  this.#codes.set(code, { code, threadId, userId, expiresAt: now + ttl });
  return pending;
}
claim(code) {
  const pending = this.#codes.get(code);
  if (pending === undefined) return null;
  this.#codes.delete(code); // single use
  return pending;
}
```

**3. The person approves on loopback.** The page only answers to a `Host` of exactly `127.0.0.1:2938` or `localhost:2938`, only accepts a same-origin JSON `POST /api/pair` of at most 1 KiB, and answers with a CSP that forbids frames and any external source. The relay address is not part of the request: the companion already has it.

**4. The companion claims and receives a token.** `POST /pair/claim` is unauthenticated by design, because the code is the credential. It is limited to ten attempts per minute per client address, which is why an eight-character code from a 32-letter alphabet is not brute-forceable in practice.

```http
POST /pair/claim
Content-Type: application/json

{"code":"ABCD-EFGH","label":"Roblox Studio","companionId":"<uuid>"}
```

```json
{
  "token": "eyJ2IjoxLCJjb21wYW5pb25JZCI6Ii4uLiJ9.9mK...",
  "companionId": "...",
  "threadId": "discord-thread",
  "userId": "discord-user"
}
```

**5. The companion stores it and connects.** The token lands in `config.json` under the user's config directory with mode `0600`, written to a temporary file and renamed so an interrupted write cannot leave a half-written pairing. The desktop app (`apps/desktop`) stores a v2 list so one PC can stay paired with multiple Discord/Telegram threads concurrently, and automatically migrates legacy v1 configs on startup. The WebSocket upgrade carries each thread's token as `Authorization: Bearer ...`; the relay verifies the signature before accepting.

```json
// ~/.config/lemon-pairing/config.json (never edited by hand)
{
  "relayUrl": "https://relay.example",
  "token": "eyJ2IjoxLC...",
  "companionId": "uuid",
  "label": "Roblox Studio",
  "threadId": "discord-thread"
}
```

**6. The companion announces itself.** It sends one `hello` with the label, the platform, and the tools it currently sees, and the relay replies with the connection id and the thread it resolved from the token. From then on the Studio is visible to Lemon as MCP tools.

```json
{
  "type": "hello",
  "protocol": 1,
  "companionId": "uuid",
  "label": "Roblox Studio",
  "platform": "linux-x64",
  "studio": { "connected": true, "tools": [{ "name": "execute_luau" }] }
}
```

A wrong or expired code gives `404` and the page says so; the code is not reused. If Studio is closed at that moment the pairing still succeeds: `hello.studio.tools` is empty, and the list is filled in when Studio opens.

## The protocol between the relay and the companion

This is not raw MCP on the wire. It is a small envelope, validated with Zod on both ends, where a `type` decides the rest. Every message goes through size, then JSON, then schema, in that order; a failure drops the frame instead of substituting a default.

| Frame           | Direction          | Fields                                                            | Purpose                                                        |
| --------------- | ------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| `hello`         | companion to relay | protocol, companionId, companionVersion?, label, platform, studio | Register the connection and announce the allowed tools. Once.  |
| `welcome`       | relay to companion | protocol, connectionId, threadId                                  | Confirm the registration and give the connection its id.       |
| `mcp`           | both ways          | requestId, message                                                | One JSON-RPC request or response. The id belongs to the relay. |
| `ping` / `pong` | companion / relay  | -                                                                 | Keep the socket alive.                                         |
| `error`         | relay to companion | requestId?, message                                               | Refuse an out-of-order registration or a bad frame.            |

```ts
// libs/protocol/src/frames.ts, trimmed
z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    protocol: z.literal(1),
    companionId: z.string().min(8).max(64),
    label: z.string().min(1).max(80),
    platform: z.string().min(1).max(40),
    studio: z.object({
      connected: z.boolean(),
      tools: z.array(studioToolSchema).max(512),
    }),
  }),
  z.object({
    type: z.literal('mcp'),
    requestId: z.string().min(1).max(64),
    message: jsonRpcMessageSchema,
  }),
  z.object({ type: z.literal('ping') }),
]);
```

The socket rules are implicit and live in `apps/relay/src/main.ts`:

- An `mcp` frame before `hello` is refused with "register before sending MCP messages".
- A second `hello` is refused with "connection is already registered".
- A thread accepts up to 8 companions, because the thread, not the user, is the unit of ownership.
- When the socket closes, the relay drops the connection and fails every pending call from it immediately instead of waiting for the timeout.

Frames carry at most 4 MiB of MCP payload plus 16 KiB of envelope, which is enough for a screenshot or a large Luau script and small enough that a broken peer cannot exhaust memory. The limit is defined once, in `libs/protocol/src/frames.ts`.

## A tool call, hop by hop

A call touches five places, and each one does a single job.

```
model → plugin hook → relay /mcp → companion → Studio MCP
```

**The plugin overwrites what the model sent.** Before a call leaves Hermes, the `pre_tool_call` hook sees the tool name and the arguments. When the name starts with `mcp__studio__`, it replaces `_bridge` with the real session's thread and user. Replacing, not merging, is the point: a model that forges a thread id loses it here.

```python
return {"action": "modify", "args": {
    "_bridge": {"threadId": "thread-1", "userId": "user-1"},
    "code": "return 1",
}}
```

**The relay picks the Studio and applies the policy.** The thread comes from `_bridge`; the user is recorded but is not a routing criterion, since a thread can hold Studios paired by different people. Without `_bridge` the call is refused before anything else runs.

```ts
// apps/relay/src/mcp.ts, in essence
const candidates = connections.forThread(bridge.data.threadId);
const target = chooseConnection(candidates, choice.data);
// none → error; bad _connection → error with the list;
// exactly one → that one; several without _connection → error with the list

if (!target.tools.some((tool) => tool.name === name))
  return textResult(`${target.label} does not expose ${name}`, true);

const response = await passThrough.call(target, {
  jsonrpc: '2.0',
  id: randomUUID(),
  method: 'tools/call',
  params: { name, arguments: forwarded },
});
```

**The relay correlates by id and by connection.** Every call gets a `requestId` and a 60-second timer, and a companion can only settle calls belonging to its own connection, so guessing an id from another thread gets nothing (threat T8 in the threat model). A Studio also has a ceiling of 16 calls in flight, so a runaway loop is refused instead of queued.

```ts
// apps/relay/src/pass-through.ts, in essence
if (this.#countFor(connection.id) >= this.#maxPending)
  return Promise.reject(
    new Error('... calls in flight; wait for one to finish'),
  );

const requestId = randomUUID();
this.#pending.set(requestId, {
  connectionId: connection.id,
  resolve,
  reject,
  timer,
});
connection.send({ type: 'mcp', requestId, message });
```

**The companion checks again and answers with the relay's id.** The relay could have been compromised, so the companion re-runs the allowlist before touching Studio. It uses a numeric id of its own on stdio and, on the way back, restores the relay's id so the pending call resolves.

```ts
// apps/companion/src/mcp-pipe.ts, in essence
if (!isToolAllowed(name))
  return failure(id, -32601, `the companion does not forward ${name}`);

const response = await studio.callTool(name, args ?? {});
return { ...response, id }; // keep the relay's id on the way out
```

What comes back is an MCP `CallToolResult`, usually `content: [{ type: 'text' | 'image', ... }]`. The relay only checks that `content` is an array and returns the rest untouched, so the model sees exactly what Studio answered.

## Tokens, codes and what they prove

```
payload {v, companionId, threadId, userId, label, iat}
  → JSON → base64url = body
  → HMAC-SHA256(body, signing key) → base64url = signature
  → token = body + "." + signature
```

| Question              | Answer                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where the token lives | Only on the person's PC, in `config.json` with mode `0600`. The relay stores no token at all.                                                               |
| How long it is valid  | Until the signing key is rotated. There is no `exp`, so a relay restart unpairs nobody.                                                                     |
| What it proves        | That this companionId, thread, user and label were issued by the relay, because only the key can sign.                                                      |
| How it is verified    | The signature is recomputed and compared with `timingSafeEqual`; then Zod parses the payload, and an `iat` more than five minutes in the future is refused. |
| What it is not        | A JWT (no header, no declared algorithm), a server-side session, or an individually revocable token.                                                        |
| What it costs         | A leaked token is revoked by rotating the key, which unpairs every companion.                                                                               |

Three secrets exist and they are not interchangeable:

- `LEMON_PAIRING_SIGNING_KEY` signs companion tokens. It never leaves the relay.
- `LEMON_PAIRING_RELAY_TOKEN` authenticates Lemon and the plugin against the relay. It never leaves the lab.
- the companion token is issued by the relay and stored on the person's PC.

The pairing code is a fourth, much shorter-lived credential: eight characters, five minutes, one use, and ten claim attempts per minute per address.

## What can reach a Studio

Two lists, in opposite directions, in `libs/protocol/src/policy.ts`. The relay only forwards what is on the allowlist, so a broad Studio MCP cannot widen what Lemon may do. The companion refuses anything on the denylist even if the relay asks, so a compromised relay cannot either. Deny wins over allow.

```ts
// allowed (9)
list_roblox_studios  get_studio_state  start_stop_play  screen_capture
get_console_output   character_navigation  script_read  inspect_instance  execute_luau

// denied (6) — these win even if someone adds them to the allowlist
open_cloud_invoke  publish_place  delete_instance
set_instance_property  insert_model  upload_asset
```

`execute_luau` stays allowed on purpose: navigating and checking state needs it. Everything that publishes, deletes or reaches the cloud is refused on both sides. Adding a new Studio MCP tool means adding it here, on purpose; that is the maintenance cost of a small surface.

The accepted risks are written down rather than hidden: `execute_luau` can change the open place, text coming from the game reaches the model and may try to instruct it, and the tool metadata from the Studio MCP is trusted, because a malicious MCP there would already run code on that PC. [THREAT-MODEL.md](THREAT-MODEL.md) has one row per threat and the defense that closes it.

## When something dies

Everything here is built to recover without a person restarting anything.

| Event                          | What happens                                                                                                                                               | Where                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Studio is closed when pairing  | The pairing completes with an empty tool list, the list is re-read every 60 s, and when Studio opens the socket is recreated so the new list is announced. | `main.ts`, `studio-mcp.ts`   |
| Studio MCP dies mid-call       | The pending call fails with "Studio MCP exited", and the next call spawns a fresh process and initializes it. A failed initialize is not cached.           | `studio-mcp.ts`              |
| The tool list changes          | While Studio is healthy it is compared every 15 s; a change closes the socket and reconnects with a new `hello`.                                           | `main.ts`                    |
| The relay restarts             | The companion reconnects every 5 s. The token stays valid because it is signed, not stored.                                                                | `main.ts`, `relay-client.ts` |
| Lemon's MCP client loses state | The relay answers `404 unknown session` and the client initializes again; a second client gets a session of its own (4 at most, 10 minutes idle).          | `mcp.ts`                     |
| The companion dies             | The relay drops the connection and fails its pending calls at once; later calls get a clear error.                                                         | `main.ts`, `pass-through.ts` |
| The model fires too much       | Above 16 calls in flight for one Studio, the call returns an error asking it to wait.                                                                      | `pass-through.ts`            |
| `config.json` is corrupt       | It reads as "not paired" and the person runs the pairing again.                                                                                            | `config.ts`                  |

## What's inside

| Piece                   | What it does                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| `apps/relay`            | MCP for Lemon, the WebSocket for companions, one-time pairing codes and signed tokens                    |
| `apps/desktop`          | Tauri 2 desktop companion (Windows + Linux): tray resident mode, multi-thread UI, autostart, auto-update |
| `apps/companion`        | Headless CLI companion (Bun): loopback pairing page, token storage, and the pipe to the Studio MCP       |
| `apps/plugin`           | Hermes `/pair` and `$pair` handlers and the `_bridge` stamp on every tool call                           |
| `libs/protocol`         | Frames, pairing codes, JSON-RPC, and the tool allow/deny policy                                          |
| `tools/fake-studio-mcp` | A stdio stand-in used by the tests and CI, so nothing needs Roblox to run                                |

## Technologies

<table align="center">
  <tr>
    <td align="center" width="112"><a href="https://nx.dev/"><img src="https://cdn.simpleicons.org/nx" width="42" height="42" alt="Nx" /><br>Nx</a></td>
    <td align="center" width="112"><a href="https://pnpm.io/"><img src="https://cdn.simpleicons.org/pnpm" width="42" height="42" alt="pnpm" /><br>pnpm</a></td>
    <td align="center" width="112"><a href="https://www.typescriptlang.org/"><img src="https://cdn.simpleicons.org/typescript" width="42" height="42" alt="TypeScript" /><br>TypeScript</a></td>
    <td align="center" width="112"><a href="https://zod.dev/"><img src="https://cdn.simpleicons.org/zod" width="42" height="42" alt="Zod" /><br>Zod</a></td>
    <td align="center" width="112"><a href="https://bun.sh/"><img src="https://cdn.simpleicons.org/bun" width="42" height="42" alt="Bun" /><br>Bun</a></td>
    <td align="center" width="112"><a href="https://docs.docker.com/"><img src="https://cdn.simpleicons.org/docker" width="42" height="42" alt="Docker" /><br>Docker</a></td>
  </tr>
  <tr>
    <td align="center" width="112"><a href="https://create.roblox.com/docs/studio"><img src="https://cdn.simpleicons.org/robloxstudio" width="42" height="42" alt="Roblox Studio" /><br>Roblox Studio</a></td>
    <td align="center" width="112"><a href="https://modelcontextprotocol.io/"><img src="https://cdn.simpleicons.org/modelcontextprotocol" width="42" height="42" alt="Model Context Protocol" /><br>MCP</a></td>
    <td align="center" width="112"><a href="https://www.python.org/"><img src="https://cdn.simpleicons.org/python" width="42" height="42" alt="Python" /><br>Python</a></td>
    <td align="center" width="112"><a href="https://docs.astral.sh/uv/"><img src="https://cdn.simpleicons.org/uv" width="42" height="42" alt="uv" /><br>uv</a></td>
    <td align="center" width="112"><a href="https://docs.github.com/en/actions"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/githubactions/githubactions-original.svg" width="42" height="42" alt="GitHub Actions" /><br>GitHub Actions</a></td>
    <td align="center" width="112"><a href="https://vitest.dev/"><img src="https://cdn.simpleicons.org/vitest" width="42" height="42" alt="Vitest" /><br>Vitest</a></td>
  </tr>
</table>

Bun does three jobs here and Node none of them: it serves the relay, it compiles the companion to a single binary, and it speaks stdio with the Studio MCP. Node 24 runs the toolchain instead, because pnpm, Nx, tsc and Vitest are happiest there. The two runtimes coexist on purpose, and every project is in the same Nx graph regardless of language: the Python plugin has a `project.json` like the TypeScript apps, so `make check` covers all of it.

## Repository layout

```sh
.
├── .github/
│   ├── CODEOWNERS                # every change asks for my review
│   └── workflows/
│       ├── ci.yml                # affected checks, Rust tests and companion builds
│       ├── publish.yml           # publishes the relay image to GHCR
│       ├── release.yml           # builds & signs Windows/Linux Tauri desktop releases
│       └── assignee.yml          # assigns a pull request to its author
│
├── apps/
│   ├── relay/
│   │   ├── src/main.ts           # server, /ws and /mcp routes, registration
│   │   ├── src/mcp.ts            # MCP surface, _bridge/_connection, sessions
│   │   ├── src/pass-through.ts   # call correlation, timeout, in-flight cap
│   │   ├── src/connections.ts    # connected companions, grouped by thread
│   │   ├── src/http.ts           # /healthz, /pair/*, the attempt limiter
│   │   ├── src/pairing-codes.ts  # in-memory codes, TTL, single use
│   │   ├── src/tokens.ts         # HMAC-SHA256, sign and verify
│   │   ├── test/                 # one file per module, kept out of src/
│   │   └── Dockerfile            # multi-stage build into a distroless image
│   ├── companion/
│   │   ├── src/main.ts           # pairing, reconnect, tool polling
│   │   ├── src/local-server.ts   # loopback page and POST /api/pair
│   │   ├── src/guards.ts         # Host, Origin and content-type checks
│   │   ├── src/relay-client.ts   # WebSocket and the hello frame
│   │   ├── src/mcp-pipe.ts       # allowlist recheck, id rewriting
│   │   ├── src/studio-mcp.ts     # spawn, initialize, supervision
│   │   └── src/config.ts         # atomic 0600 config.json
│   ├── desktop/
│   │   ├── src/                  # React 19 + Vite + Tailwind tray window UI
│   │   └── src-tauri/src/        # pure Rust core (tray, multi-thread WS, Studio MCP, loopback, updater)
│   └── plugin/                   # Hermes plugin in Python, run through uv
│
├── libs/
│   └── protocol/                 # frames, pairing codes, JSON-RPC, tool policy
│
├── tools/
│   ├── fake-studio-mcp/          # stdio Studio stand-in for tests and CI
│   └── vinegar-studio-mcp/       # starts Studio's MCP server inside Vinegar on Linux
│
├── assets/
│   ├── how-it-works.excalidraw   # editable source of the diagram above
│   └── how-it-works.svg          # the diagram above
│
├── Makefile                      # the local commands, the same ones CI runs
├── nx.json                       # project graph and cache configuration
├── SECURITY.md                   # how to report a vulnerability
└── THREAT-MODEL.md               # one row per threat and its defense
```

## Status

Slice 1, the skeleton, is complete and verified end to end against the fake Studio: issuing a code, claiming it on the companion page, signing and storing the token (`0600`), registering the WebSocket, and listing the connection and its tools through the relay's MCP endpoint. The relay image builds, serves `/healthz`, and is published to GHCR on every merge.

Slice 2, the pass-through, is complete and verified end to end against the fake Studio: the relay advertises each paired Studio's allowlisted tools, forwards a call to the Studio of the calling thread, and returns its result. A call the companion never answers, a companion that disconnects mid-call, an unstamped call and a call aimed at another thread's Studio are all covered by tests.

Self-healing is in as well: killing the Studio MCP child mid-run and calling again succeeds against a fresh process, with no restart of the companion and no re-pairing.

## Work on the project

### Requirements

- [Git](https://git-scm.com/install/) to clone the repository.
- [Node.js 24+](https://nodejs.org/en/download) for the TypeScript toolchain.
- [pnpm 12+](https://pnpm.io/installation) as the package manager.
- [Bun](https://bun.com/docs/installation) to build the companion binaries and the relay bundle.
- [uv](https://docs.astral.sh/uv/getting-started/installation/) to run the Hermes plugin's checks.
- [Rust](https://rustup.rs/) (plus Linux GTK/WebKit2GTK dev packages) to build and test the Tauri desktop companion.
- [Docker](https://docs.docker.com/get-docker/) to build the relay image locally, if you want to.
- [GNU Make](https://www.gnu.org/software/make/) to run the project commands.

### Setup

From the repository root:

```sh
pnpm install
make check
```

`make check` formats, lints, typechecks, tests and builds, which is exactly what CI does. The build needs Bun on `PATH`; if you installed it with the default installer, add `~/.bun/bin`.

To run the pieces by hand:

```sh
nx run relay:dev
nx run companion:dev
nx run fake-studio-mcp:start
```

The companion needs the relay address and the Studio MCP command it should start. The variables are documented in `apps/companion/.env.example`; the token is written by the pairing page, never by hand.

Running it without Roblox takes one variable: point `LEMON_PAIRING_STUDIO_MCP` at `tools/fake-studio-mcp`. It announces seven tools and one deliberately large reply, so the frame cap is exercised too, and the allowlist leaves six of the seven visible.

The loopback page checks its own guards, which makes a quick smoke possible:

```sh
curl -X POST http://127.0.0.1:2938/api/pair \
  -H 'Content-Type: application/json' \
  -d '{"code":"ABCD-EFGH","allow":true}'
# {"paired":true,"threadId":"discord-thread"}
```

## Commands

| Command                                   | Description                                                     |
| ----------------------------------------- | --------------------------------------------------------------- |
| `make check`                              | Format, lint, typecheck, test and build, the same as CI         |
| `make install`                            | Install dependencies from the frozen lockfile                   |
| `make test`                               | Run every project's tests                                       |
| `make build`                              | Build the relay bundle and both companion binaries              |
| `nx affected -t test`                     | Test only the projects your change touches                      |
| `nx run relay:dev`                        | Run the relay with Bun's watch mode on `:8080`                  |
| `nx run companion:dev`                    | Run the headless CLI companion and its page on `127.0.0.1:2938` |
| `nx run desktop:dev`                      | Run the Tauri desktop companion in development mode             |
| `nx run fake-studio-mcp:start`            | Start the fake Studio over stdio                                |
| `docker build -f apps/relay/Dockerfile .` | Build the relay image exactly as the workflow does              |

## Deployment

The relay belongs in the lab, not on a laptop:

```sh
docker run -p 8080:8080 \
  -e LEMON_PAIRING_SIGNING_KEY='<32+ random characters>' \
  -e LEMON_PAIRING_RELAY_TOKEN='<long random token>' \
  ghcr.io/petri-hub/lemon-pairing/relay:main
```

The MCP port is meant for Lemon's container and should stay off any public tunnel. Rotating `LEMON_PAIRING_SIGNING_KEY` is the only way to revoke a companion token, and it unpairs everyone at once, so it is a deliberate act rather than a routine one.

The desktop companion ships as Windows (NSIS) and Linux (AppImage / `.deb`) installers on GitHub Releases, with minisign-verified auto-updates via `latest.json`. Release assets keep the same file names from version to version (`assetNamePattern` in `release.yml`), so the links under [Download](#download) always serve the latest installer. Closing the window destroys the WebView and leaves only the native Rust bridge and tray icon running in the background.

## Security

To report a vulnerability, read [SECURITY.md](SECURITY.md). It explains the private channel and what to include.

Before changing the protocol, the policy lists, or anything that decides who may reach a Studio, read [THREAT-MODEL.md](THREAT-MODEL.md). The threat model is short and specific, and a test named after each threat is the definition of done for that row.

Three numbers are worth memorizing while reviewing: 4 MiB per frame, 8 KiB per relay HTTP body, 1 KiB per pairing request. Everything above those is refused before it is parsed.

## Roadmap

### Done

- ✅ Skeleton: Nx workspace, protocol library and module boundaries.
- ✅ Relay with the MCP surface, pairing codes, signed tokens and the WebSocket.
- ✅ Companion with the loopback page, the claim flow, `0600` token storage and the Studio MCP pipe.
- ✅ Hermes plugin with `/pair`, `$pair`, and the `_bridge` stamp.
- ✅ Fake Studio MCP, so the tests and CI run without Roblox.
- ✅ Format, lint, typecheck, tests and builds in GitHub Actions, affected by change.
- ✅ Relay image published to GHCR on every merge.
- ✅ Pairing verified end to end: code, claim, token, socket and `list_connections`.
- ✅ Tool pass-through, with the connection chosen per call.
- ✅ Thread ownership enforced on the relay, so a call only reaches the Studio its thread paired.
- ✅ The relay checking the plugin's `_bridge` stamp instead of trusting it.
- ✅ Self-healing: a dead Studio MCP is restarted on the next request, its tools are re-read, and the relay gives a reconnecting client a fresh MCP session.
- ✅ Relay deployed in the lab, Hermes plugin installed in Lemon, and Studio toolset enabled in Discord and Telegram.
- ✅ Tauri 2 desktop companion (`apps/desktop`) with tray resident mode, concurrent multi-thread management, autostart, and minisign-signed auto-updates.

### To do

- [ ] Add the `playtest` skill and update Lemon's `SOUL.md` for proactive Studio playtesting.
- [ ] Decide on token revocation, so one leaked token does not unpair everyone.

## License

This repository is licensed under the [MIT License](LICENSE).

## Related projects

| 🐦<br>[pepper](https://github.com/Petri-Hub/pepper)           | 🧰<br>[lab](https://github.com/Petri-Hub/lab)               | 🧪<br>[roblox-with-swe](https://github.com/Petri-Hub/roblox-with-swe)      | 📦<br>[roblox-assets-mcp](https://github.com/Petri-Hub/roblox-assets-mcp) |
| ------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Lemon's profile, personality and the Hermes setup around him. | The homelab that runs the relay, Lemon and everything else. | The game Lemon helps build, and the first place a paired Studio is useful. | Creator Store search and asset delivery for the same workflow.            |

## References

- [Roblox Studio](https://create.roblox.com/docs/studio): the editor this tool drives
- [Roblox Studio MCP](https://create.roblox.com/docs/studio/mcp): the local MCP server the companion speaks to
- [Model Context Protocol](https://modelcontextprotocol.io/docs/getting-started/intro): the protocol Lemon and the relay speak
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk): the server and client used by the relay
- [Hermes Agent plugins](https://hermes-agent.nousresearch.com/docs/plugins): how the `/pair` command and the call hook are installed
- [Hermes MCP](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp): how Lemon reaches the relay
- [Nx](https://nx.dev/): project graph, affected commands and caching
- [pnpm](https://pnpm.io/): dependencies and the lockfile policy
- [Bun's bundler and `--compile`](https://bun.com/docs/bundler): how the companion ships as one binary
- [Zod](https://zod.dev/): validation at every boundary
- [uv](https://docs.astral.sh/uv/): the Python toolchain for the plugin
- [GitHub Actions](https://docs.github.com/en/actions): CI and the relay image workflow
- [Wakapi](https://wakapi.dev): the self-hosted time tracker behind the badge above
