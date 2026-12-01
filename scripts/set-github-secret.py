#!/usr/bin/env python3
"""Chiffre un secret GitHub Actions avec la clé publique du repo."""
import sys, json, base64, urllib.request

PAT = sys.argv[1]
SECRET_NAME = sys.argv[2]
VALUE = sys.argv[3]
REPO = "SYAPTECH/NTL-CAISSE"

req = urllib.request.Request(
    f"https://api.github.com/repos/{REPO}/actions/secrets/public-key",
    headers={"Authorization": f"Bearer {PAT}", "Accept": "application/vnd.github+json", "User-Agent": "ntl-caisse"},
)
pub = json.loads(urllib.request.urlopen(req).read())
key_id = pub["key_id"]
key_b64 = pub["key"]

from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.backends import default_backend

# La clé est encodée en base64 et peut être au format DER binaire.
key_bytes = base64.b64decode(key_b64)
try:
    pub_key = serialization.load_pem_public_key(key_bytes, backend=default_backend())
except ValueError:
    pub_key = serialization.load_der_public_key(key_bytes, backend=default_backend())
enc = pub_key.encrypt(VALUE.encode("utf-8"), padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
encrypted = base64.b64encode(enc).decode("utf-8")

body = json.dumps({"encrypted_value": encrypted, "key_id": key_id}).encode()
req = urllib.request.Request(
    f"https://api.github.com/repos/{REPO}/actions/secrets/{SECRET_NAME}",
    data=body,
    headers={"Authorization": f"Bearer {PAT}", "Accept": "application/vnd.github+json",
             "User-Agent": "ntl-caisse", "Content-Type": "application/json"},
    method="PUT",
)
res = json.loads(urllib.request.urlopen(req).read())
print(f"{SECRET_NAME}: {res.get('message', 'OK')}")
