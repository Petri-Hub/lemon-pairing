from __future__ import annotations

import json
import urllib.request
from unittest import mock

from lemon_pairing import build_link, build_reply, request_code, stamp


def test_link_keeps_the_code_out_of_the_query_string() -> None:
    assert build_link("ABCD-EFGH") == "http://127.0.0.1:2938/#ABCDEFGH"


def test_reply_mentions_the_link_and_expiry() -> None:
    reply = build_reply("ABCD-EFGH")

    assert "127.0.0.1:2938" in reply
    assert "5 minutes" in reply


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


def test_stamp_denies_a_studio_call_without_a_session(monkeypatch) -> None:
    monkeypatch.delenv("HERMES_SESSION_THREAD_ID", raising=False)
    monkeypatch.delenv("HERMES_SESSION_USER_ID", raising=False)

    assert stamp("mcp__studio__screen_capture", {}) == {
        "action": "deny",
        "reason": "a Studio call needs a paired thread",
    }
