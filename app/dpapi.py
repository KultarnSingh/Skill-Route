"""Windows DPAPI encryption (CryptProtectData / CryptUnprotectData) via ctypes - no extra packages.

Data encrypted here can only be decrypted by the SAME Windows user account (on the same machine, or a
domain-roaming profile). Copying the file to another PC or another account makes it unreadable.
An extra "entropy" value binds the data to SkillRoute, so other programs running as you can't decrypt it
by simply calling DPAPI without knowing it.
"""
from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes

ENTROPY = b"SkillRoute-secrets-v1"
CRYPTPROTECT_UI_FORBIDDEN = 0x01


class DpapiError(RuntimeError):
    pass


def available() -> bool:
    return sys.platform == "win32"


class _Blob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _blob(data: bytes) -> tuple[_Blob, ctypes.Array]:
    buf = ctypes.create_string_buffer(data, len(data))
    return _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), buf


def _take(blob: _Blob) -> bytes:
    try:
        return ctypes.string_at(blob.pbData, blob.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob.pbData)


def protect(plain: bytes, entropy: bytes = ENTROPY) -> bytes:
    if not available():
        raise DpapiError("DPAPI is only available on Windows")
    data_in, _b1 = _blob(plain)
    ent, _b2 = _blob(entropy)
    out = _Blob()
    ok = ctypes.windll.crypt32.CryptProtectData(ctypes.byref(data_in), "SkillRoute secrets", ctypes.byref(ent),
                                                None, None, CRYPTPROTECT_UI_FORBIDDEN, ctypes.byref(out))
    if not ok:
        raise DpapiError(f"encryption failed (Windows error {ctypes.GetLastError()})")
    return _take(out)


def unprotect(cipher: bytes, entropy: bytes = ENTROPY) -> bytes:
    if not available():
        raise DpapiError("DPAPI is only available on Windows")
    data_in, _b1 = _blob(cipher)
    ent, _b2 = _blob(entropy)
    out = _Blob()
    ok = ctypes.windll.crypt32.CryptUnprotectData(ctypes.byref(data_in), None, ctypes.byref(ent),
                                                  None, None, CRYPTPROTECT_UI_FORBIDDEN, ctypes.byref(out))
    if not ok:
        raise DpapiError("decryption failed - wrong Windows account, wrong program, or the file was modified")
    return _take(out)
