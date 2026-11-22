"""Gateway tests + end-to-end:  SkillRoute (nexus.py) -> gateway -> fake Nexus.  No network, no real key."""
import hashlib
import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "gateway"))
import gateway as gw  # noqa: E402

from app import nexus  # noqa: E402
from app.secrets_guard import startup_problems  # noqa: E402

KEY = "nx-upstream-key-for-tests-0123456789"  # gitleaks:allow (fake test value)
TOKEN = "gw_token-for-tests-abcdefghijklmnopqrstuvwxyz0123"  # gitleaks:allow (fake test value)
GW_URL = "http://127.0.0.1:8800"
UPSTREAM = "https://nexus.example.test/api"


class FakeNexus:
    """Records what reached 'Nexus' and answers like an OpenAI-compatible API."""

    def __init__(self):
        self.calls, self.reply, self.status = [], None, 200

    def __call__(self, url, headers=None, json=None, files=None, data=None, **kw):
        assert kw.get("follow_redirects") is False
        self.calls.append({"url": url, "headers": headers, "json": json, "files": files, "data": data})
        req = httpx.Request("POST", url)
        if self.status != 200:
            return httpx.Response(self.status, text=self.reply or "error", request=req)
        if url.endswith("/audio/speech"):
            return httpx.Response(200, content=b"ID3fake-mp3", headers={"content-type": "audio/mpeg"}, request=req)
        if url.endswith("/audio/transcriptions"):
            return httpx.Response(200, json={"text": "three quarters"}, request=req)
        body = self.reply or {"choices": [{"message": {"content": "{\"ok\": true}"}}],
                              "usage": {"prompt_tokens": 100, "completion_tokens": 20}}
        return httpx.Response(200, json=body, request=req)


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("NEXUS_BASE_URL", UPSTREAM)
    monkeypatch.setenv("NEXUS_API_KEY", KEY)
    monkeypatch.setenv("GATEWAY_TOKEN_SHA256", hashlib.sha256(TOKEN.encode()).hexdigest())
    monkeypatch.setenv("GATEWAY_DATA_DIR", str(tmp_path))
    for k in ("GATEWAY_DISABLED", "GATEWAY_ALLOWED_IPS", "GATEWAY_DEV_MODE", "GATEWAY_ALLOWED_MODELS",
              "GATEWAY_RATE_PER_MIN", "GATEWAY_DAILY_REQUESTS", "GATEWAY_DAILY_TOKENS", "GATEWAY_MAX_TOKENS"):
        monkeypatch.delenv(k, raising=False)
    gw._rate.clear()
    gw._fails.clear()
    fake = FakeNexus()
    monkeypatch.setattr(gw.httpx, "post", fake)
    return fake


@pytest.fixture
def client(env):
    with TestClient(gw.app) as c:
        yield c


AUTH = {"Authorization": f"Bearer {TOKEN}"}
CHAT = {"model": "gemma-4-e2b", "messages": [{"role": "user", "content": "hi"}], "max_tokens": 50}


# ------------------------------------------------------------------ auth
def test_health_is_open_but_reveals_nothing(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json() == {"ok": True}


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer wrong-token"}, {"Authorization": TOKEN},
                                     {"Authorization": "Bearer " + hashlib.sha256(TOKEN.encode()).hexdigest()},
                                     {"Authorization": f"Basic {TOKEN}"}])
def test_bad_or_missing_token_is_401_and_upstream_not_called(client, env, headers):
    r = client.post("/v1/chat/completions", json=CHAT, headers=headers)
    assert r.status_code == 401 and env.calls == []


def test_brute_force_lockout(client, env):
    for _ in range(10):
        client.post("/v1/chat/completions", json=CHAT, headers={"Authorization": "Bearer nope"})
    r = client.post("/v1/chat/completions", json=CHAT, headers=AUTH)   # even the right token is locked out
    assert r.status_code == 429 and env.calls == []


def test_ip_allow_list(client, env, monkeypatch):
    monkeypatch.setenv("GATEWAY_ALLOWED_IPS", "203.0.113.9")
    assert client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code == 403
    monkeypatch.setenv("GATEWAY_ALLOWED_IPS", "testclient")
    assert client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code == 200


def test_unknown_paths_are_not_proxied(client, env):
    for path in ("/v1/models", "/v1/files", "/v1/embeddings", "/v1/chat/completions/../../admin", "/docs", "/openapi.json"):
        r = client.post(path, json={}, headers=AUTH)
        assert r.status_code in (404, 405)
    assert env.calls == []


# ------------------------------------------------------------------ what is forwarded
def test_chat_forwards_only_clean_fields_with_key_and_caps_tokens(client, env):
    body = dict(CHAT, max_tokens=999999, temperature=9, stream=False, tools=[{"x": 1}],
                api_key="steal", user="x", n=50, logit_bias={"1": 100})
    r = client.post("/v1/chat/completions", json=body, headers=AUTH)
    assert r.status_code == 200
    sent = env.calls[0]
    assert sent["url"] == UPSTREAM + "/chat/completions"
    assert sent["headers"] == {"Authorization": f"Bearer {KEY}"}
    assert set(sent["json"]) == {"model", "messages", "max_tokens", "temperature"}
    assert sent["json"]["max_tokens"] == 4000 and sent["json"]["temperature"] == 1.5
    assert TOKEN not in json.dumps(sent)          # the app's token never goes to Nexus


@pytest.mark.parametrize("body,code", [
    (dict(CHAT, model="gpt-4o"), 403),
    (dict(CHAT, model=["gemma-4-e2b"]), 403),
    (dict(CHAT, stream=True), 400),
    (dict(CHAT, messages=[]), 400),
    (dict(CHAT, messages=[{"role": "user", "content": "x"}] * 9), 400),
    (dict(CHAT, max_tokens=-5), 400),
    (dict(CHAT, max_tokens="100"), 400),
])
def test_chat_rejections(client, env, body, code):
    assert client.post("/v1/chat/completions", json=body, headers=AUTH).status_code == code
    assert env.calls == []


def test_non_json_and_deep_json(client, env):
    assert client.post("/v1/chat/completions", content=b"not json", headers=AUTH).status_code == 400
    deep = b"[" * 100000 + b"]" * 100000
    assert client.post("/v1/chat/completions", content=deep, headers=AUTH).status_code == 400


def test_speech_and_transcription(client, env):
    r = client.post("/v1/audio/speech", headers=AUTH,
                    json={"model": "polly-standard", "input": "Hello", "voice": "Joanna", "speed": 7, "x": 1})
    assert r.status_code == 200 and r.content == b"ID3fake-mp3"
    assert env.calls[-1]["json"] == {"model": "polly-standard", "input": "Hello", "voice": "Joanna", "speed": 1.5}
    assert client.post("/v1/audio/speech", headers=AUTH,
                       json={"model": "polly-standard", "input": "x" * 1201}).status_code == 400
    r = client.post("/v1/audio/transcriptions", headers=AUTH, data={"model": "whisper-1", "language": "en"},
                    files={"file": ("../../etc/passwd.webm", b"RIFFaudio", "audio/webm")})
    assert r.status_code == 200 and r.json()["text"] == "three quarters"
    assert "/" not in env.calls[-1]["files"]["file"][0]
    assert client.post("/v1/audio/transcriptions", headers=AUTH, data={"model": "gpt-4o"},
                       files={"file": ("a.webm", b"x", "audio/webm")}).status_code == 403


# ------------------------------------------------------------------ limits and kill switch
def test_body_size_cap(client, env, monkeypatch):
    monkeypatch.setenv("GATEWAY_MAX_BODY", "1000")
    r = client.post("/v1/chat/completions", headers=AUTH,
                    json=dict(CHAT, messages=[{"role": "user", "content": "x" * 5000}]))
    assert r.status_code == 413 and env.calls == []


def test_rate_limit(client, env, monkeypatch):
    monkeypatch.setenv("GATEWAY_RATE_PER_MIN", "3")
    codes = [client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code for _ in range(5)]
    assert codes == [200, 200, 200, 429, 429] and len(env.calls) == 3


def test_daily_request_and_token_caps(client, env, monkeypatch):
    monkeypatch.setenv("GATEWAY_DAILY_TOKENS", "250")       # each fake call uses 120 tokens
    codes = [client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    monkeypatch.setenv("GATEWAY_DAILY_TOKENS", "999999")
    monkeypatch.setenv("GATEWAY_DAILY_REQUESTS", "3")
    assert client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code == 429
    assert gw.usage_today()["requests"] == 3 and gw.usage_today()["tokens"] == 360


def test_kill_switch_env_and_file(client, env, monkeypatch, tmp_path):
    monkeypatch.setenv("GATEWAY_DISABLED", "1")
    assert client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code == 503
    monkeypatch.delenv("GATEWAY_DISABLED")
    (tmp_path / "KILL").write_text("")
    assert client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code == 503
    (tmp_path / "KILL").unlink()
    assert client.post("/v1/chat/completions", json=CHAT, headers=AUTH).status_code == 200
    assert len(env.calls) == 1


# ------------------------------------------------------------------ the key never leaks
def test_upstream_error_echoing_key_is_redacted(client, env):
    env.status, env.reply = 401, f"invalid key {KEY} / Authorization: Bearer {KEY}"
    r = client.post("/v1/chat/completions", json=CHAT, headers=AUTH)
    assert r.status_code == 502 and KEY not in r.text


def test_upstream_success_containing_key_is_blocked(client, env):
    env.reply = {"choices": [{"message": {"content": f"the key is {KEY}"}}]}
    r = client.post("/v1/chat/completions", json=CHAT, headers=AUTH)
    assert r.status_code == 502 and KEY not in r.text


def test_upstream_redirect_refused(client, env, monkeypatch):
    def redirect(url, **kw):
        return httpx.Response(307, headers={"location": "https://evil.example/steal"}, request=httpx.Request("POST", url))
    monkeypatch.setattr(gw.httpx, "post", redirect)
    r = client.post("/v1/chat/completions", json=CHAT, headers=AUTH)
    assert r.status_code == 502 and "redirect" in r.json()["detail"]


def test_logs_have_no_secrets_or_bodies(client, env, tmp_path):
    client.post("/v1/chat/completions", headers=AUTH,
                json=dict(CHAT, messages=[{"role": "user", "content": "PRIVATE-LEARNER-TEXT"}]))
    client.post("/v1/chat/completions", json=CHAT, headers={"Authorization": "Bearer guess"})
    text = "".join(f.read_text() for f in tmp_path.glob("*.json*"))
    assert text and KEY not in text and TOKEN not in text and "PRIVATE-LEARNER-TEXT" not in text


# ------------------------------------------------------------------ startup refusal
@pytest.mark.parametrize("name,value", [("NEXUS_BASE_URL", "http://nexus.example.test"),
                                        ("NEXUS_BASE_URL", "https://user:pw@nexus.example.test"),
                                        ("NEXUS_API_KEY", ""), ("NEXUS_API_KEY", "your-key-here"),
                                        ("GATEWAY_TOKEN_SHA256", ""), ("GATEWAY_TOKEN_SHA256", TOKEN)])
def test_gateway_refuses_insecure_start(env, monkeypatch, name, value):
    monkeypatch.setenv(name, value)
    with pytest.raises(RuntimeError, match="refusing"):
        with TestClient(gw.app):
            pass


# ------------------------------------------------------------------ app side: gateway mode
@pytest.fixture
def app_gateway_mode(monkeypatch):
    monkeypatch.setenv("GATEWAY_URL", GW_URL)
    monkeypatch.setenv("GATEWAY_TOKEN", TOKEN)
    monkeypatch.setenv("INSTRUCTOR_PIN", "Pin-For-Test-1234")
    monkeypatch.delenv("SKILLROUTE_DEV_MODE", raising=False)


def test_app_refuses_nexus_key_on_app_server_in_gateway_mode(env, app_gateway_mode):
    # env fixture put NEXUS_API_KEY in this process -> exactly the mistake we must catch
    assert any("must NOT be on the app server" in p for p in startup_problems())


@pytest.mark.parametrize("url,token,msg", [
    ("http://gateway.example.test", TOKEN, "https"),
    (GW_URL, "", "GATEWAY_TOKEN is missing"),
    (GW_URL, "short", "shorter than 32"),
    ("", TOKEN, "GATEWAY_URL is not"),
])
def test_app_gateway_config_checks(monkeypatch, url, token, msg):
    monkeypatch.delenv("NEXUS_API_KEY", raising=False)
    monkeypatch.setenv("INSTRUCTOR_PIN", "Pin-For-Test-1234")
    monkeypatch.setenv("GATEWAY_URL", url)
    monkeypatch.setenv("GATEWAY_TOKEN", token)
    assert any(msg in p for p in startup_problems())


def test_app_gateway_mode_clean_config_has_no_problems(monkeypatch, app_gateway_mode):
    monkeypatch.delenv("NEXUS_API_KEY", raising=False)
    monkeypatch.delenv("NEXUS_BASE_URL", raising=False)
    assert not [p for p in startup_problems() if "GATEWAY" in p or "NEXUS" in p]
    assert nexus.gateway_mode() and nexus.configured()


def test_end_to_end_app_to_gateway_to_nexus(env, client, monkeypatch, tmp_path):
    """nexus.chat/transcribe/speak on the app side -> real gateway code -> fake Nexus."""
    app_saw = []

    def route(url, headers=None, **kw):
        if url.startswith(GW_URL):                       # app -> gateway
            app_saw.append({"url": url, "headers": headers, **{k: v for k, v in kw.items() if k in ("json", "data")}})
            kw.pop("timeout", None)
            kw.pop("follow_redirects", None)
            r = client.post(url[len(GW_URL):], headers=headers, **kw)
            return httpx.Response(r.status_code, content=r.content, headers=r.headers, request=httpx.Request("POST", url))
        return env(url, headers=headers, **kw)            # gateway -> Nexus

    monkeypatch.setattr(httpx, "post", route)           # nexus.py and gateway.py share httpx
    monkeypatch.setattr(nexus, "RUNTIME", tmp_path / "rt")
    monkeypatch.setenv("GATEWAY_URL", GW_URL)
    monkeypatch.setenv("GATEWAY_TOKEN", TOKEN)

    text, usage = nexus.chat("diagnosis", "gemma-4-e2b", "sys", "user", 300)
    assert text == '{"ok": true}' and usage["input_tokens"] == 100
    assert nexus.transcribe(b"RIFFaudio", "a.webm", "audio/webm") == "three quarters"
    assert nexus.speak("Well done") == b"ID3fake-mp3"

    # app side: talked only to the gateway, with the token, never the key
    assert [c["url"] for c in app_saw] == [GW_URL + "/v1/chat/completions", GW_URL + "/v1/audio/transcriptions",
                                          GW_URL + "/v1/audio/speech"]
    assert all(c["headers"] == {"Authorization": f"Bearer {TOKEN}"} for c in app_saw)
    assert KEY not in json.dumps(app_saw, default=str)
    # Nexus side: got the key, never the token
    assert [c["url"] for c in env.calls] == [UPSTREAM + "/chat/completions", UPSTREAM + "/audio/transcriptions",
                                            UPSTREAM + "/audio/speech"]
    assert all(c["headers"] == {"Authorization": f"Bearer {KEY}"} for c in env.calls)
    assert TOKEN not in json.dumps(env.calls, default=str)

    # wrong token on the app side -> NexusError, and the error text holds no secret
    monkeypatch.setenv("GATEWAY_TOKEN", "gw_wrong-token-wrong-token-wrong-token-xx")
    with pytest.raises(nexus.NexusError) as e:
        nexus.chat("diagnosis", "gemma-4-e2b", "sys", "user", 300)
    assert "401" in str(e.value) and KEY not in str(e.value)
