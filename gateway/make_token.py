"""Generate a gateway token.

    python make_token.py

Prints two lines ON YOUR OWN SCREEN ONLY:
  GATEWAY_TOKEN=...          -> put on the APP server (SkillRoute) - this is the secret
  GATEWAY_TOKEN_SHA256=...   -> put on the GATEWAY server - only the hash, useless to a thief

The gateway never stores the token itself, so a copy of the gateway's settings cannot be used to call it.
Rotate: generate a new one, add its hash next to the old one (comma separated), switch the app, remove the old hash.
"""
import hashlib
import secrets

if __name__ == "__main__":
    token = "gw_" + secrets.token_urlsafe(36)          # ~48 random characters, 288 bits
    print("Copy these now; they are not saved anywhere. Never paste them in chat, slides or screenshots.\n")
    print(f"APP server     GATEWAY_TOKEN={token}")
    print(f"GATEWAY server GATEWAY_TOKEN_SHA256={hashlib.sha256(token.encode()).hexdigest()}")
