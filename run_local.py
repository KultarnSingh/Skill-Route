"""Run SkillRoute on this computer and open it in the web browser.

    python run_local.py            # the real app (uses your encrypted secrets: Nexus key and teacher PIN)
    python run_local.py --demo     # no key needed: a stand-in AI, teacher PIN demo123 (for trying the screens)

It creates .venv if needed, installs requirements.txt into it (again only when that file changes),
starts the server on this computer only (127.0.0.1) and opens the page. Press Ctrl+C to stop.
Uses only Python's standard library, so it runs before anything is installed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
import venv
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PY = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REQS = ROOT / "requirements.txt"
MARKER = VENV / ".requirements.sha256"


def step(msg: str) -> None:
    print(f"\n==> {msg}", flush=True)


def install() -> None:
    if not PY.exists():
        step("Creating the virtual environment (.venv)")
        venv.create(VENV, with_pip=True)
    digest = hashlib.sha256(REQS.read_bytes()).hexdigest()
    if MARKER.exists() and MARKER.read_text().strip() == digest:
        step("Requirements already installed")
        return
    step("Installing requirements (first run takes a minute)")
    subprocess.run([str(PY), "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", str(REQS)], check=True)
    MARKER.write_text(digest)


def free_port(start: int) -> int:
    for port in range(start, start + 20):
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    sys.exit(f"No free port between {start} and {start + 19}.")


def wait_until_up(url: str, proc: subprocess.Popen, seconds: int = 60) -> dict | None:
    end = time.time() + seconds
    while time.time() < end:
        if proc.poll() is not None:
            return None                                  # the server stopped: its own error is printed above
        try:
            with urllib.request.urlopen(url + "/api/health", timeout=2) as r:
                return json.load(r)
        except OSError:
            time.sleep(0.5)
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description="Run SkillRoute locally and open it in the browser.")
    ap.add_argument("--demo", action="store_true", help="stand-in AI, no key needed (teacher PIN demo123)")
    ap.add_argument("--port", type=int, default=8000, help="first port to try (default 8000)")
    ap.add_argument("--no-browser", action="store_true", help="don't open the browser")
    args = ap.parse_args()

    install()
    port = free_port(8765 if args.demo and args.port == 8000 else args.port)
    url = f"http://127.0.0.1:{port}"
    env = dict(os.environ, PORT=str(port))
    if args.demo:
        cmd = [str(PY), "tests/demo_server.py"]
    else:   # one worker only: the JSON data store must not be shared between processes
        cmd = [str(PY), "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port), "--workers", "1"]

    step(f"Starting SkillRoute{' (demo, stand-in AI)' if args.demo else ''} on {url}")
    proc = subprocess.Popen(cmd, cwd=ROOT, env=env)
    try:
        health = wait_until_up(url, proc)
        if health is None:
            proc.terminate()
            print("\nSkillRoute did not start. Read the error above. Common fixes:\n"
                  "  - set the teacher PIN:   .venv\\Scripts\\python.exe -m app.secrets_tool new-pin\n"
                  "  - set the Nexus details: .venv\\Scripts\\python.exe -m app.secrets_tool set NEXUS_BASE_URL\n"
                  "                           .venv\\Scripts\\python.exe -m app.secrets_tool set NEXUS_API_KEY\n"
                  "  - or try it without a key: python run_local.py --demo")
            sys.exit(1)
        if not args.demo and not health.get("nexus_configured"):
            print("\nNote: the AI is not configured, so diagnosis falls back to the rule-based checks. "
                  "Set NEXUS_BASE_URL and NEXUS_API_KEY with app.secrets_tool, or use --demo.")
        step(f"Ready: {url}" + ("   (teacher PIN: demo123)" if args.demo else "") + "   Press Ctrl+C to stop.")
        if not args.no_browser:
            webbrowser.open(url)
        proc.wait()
    except KeyboardInterrupt:
        step("Stopping SkillRoute")
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    main()
