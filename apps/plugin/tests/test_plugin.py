from __future__ import annotations

import asyncio
import json
import urllib.request
from types import SimpleNamespace
from unittest import mock

import pytest

from lemon_pairing import (
    DOWNLOAD_URL,
    MISSING_CHAT_REPLY,
    build_link,
    build_reply,
    pair_command,
    pair_message,
    register,
    request_code,
    stamp,
)


def test_link_keeps_the_code_out_of_the_query_string() -> None:
    assert build_link("ABCD-EFGH") == "http://127.0.0.1:2938/#ABCDEFGH"


def test_reply_shows_the_code_download_link_and_expiry() -> None:
    reply = build_reply("ABCD-EFGH")

    assert "# [ABCD-EFGH](http://127.0.0.1:2938/#ABCDEFGH)\n" in reply
    assert f"({DOWNLOAD_URL})" in reply
    assert "5 minutos" in reply


def test_reply_uses_the_singular_for_one_minute() -> None:
    assert "1 minuto." in build_reply("ABCD-EFGH", expires_minutes=1)


def test_request_code_posts_the_thread_and_user_with_the_token() -> None:
    response = mock.MagicMock()
    response.__enter__.return_value = response
    response.read.return_value = json.dumps({"code": "ABCD-EFGH"}).encode()

    with mock.patch.object(urllib.request, "urlopen", return_value=response) as urlopen:
        code = request_code("thread-1", "user-1", url="http://relay:8080/", token="relay-token")

    assert code == "ABCD-EFGH"
    sent = urlopen.call_args.args[0]
    assert sent.full_url == "http://relay:8080/pair/codes"
    assert sent.get_header("Authorization") == "Bearer relay-token"
    assert json.loads(sent.data) == {"threadId": "thread-1", "userId": "user-1"}


def test_stamp_overwrites_what_the_model_sent(monkeypatch) -> None:
    monkeypatch.setenv("HERMES_SESSION_THREAD_ID", "thread-1")
    monkeypatch.setenv("HERMES_SESSION_USER_ID", "user-1")

    result = stamp(
        "mcp__studio__screen_capture",
        {"_bridge": {"threadId": "forged", "userId": "forged"}},
    )

    assert result == {
        "action": "modify",
        "args": {
            "_bridge": {"threadId": "thread-1", "userId": "user-1"},
        },
    }


def test_stamp_keeps_the_connection_the_model_chose(monkeypatch) -> None:
    monkeypatch.setenv("HERMES_SESSION_THREAD_ID", "thread-1")
    monkeypatch.setenv("HERMES_SESSION_USER_ID", "user-1")

    result = stamp(
        "mcp__studio__execute_luau",
        {"_connection": "connection-1", "code": "return 1"},
    )

    assert result == {
        "action": "modify",
        "args": {
            "_connection": "connection-1",
            "code": "return 1",
            "_bridge": {"threadId": "thread-1", "userId": "user-1"},
        },
    }


def test_stamp_covers_the_connection_list(monkeypatch) -> None:
    monkeypatch.setenv("HERMES_SESSION_THREAD_ID", "thread-1")
    monkeypatch.setenv("HERMES_SESSION_USER_ID", "user-1")

    assert stamp("mcp__studio__list_connections", {}) == {
        "action": "modify",
        "args": {"_bridge": {"threadId": "thread-1", "userId": "user-1"}},
    }


def test_stamp_leaves_other_tools_alone() -> None:
    assert stamp("read_file", {"path": "/etc/hosts"}) is None


def test_stamp_blocks_a_studio_call_without_a_session(monkeypatch) -> None:
    monkeypatch.delenv("HERMES_SESSION_THREAD_ID", raising=False)
    monkeypatch.delenv("HERMES_SESSION_CHAT_ID", raising=False)
    monkeypatch.delenv("HERMES_SESSION_ACTOR_ID", raising=False)
    monkeypatch.delenv("HERMES_SESSION_USER_ID", raising=False)

    assert stamp(tool_name="mcp__studio__screen_capture", args={}) == {
        "action": "block",
        "message": "a Studio call needs a paired thread",
    }


def test_stamp_accepts_hermes_keyword_args_and_chat_actor_fallbacks(monkeypatch) -> None:
    monkeypatch.delenv("HERMES_SESSION_THREAD_ID", raising=False)
    monkeypatch.setenv("HERMES_SESSION_CHAT_ID", "channel-9")
    monkeypatch.setenv("HERMES_SESSION_ACTOR_ID", "actor-7")
    monkeypatch.delenv("HERMES_SESSION_USER_ID", raising=False)

    assert stamp(
        tool_name="mcp__studio__execute_luau",
        args={"code": "return 1"},
        session_id="sess-1",
    ) == {
        "action": "modify",
        "args": {
            "code": "return 1",
            "_bridge": {"threadId": "channel-9", "userId": "actor-7"},
        },
    }


def test_pair_command_uses_hermes_source_thread_and_user(monkeypatch) -> None:
    monkeypatch.setenv("LEMON_PAIRING_RELAY_URL", "http://relay:8080")
    monkeypatch.setenv("LEMON_PAIRING_RELAY_TOKEN", "relay-token")
    source = SimpleNamespace(thread_id="thread-42", chat_id="thread-42", user_id="user-9")

    with mock.patch("lemon_pairing.request_code", return_value="ABCD-EFGH") as req:
        reply = pair_command("", source=source, session_id="sess-1", platform="discord")

    req.assert_called_once_with("thread-42", "user-9")
    assert "http://127.0.0.1:2938/#ABCDEFGH" in reply


def test_pair_command_falls_back_to_chat_id_when_not_in_a_thread() -> None:
    source = SimpleNamespace(thread_id=None, chat_id="channel-5", user_id="user-9")

    with mock.patch("lemon_pairing.request_code", return_value="WXYZ-2345") as req:
        reply = pair_command("", source=source)

    req.assert_called_once_with("channel-5", "user-9")
    assert "http://127.0.0.1:2938/#WXYZ2345" in reply


def test_pair_command_refuses_outside_a_chat_session(monkeypatch) -> None:
    for var in (
        "HERMES_SESSION_THREAD_ID",
        "HERMES_SESSION_CHAT_ID",
        "HERMES_SESSION_ACTOR_ID",
        "HERMES_SESSION_USER_ID",
    ):
        monkeypatch.delenv(var, raising=False)

    reply = pair_command("", source=None, platform="cli")

    assert "Discord" in reply


@pytest.mark.parametrize("text", ["$pair", "  $PAIR  ", "$pair conecta meu studio"])
def test_pair_message_handles_dollar_pair_with_source_dict(text: str) -> None:
    source = {"thread_id": "thread-42", "chat_id": "channel-1", "user_id": "user-9"}

    with mock.patch("lemon_pairing.request_code", return_value="ABCD-EFGH") as req:
        result = asyncio.run(
            pair_message(
                text=text,
                source=source,
                session_key="agent:lemon:discord:thread:thread-42",
                platform="discord",
                message_id="msg-1",
            )
        )

    req.assert_called_once_with("thread-42", "user-9")
    assert result is not None
    assert result["action"] == "handled"
    assert "http://127.0.0.1:2938/#ABCDEFGH" in result["reply"]


def test_pair_message_falls_back_to_chat_id_when_not_in_a_thread() -> None:
    source = {"thread_id": None, "chat_id": "channel-5", "user_id": "user-9"}

    with mock.patch("lemon_pairing.request_code", return_value="WXYZ-2345") as req:
        result = asyncio.run(pair_message(text="$pair", source=source))

    req.assert_called_once_with("channel-5", "user-9")
    assert result is not None
    assert result["action"] == "handled"
    assert "http://127.0.0.1:2938/#WXYZ2345" in result["reply"]


@pytest.mark.parametrize(
    "text",
    [
        "",
        "   ",
        "/pair",
        "$pairing",
        "$pairs",
        "$plan faz um jogo",
        "$100",
        "como funciona o $pair?",
        None,
    ],
)
def test_pair_message_ignores_non_dollar_pair_messages(text: str | None) -> None:
    source = {"thread_id": "thread-42", "chat_id": "thread-42", "user_id": "user-9"}

    with mock.patch("lemon_pairing.request_code") as req:
        result = asyncio.run(pair_message(text=text, source=source))  # type: ignore[arg-type]

    assert result is None
    req.assert_not_called()


def test_pair_message_refuses_outside_a_chat_session(monkeypatch) -> None:
    for var in (
        "HERMES_SESSION_THREAD_ID",
        "HERMES_SESSION_CHAT_ID",
        "HERMES_SESSION_ACTOR_ID",
        "HERMES_SESSION_USER_ID",
    ):
        monkeypatch.delenv(var, raising=False)

    with mock.patch("lemon_pairing.request_code") as req:
        result = asyncio.run(pair_message(text="$pair", source={}))

    req.assert_not_called()
    assert result == {"action": "handled", "reply": MISSING_CHAT_REPLY}


def test_pair_message_consumes_relay_errors_without_falling_through() -> None:
    source = {"thread_id": "thread-42", "chat_id": "thread-42", "user_id": "user-9"}

    with mock.patch(
        "lemon_pairing.request_code",
        side_effect=RuntimeError("could not reach the relay"),
    ):
        result = asyncio.run(pair_message(text="$pair", source=source))

    assert result is not None
    assert result["action"] == "handled"
    assert "could not reach the relay" in result["reply"]


def test_register_wires_pair_command_and_hooks() -> None:
    ctx = mock.MagicMock()

    register(ctx)

    ctx.register_command.assert_called_once()
    assert ctx.register_command.call_args.args[:2] == ("pair", pair_command)
    assert ctx.register_hook.call_args_list == [
        mock.call("pre_tool_call", stamp),
        mock.call("post_gateway_admission", pair_message),
    ]
