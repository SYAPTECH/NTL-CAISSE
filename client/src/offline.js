import { api, getToken } from './api.js';

// La file est attachée au compte, jamais partagée ou réattribuée automatiquement.
// L'ancienne file sans propriétaire reste intacte pour examen manuel.
const LEGACY_KEY = 'ntl_offline_queue';
function keyFor(userId) {
  if (!Number.isSafeInteger(Number(userId)) || Number(userId) <= 0) throw new Error('Utilisateur de la file hors ligne invalide');
  return `ntl_offline_queue_user_${Number(userId)}`;
}
function read(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) throw new Error('format');
    return value;
  } catch (_) {
    throw new Error('File hors ligne illisible : elle a été conservée, contactez un administrateur.');
  }
}
export function getLegacyQueueCount() { return read(LEGACY_KEY).length; }
export function getQueue(userId) { return read(keyFor(userId)); }
export function getQueueCount(userId) { return getQueue(userId).length; }

function withQueueLock(key, action) {
  if (!navigator.locks?.request) throw new Error('Stockage hors ligne sécurisé indisponible sur ce navigateur ; ne fermez pas la page et contactez un administrateur.');
  return navigator.locks.request('ntl-queue:' + key, { mode: 'exclusive' }, action);
}

export async function enqueueOfflinePayment(userId, payment) {
  const key = keyFor(userId);
  return withQueueLock(key, () => {
  const queue = read(key);
  if (!globalThis.crypto?.getRandomValues) throw new Error('Génération sécurisée de référence indisponible');
  const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
  const clientRef = 'OFF-' + Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
  queue.push({ ...payment, client_ref: clientRef, created_at: new Date().toISOString() });
  // Si le stockage est plein, setItem échoue et aucun succès n'est annoncé.
  localStorage.setItem(key, JSON.stringify(queue));
  return clientRef;
  });
}

export async function syncOfflineQueue(userId) {
  const key = keyFor(userId);
  const queue = read(key);
  if (!queue.length) return { synced: 0, results: [] };
  if (navigator.onLine === false) return { synced: 0, results: [], offline: true };
  if (!getToken()) return { synced: 0, results: [], noAuth: true };
  // Traiter par lots bornés ; une panne laisse la file intacte.
  const batch = queue.slice(0, 100);
  const response = await api('POST', '/payments/sync', { owner_user_id: Number(userId), items: batch });
  if (!Array.isArray(response.results)) throw new Error('Réponse de synchronisation invalide ; file conservée.');
  const confirmed = new Set(response.results.filter(r => r.ok === true && batch.some(x => x.client_ref === r.client_ref)).map(r => r.client_ref));
  // Relire : les opérations ajoutées pendant la requête ne doivent pas disparaître.
  const remaining = await withQueueLock(key, () => {
    const latest = read(key).filter(item => !confirmed.has(item.client_ref));
    if (latest.length) localStorage.setItem(key, JSON.stringify(latest));
    else localStorage.removeItem(key);
    return latest;
  });
  return { synced: confirmed.size, total: batch.length, results: response.results, remaining: remaining.length };
}

export function startAutoSync(userId, onResult) {
  let stopped = false, running = false;
  const handler = async () => {
    if (running || stopped || !navigator.onLine) return;
    running = true;
    try {
      const result = await syncOfflineQueue(userId);
      if (!stopped) onResult(result);
    } catch (error) {
      if (!stopped) onResult({ synced: 0, error: error.message });
    } finally { running = false; }
  };
  window.addEventListener('online', handler);
  handler();
  return () => { stopped = true; window.removeEventListener('online', handler); };
}
