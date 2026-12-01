// Client API NTL GESTION CAISSE — gestion du token, requêtes sécurisées.
const TOKEN_KEY = 'ntl_access';
const REFRESH_KEY = 'ntl_refresh';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setTokens(access, refresh) {
  localStorage.setItem(TOKEN_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function raw(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api' + path, { ...opts, cache: 'no-store', headers });
  if (res.status === 401 && !opts._retried) {
    const refresh = localStorage.getItem(REFRESH_KEY);
    if (refresh) {
      try {
        const r = await fetch('/api/auth/refresh', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: refresh }),
        });
        if (r.ok) {
          const tokens = await r.json();
          setTokens(tokens.accessToken, tokens.refreshToken);
          return raw(path, { ...opts, _retried: true });
        }
      } catch (e) { /* token expiré */ }
      clearTokens();
      window.location.href = '/login';
      throw new Error('Session expirée');
    }
    clearTokens();
    window.location.href = '/login';
    throw new Error('Authentification requise');
  }
  return res;
}

export async function api(method, path, body) {
  const res = await raw(path, {
    method,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Erreur ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function apiDownload(path, filename) {
  const res = await raw(path);
  if (!res.ok) throw new Error('Téléchargement impossible');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export const fmtMoney = (v) => new Intl.NumberFormat('fr-FR').format(Number(v || 0)) + ' FCFA';
export const fmtDate = (v) => (v || '—').slice(0, 10);
export const fmtDateTime = (v) => (v || '—').replace('T', ' ').slice(0, 19);

// Méthode de versement : affichage lisible de la méthode
// réellement enregistrée (code de base → libellé). La valeur stockée en base
// n'est jamais modifiée — seul l'affichage est normalisé.
export const fmtMethod = (m) => ({
  especes: 'Espèces',
  wave: 'Wave',
  orange_money: 'Orange Money',
  autre_mobile: 'Autre Mobile Money',
}[m] || (m || '—').replace('_', ' '));
