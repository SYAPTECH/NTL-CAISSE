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
  window.dispatchEvent(new Event('ntl-queue-changed'));
  return clientRef;
  });
}

// Un seul envoi par compte et navigateur à la fois, même entre onglets.
export async function syncOfflineQueue(userId) {
  const key = keyFor(userId);
  if (!navigator.locks?.request) throw new Error('Synchronisation sécurisée indisponible : opérations conservées sur cet appareil.');
  return navigator.locks.request('ntl-sync:' + key, { mode: 'exclusive', ifAvailable: true }, async lock => {
    if (!lock) return { busy: true, synced: 0, results: [] };
    const snapshot = read(key);
    if (!snapshot.length) return { synced: 0, results: [], remaining: 0 };
    if (navigator.onLine === false) return { synced: 0, results: [], offline: true, remaining: snapshot.length };
    if (!getToken()) return { synced: 0, results: [], noAuth: true, remaining: snapshot.length };
    let synced = 0;
    const results = [];
    // Parcourir chaque lot une seule fois : un rejet ne bloque pas les suivants.
    for (let offset = 0; offset < snapshot.length; offset += 100) {
      if (navigator.onLine === false || !getToken()) break;
      const batch = snapshot.slice(offset, offset + 100);
      const response = await api('POST', '/payments/sync', { owner_user_id: Number(userId), items: batch });
      if (!Array.isArray(response?.results)) throw new Error('Réponse de synchronisation invalide ; file conservée.');
      const refs = new Set(batch.map(x => x.client_ref));
      const confirmed = new Set(response.results.filter(r => r.ok === true && refs.has(r.client_ref)).map(r => r.client_ref));
      const returned = new Set(response.results.map(r => r.client_ref));
      results.push(...response.results.filter(r => refs.has(r.client_ref)));
      for (const item of batch) if (!returned.has(item.client_ref)) results.push({ client_ref: item.client_ref, ok: false, error: 'Confirmation serveur absente' });
      // Relire sous verrou : conserver les opérations ajoutées pendant la requête.
      await withQueueLock(key, () => {
        const latest = read(key).filter(item => !confirmed.has(item.client_ref));
        if (latest.length) localStorage.setItem(key, JSON.stringify(latest));
        else localStorage.removeItem(key);
      });
      synced += confirmed.size;
      window.dispatchEvent(new Event('ntl-queue-updated'));
    }
    return { synced, results, remaining: read(key).length };
  });
}

export function startAutoSync(userId, onResult) {
  let stopped = false, running = false, retryTimer;
  const handler = async () => {
    if (running || stopped || navigator.onLine === false || document.visibilityState !== 'visible') return;
    running = true;
    try {
      const result = await syncOfflineQueue(userId);
      if (!stopped) {
        if (result.busy) retryTimer = window.setTimeout(handler, 2000);
        else onResult(result);
      }
    } catch (error) {
      if (!stopped) onResult({ synced: 0, error: error.message });
    } finally { running = false; }
  };
  const visible = () => { if (document.visibilityState === 'visible') handler(); };
  window.addEventListener('online', handler);
  window.addEventListener('focus', handler);
  window.addEventListener('ntl-queue-changed', handler);
  document.addEventListener('visibilitychange', visible);
  const timer = window.setInterval(handler, 30000);
  handler();
  return () => { stopped = true; window.clearInterval(timer); window.clearTimeout(retryTimer); window.removeEventListener('online', handler); window.removeEventListener('focus', handler); window.removeEventListener('ntl-queue-changed', handler); document.removeEventListener('visibilitychange', visible); };
}
