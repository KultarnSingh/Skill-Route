<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../static/brand/skillroute-lockup-dark.png">
    <img src="../static/brand/skillroute-lockup.png" alt="SkillRoute" width="420">
  </picture>
</p>

# Deploying the SkillRoute Nexus Gateway

Two servers, two secrets, and neither server holds both:

| Server | Holds | Does NOT hold |
|---|---|---|
| **Gateway server** (your private online server) | Nexus API key, SHA-256 hash of the gateway token | the token itself, learner data, the instructor PIN |
| **App server** (SkillRoute, e.g. Render or your laptop) | gateway token, instructor PIN | the Nexus API key (the app refuses to start if it finds it) |

If the app server is hacked, the attacker gets a token that only works through the gateway: 5 models, 4,000 tokens per call, 60 calls per minute, 2,000 calls and 1.5 M tokens per day. You switch it off with one command. They never see the Nexus key.

These steps assume a Linux server (Ubuntu or Debian). A Windows note is at the end. Nothing here needs the server's name or address written into the project.

---

## Part A — Prepare (on your laptop)

**A1. Generate the token pair**

```
cd skillroute\gateway
..\.venv\Scripts\python.exe make_token.py
```

This prints `GATEWAY_TOKEN=…` (for the app server) and `GATEWAY_TOKEN_SHA256=…` (for the gateway). Copy both into your password manager now. They are not saved anywhere.

**A2. Copy only the `gateway` folder to the server.** It needs `gateway.py`, `make_token.py`, `requirements.txt` and this file. Do not copy the rest of the project, and never copy `.skillroute` or any `.env` file.

```
scp -r gateway  you@YOUR-SERVER:/tmp/gateway
```

---

## Part B — Gateway server (one-time setup)

**B1. Lock down the server**
- Use SSH key login only. In `/etc/ssh/sshd_config` set `PasswordAuthentication no` and `PermitRootLogin no`, then restart ssh.
- Turn on 2FA on the hosting provider's account.
- Apply updates and turn on automatic security updates:
  ```
  sudo apt update && sudo apt -y upgrade && sudo apt -y install python3-venv unattended-upgrades
  ```

**B2. Create a dedicated user and install**
```
sudo useradd --system --home /opt/skillroute-gateway --shell /usr/sbin/nologin skgw
sudo mkdir -p /opt/skillroute-gateway /var/lib/skillroute-gateway /etc/skillroute-gateway
sudo cp /tmp/gateway/*.py /tmp/gateway/requirements.txt /opt/skillroute-gateway/
sudo python3 -m venv /opt/skillroute-gateway/venv
sudo /opt/skillroute-gateway/venv/bin/pip install -r /opt/skillroute-gateway/requirements.txt
sudo chown -R skgw:skgw /var/lib/skillroute-gateway
rm -rf /tmp/gateway
```

**B3. Put the secrets in a root-only file (never in the code folder)**
```
sudo nano /etc/skillroute-gateway/gateway.env
```
Use `gateway/.env.example` as the template. Fill in `NEXUS_BASE_URL` (https), `NEXUS_API_KEY`, `GATEWAY_TOKEN_SHA256` (the **hash** from A1, not the token) and `GATEWAY_DATA_DIR=/var/lib/skillroute-gateway`. Then:
```
sudo chown root:root /etc/skillroute-gateway/gateway.env
sudo chmod 600 /etc/skillroute-gateway/gateway.env
```
systemd reads this file as root and passes the values to the service. The `skgw` user cannot read the file itself.

**B4. Create the service**
```
sudo nano /etc/systemd/system/skillroute-gateway.service
```
```
[Unit]
Description=SkillRoute Nexus Gateway
After=network-online.target

[Service]
User=skgw
WorkingDirectory=/opt/skillroute-gateway
EnvironmentFile=/etc/skillroute-gateway/gateway.env
ExecStart=/opt/skillroute-gateway/venv/bin/uvicorn gateway:app --host 127.0.0.1 --port 8800 --no-server-header --proxy-headers --forwarded-allow-ips 127.0.0.1
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/skillroute-gateway

[Install]
WantedBy=multi-user.target
```
```
sudo systemctl daemon-reload
sudo systemctl enable --now skillroute-gateway
sudo systemctl status skillroute-gateway
curl http://127.0.0.1:8800/health        # -> {"ok":true}
```
If it says *refusing to start*, the message names the setting that is wrong. Fix the file and run `sudo systemctl restart skillroute-gateway`.

The gateway listens only on `127.0.0.1`. Nothing outside the server can reach it until you add HTTPS in step B5.

**B5. Add HTTPS (pick one)**

*Option 1 — you have a domain pointed at the server: Caddy (automatic certificates)*
```
sudo apt -y install caddy
sudo nano /etc/caddy/Caddyfile
```
```
gw.your-domain.example {
    reverse_proxy 127.0.0.1:8800
    request_body {
        max_size 12MB
    }
}
```
```
sudo systemctl reload caddy
sudo ufw allow OpenSSH && sudo ufw allow 443/tcp && sudo ufw allow 80/tcp && sudo ufw enable
```
Port 80 is needed only for the certificate challenge. Caddy redirects it to HTTPS.

*Option 2 — no open ports at all: Cloudflare Tunnel.* Install `cloudflared`, run `cloudflared tunnel login`, create a tunnel and point a hostname at `http://127.0.0.1:8800`. Then close every inbound port except SSH: `sudo ufw allow OpenSSH && sudo ufw enable`.

**B6. (Recommended) Allow only your app server's IP.** Add `GATEWAY_ALLOWED_IPS=<app server's outbound IP>` to `gateway.env` and restart. Leave it empty if your app host has no fixed IP (Render's free tier, for example). The token is still required either way.

---

## Part C — App server (SkillRoute)

The app must have `GATEWAY_URL` + `GATEWAY_TOKEN` and must **not** have `NEXUS_API_KEY`.

**C1. If the app runs on your Windows laptop** (DPAPI-encrypted secrets file outside the project):
```
.venv\Scripts\python.exe -m app.secrets_tool set GATEWAY_URL
.venv\Scripts\python.exe -m app.secrets_tool set GATEWAY_TOKEN
.venv\Scripts\python.exe -m app.secrets_tool unset NEXUS_API_KEY
.venv\Scripts\python.exe -m app.secrets_tool unset NEXUS_BASE_URL
.venv\Scripts\python.exe -m app.secrets_tool list
```
Enter `GATEWAY_URL` as `https://gw.your-domain.example` with no `/v1` (the app adds it). Input is hidden.

**C2. If the app runs on Render (or a similar host):** in *Environment → Secret*, add `GATEWAY_URL`, `GATEWAY_TOKEN` and `INSTRUCTOR_PIN`, and set `SKILLROUTE_TRUSTED_PROXY=1` (already in `render.yaml`) so rate limits see the real visitor's address. Delete `NEXUS_API_KEY` and `NEXUS_BASE_URL` if they are there. Model names stay as they are (`MODEL_*`).

**C3. Start the app.** If you forgot to remove the Nexus key, the app stops with: *gateway mode: NEXUS_API_KEY must NOT be on the app server*.

---

## Part D — Verify

1. App health: open `https://<app>/api/health`. It should show `"nexus_configured": true, "ai_route": "gateway"`.
2. Submit one attempt with a photo and a voice note. On the gateway: `sudo tail -n 5 /var/lib/skillroute-gateway/calls-$(date -u +%F).jsonl` should show `chat`, `transcribe` and `speech` lines with status 200. They contain no text, token or key.
3. Without a token: `curl -i -X POST https://gw.your-domain.example/v1/chat/completions` should return **401**.
4. Today's usage: `sudo cat /var/lib/skillroute-gateway/usage-$(date -u +%F).json`

---

## Part E — Day-to-day

| Task | Command (on the gateway) |
|---|---|
| **Emergency stop** (all AI calls refused, takes effect immediately) | `sudo -u skgw touch /var/lib/skillroute-gateway/KILL` |
| Resume | `sudo rm /var/lib/skillroute-gateway/KILL` |
| Change limits | edit `gateway.env`, then `sudo systemctl restart skillroute-gateway` |
| Watch for attacks | `sudo grep denied /var/lib/skillroute-gateway/calls-*.jsonl \| tail` |
| Rotate the token | run `make_token.py`, set `GATEWAY_TOKEN_SHA256=<new>,<old>`, restart; update the app's `GATEWAY_TOKEN`; then remove `<old>` and restart |
| Rotate the Nexus key | create a new key in Nexus, put it in `gateway.env`, restart, then revoke the old key in Nexus. The app server needs no change. |
| Update packages | `sudo /opt/skillroute-gateway/venv/bin/pip install -r requirements.txt` with new pinned versions, then restart |

**If you think the app server was hacked:** create the KILL file, rotate the token, then remove KILL. Your Nexus key was never on that server.
**If you think the gateway server was hacked:** revoke the Nexus key in Nexus first, then rebuild the server.

---

## Windows server note

If the gateway server runs Windows: install Python 3.12, create a venv, run `pip install -r requirements.txt`, and run `uvicorn gateway:app --host 127.0.0.1 --port 8800 --no-server-header --proxy-headers --forwarded-allow-ips 127.0.0.1` as a service using NSSM (the proxy flags make the lockout and `GATEWAY_ALLOWED_IPS` see each caller's real address instead of 127.0.0.1, so a stranger's bad tokens can't lock your app out), with the environment variables set in NSSM's *Environment* tab (not in a file inside the folder). Put Caddy for Windows or Cloudflare Tunnel in front for HTTPS, and open only port 443 (or none, with the tunnel) in Windows Firewall.
