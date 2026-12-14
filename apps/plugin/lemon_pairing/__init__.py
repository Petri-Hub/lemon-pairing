"""Hermes plugin for Lemon's remote Roblox Studio pairing.

The plugin holds no connection logic. It asks the relay for a one-time code,
replies with the code, the download link and the local pairing page, and
stamps every Studio MCP call with the thread and user that asked for it, so the
relay can refuse a call that has no stamp (threat T7).
"""

from __future__ import annotations

import asyncio
import json
import os
import urllib.error
import urllib.request
from typing import Any

# Must match the companion's LEMON_PAIRING_PAGE_PORT default: this link points
# at the page the companion serves on the person's own computer.
PAGE_PORT = 2938
STUDIO_TOOL_PREFIX = "mcp__studio__"
DOWNLOAD_URL = "https://github.com/Petri-Hub/lemon-pairing/releases/latest"
MISSING_CHAT_REPLY = (
    "Use /pair ou $pair em um chat do Discord ou do Telegram para eu saber onde conectar o Studio."
)


def build_link(code: str) -> str:
    """The code travels in the fragment, so it never reaches the page's server."""
    return f"http://127.0.0.1:{PAGE_PORT}/#{code.replace('-', '')}"


def build_reply(code: str, expires_minutes: int = 5) -> str:
    """The group speaks Portuguese, so the reply does too.

    The code is a heading and a link to the companion's page, so it stands out
    in the chat and one click on the computer running the app fills it in.
    """
    minutes = "1 minuto" if expires_minutes == 1 else f"{expires_minutes} minutos"
    return (
        f"# [{code}]({build_link(code)})\n"
        "Este é o código para conectar este chat ao Roblox Studio. "
        "Use o computador onde o Studio está aberto.\n\n"
        f"1. Instale o [Lemon Pairing]({DOWNLOAD_URL}), se ainda não tiver.\n"
        "2. Com o app aberto, **clique no código acima**: ele já preenche tudo.\n"
        "3. Se preferir, clique em Conectar um chat no app e cole o código.\n\n"
        f"-# O código funciona uma vez e expira em {minutes}."
    )


def request_code(
    thread_id: str,
    user_id: str,
    *,
    url: str | None = None,
    token: str | None = None,
    timeout: float = 10.0,
) -> str:
    """Ask the relay for a one-time code bound to the thread and user."""
    relay_url, relay_token = _relay_settings(url, token)
    body = _post_pairing_request(
        relay_url, relay_token, thread_id=thread_id, user_id=user_id, timeout=timeout
    )
    return _pairing_code(body)


def _profile_secret(name: str) -> str:
    """Read a profile-scoped .env variable in Hermes' multiplexed gateway."""
    try:
        from agent.secret_scope import get_secret
    except ImportError:
        return os.environ.get(name, "").strip()
    return (get_secret(name) or "").strip()


def _relay_settings(url: str | None, token: str | None) -> tuple[str, str]:
    relay_url = (url or _profile_secret("LEMON_PAIRING_RELAY_URL")).rstrip("/")
    if not relay_url:
        raise RuntimeError("LEMON_PAIRING_RELAY_URL is not set")

    relay_token = token or _profile_secret("LEMON_PAIRING_RELAY_TOKEN")
    if not relay_token:
        raise RuntimeError("LEMON_PAIRING_RELAY_TOKEN is not set")

    return relay_url, relay_token


def _post_pairing_request(
    relay_url: str,
    relay_token: str,
    *,
    thread_id: str,
    user_id: str,
    timeout: float,
) -> Any:
    payload = json.dumps({"threadId": thread_id, "userId": user_id}).encode("utf-8")
    request = urllib.request.Request(
        f"{relay_url}/pair/codes",
        data=payload,
        method="POST",
        headers={
            "content-type": "application/json",
            "authorization": f"Bearer {relay_token}",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"the relay refused the pairing request ({error.code})") from error
    except urllib.error.URLError as error:
        raise RuntimeError("could not reach the relay") from error


def _pairing_code(body: Any) -> str:
    code = body.get("code")
    if not isinstance(code, str) or not code:
        raise RuntimeError("the relay returned no pairing code")
    return code


def _session_env(name: str) -> str:
    """Read Hermes' task-local session ContextVar, falling back to os.environ."""
    try:
        from gateway.session_context import get_session_env
    except ImportError:
        return os.environ.get(name, "")
    return get_session_env(name, "")


def bridge_context() -> dict[str, str] | None:
    thread_id = _session_env("HERMES_SESSION_THREAD_ID") or _session_env("HERMES_SESSION_CHAT_ID")
    user_id = _session_env("HERMES_SESSION_ACTOR_ID") or _session_env("HERMES_SESSION_USER_ID")
    if not thread_id or not user_id:
        return None
    return {"threadId": thread_id, "userId": user_id}


def stamp(
    tool_name: str,
    args: dict[str, Any] | None = None,
    **_kwargs: Any,
) -> dict[str, Any] | None:
    """Overwrite whatever the model sent: the context comes from the session."""
    if not tool_name.startswith(STUDIO_TOOL_PREFIX):
        return None

    context = bridge_context()
    if context is None:
        return {"action": "block", "message": "a Studio call needs a paired thread"}

    return {"action": "modify", "args": {**(args or {}), "_bridge": context}}


def _source_field(source: Any, name: str) -> Any:
    if isinstance(source, dict):
        return source.get(name)
    return getattr(source, name, None)


def _pair_target(source: Any) -> tuple[str, str] | None:
    thread_id = (
        _source_field(source, "thread_id")
        or _source_field(source, "chat_id")
        or _session_env("HERMES_SESSION_THREAD_ID")
        or _session_env("HERMES_SESSION_CHAT_ID")
    )
    user_id = (
        _source_field(source, "user_id")
        or _session_env("HERMES_SESSION_ACTOR_ID")
        or _session_env("HERMES_SESSION_USER_ID")
    )
    if not thread_id or not user_id:
        return None
    return str(thread_id), str(user_id)


def _is_dollar_pair(text: Any) -> bool:
    if not isinstance(text, str):
        return False
    parts = text.strip().split(None, 1)
    return bool(parts) and parts[0].lower() == "$pair"


def pair_command(_raw_args: str = "", *, source: Any = None, **_context: Any) -> str:
    target = _pair_target(source)
    if target is None:
        return MISSING_CHAT_REPLY

    return build_reply(request_code(*target))


async def pair_message(
    text: str = "",
    *,
    source: Any = None,
    **_context: Any,
) -> dict[str, str] | None:
    """Consume ``$pair`` messages after Hermes auth, without invoking the LLM."""
    if not _is_dollar_pair(text):
        return None

    target = _pair_target(source)
    if target is None:
        return {"action": "handled", "reply": MISSING_CHAT_REPLY}

    try:
        code = await asyncio.to_thread(request_code, *target)
    except RuntimeError as error:
        return {
            "action": "handled",
            "reply": f"Não consegui gerar o código de pareamento agora ({error}).",
        }
    return {"action": "handled", "reply": build_reply(code)}


def register(ctx: Any) -> None:
    ctx.register_command("pair", pair_command, description="Pair this thread with a Roblox Studio")
    ctx.register_hook("pre_tool_call", stamp)
    ctx.register_hook("post_gateway_admission", pair_message)
