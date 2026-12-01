#!/usr/bin/env node
// Chiffre un secret GitHub Actions avec la clé publique du repo.
const https = require('https');
const crypto = require('crypto');

const PAT = process.argv[2];
const REPO = 'SYAPTECH/NTL-CAISSE';
const SECRET_NAME = process.argv[3];
const VALUE = process.argv[4];

function ghGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { Authorization: `Bearer ${PAT}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ntl-caisse' } }, (res) => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });
}

function ghPut(url, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname, path: u.pathname, method: 'PUT',
      headers: { Authorization: `Bearer ${PAT}`, Accept: 'application/vnd.github+json', 'User-Agent': 'ntl-caisse',
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, (res) => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
    });
    req.on('error', reject); req.write(data); req.end();
  });
}

(async () => {
  const pub = await ghGet(`https://api.github.com/repos/${REPO}/actions/secrets/public-key`);
  console.log('key_id:', pub.key_id);
  const rawKey = Buffer.from(pub.key, 'base64').toString('utf8');
  const pemKey = `-----BEGIN PUBLIC KEY-----\n${rawKey}\n-----END PUBLIC KEY-----`;
  const enc = crypto.publicEncrypt(
    { key: pemKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(VALUE)
  ).toString('base64');
  const res = await ghPut(`https://api.github.com/repos/${REPO}/actions/secrets/${SECRET_NAME}`, {
    encrypted_value: enc, key_id: pub.key_id,
  });
  console.log(`${SECRET_NAME}:`, res.message || 'OK');
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });
