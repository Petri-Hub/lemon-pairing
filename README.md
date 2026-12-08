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

## How it works

<p align="center">
  <img src="assets/how-it-works.svg" alt="A Discord thread sends /pair to Lemon, whose Hermes plugin asks the relay for a one-time code. The person approves the code on the companion page at 127.0.0.1:2938, the companion connects to the relay with a signed token, and speaks to Roblox Studio over the Studio MCP on stdio." />
</p>

1. Someone in the thread sends `/pair`. The plugin asks the relay for a one-time code bound to that thread and user, and replies with `http://127.0.0.1:2938/#CODE`.
2. The page is served by the companion on loopback. The person pastes the code and presses Allow.
3. The companion claims the code over HTTPS, receives a token signed by the relay, stores it with owner-only permissions, and connects over WebSocket.
4. Lemon sees the Studio through the relay's MCP endpoint, scoped to the thread that paired it.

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

## What's inside

| Piece                   | What it does                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `apps/relay`            | MCP for Lemon, the WebSocket for companions, one-time pairing codes and signed tokens |
| `apps/companion`        | Loopback pairing page, token storage, and the pipe to the Studio MCP                  |
| `apps/plugin`           | Hermes `/pair` command and the `_bridge` stamp on every tool call                     |
| `libs/protocol`         | Frames, pairing codes, JSON-RPC, and the tool allow/deny policy                       |
| `tools/fake-studio-mcp` | A stdio stand-in used by the tests and CI, so nothing needs Roblox to run             |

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

## Repository layout

```sh
.
├── .github/
│   ├── CODEOWNERS                # every change asks for my review
│   └── workflows/
│       ├── ci.yml                # affected checks and the companion builds
│       ├── publish.yml           # publishes the relay image to GHCR
│       └── assignee.yml          # assigns a pull request to its author
│
├── apps/
│   ├── relay/                    # Bun server: MCP, WebSocket, pairing codes, tokens
│   │   └── Dockerfile            # multi-stage build into a distroless image
│   ├── companion/                # loopback page, Studio MCP pipe, token storage
│   └── plugin/                   # Hermes plugin in Python, run through uv
│
├── libs/
│   └── protocol/                 # frames, pairing codes, JSON-RPC, tool policy
│
├── tools/
│   └── fake-studio-mcp/          # stdio Studio stand-in for tests and CI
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

## Work on the project

### Requirements

- [Git](https://git-scm.com/install/) to clone the repository.
- [Node.js 24+](https://nodejs.org/en/download) for the TypeScript toolchain.
- [pnpm 12+](https://pnpm.io/installation) as the package manager.
- [Bun](https://bun.com/docs/installation) to build the companion binaries and the relay bundle.
- [uv](https://docs.astral.sh/uv/getting-started/installation/) to run the Hermes plugin's checks.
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

## Commands

| Command                                   | Description                                             |
| ----------------------------------------- | ------------------------------------------------------- |
| `make check`                              | Format, lint, typecheck, test and build, the same as CI |
| `make install`                            | Install dependencies from the frozen lockfile           |
| `make test`                               | Run every project's tests                               |
| `make build`                              | Build the relay bundle and both companion binaries      |
| `nx affected -t test`                     | Test only the projects your change touches              |
| `nx run relay:dev`                        | Run the relay with Bun's watch mode on `:8080`          |
| `nx run companion:dev`                    | Run the companion and its page on `127.0.0.1:2938`      |
| `nx run fake-studio-mcp:start`            | Start the fake Studio over stdio                        |
| `docker build -f apps/relay/Dockerfile .` | Build the relay image exactly as the workflow does      |

## Deployment

The relay belongs in the lab, not on a laptop:

```sh
docker run -p 8080:8080 \
  -e LEMON_PAIRING_SIGNING_KEY='<32+ random characters>' \
  -e LEMON_PAIRING_RELAY_TOKEN='<long random token>' \
  -e LEMON_PAIRING_USERS='discord-id-1,discord-id-2' \
  ghcr.io/petri-hub/lemon-pairing/relay:main
```

The MCP port is meant for Lemon's container and should stay off any public tunnel. The companion is a single binary on the person's PC; installing the plugin into Lemon and adding the service to the lab are still on the roadmap.

## Security

To report a vulnerability, read [SECURITY.md](SECURITY.md). It explains the private channel and what to include.

Before changing the protocol, the policy lists, or anything that decides who may reach a Studio, read [THREAT-MODEL.md](THREAT-MODEL.md). The threat model is short and specific, and a test named after each threat is the definition of done for that row.

## Roadmap

### Done

- ✅ Skeleton: Nx workspace, protocol library and module boundaries.
- ✅ Relay with the MCP surface, pairing codes, signed tokens and the WebSocket.
- ✅ Companion with the loopback page, the claim flow, `0600` token storage and the Studio MCP pipe.
- ✅ Hermes plugin with `/pair` and the `_bridge` stamp.
- ✅ Fake Studio MCP, so the tests and CI run without Roblox.
- ✅ Format, lint, typecheck, tests and builds in GitHub Actions, affected by change.
- ✅ Relay image published to GHCR on every merge.
- ✅ Pairing verified end to end: code, claim, token, socket and `list_connections`.
- ✅ Tool pass-through, with the connection chosen per call.
- ✅ Thread ownership enforced on the relay, so a call only reaches the Studio its thread paired.
- ✅ The relay checking the plugin's `_bridge` stamp instead of trusting it.
- ✅ Self-healing: a dead Studio MCP is restarted on the next request, its tools are re-read, and the relay gives a reconnecting client a fresh MCP session.

### To do

- [ ] Install the plugin into Lemon, add the relay to the lab, and configure his Discord tool set.
- [ ] Windows and Linux installers, autostart, and the `playtest` skill.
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
