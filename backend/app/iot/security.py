"""Device key generation and verification."""

import hashlib
import hmac
import secrets


def hash_device_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def generate_device_key() -> str:
    return "pcxp_" + secrets.token_hex(24)


def generate_device_id() -> str:
    return "plantcare_" + secrets.token_hex(3)


def verify_device_key(key: str | None, stored_hash: str | None) -> bool:
    if not key or not stored_hash:
        return False
    return hmac.compare_digest(hash_device_key(key), stored_hash)