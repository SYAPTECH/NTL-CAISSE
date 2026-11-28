import { api, getToken } from './api.js';

/**
 * Gestion de la saisie hors ligne et de la synchronisation automatique.
 *
 * Principe :
 *  - Lorsqu'un caissier saisit un versement « hors ligne », l'opération est
 *    mise en file (localStorage) avec un client_ref unique (anti-doublon).
 *  - Au retour de la connexion (événement `online`, ou au démarrage), la
 *    file est synchronisée vers la base centrale via POST /payments/sync.
 *  - Après synchronisation réussie, la file est vidée et l'UI rafraîchie.
 *  - Aucune perte de données : la file persiste entre les sessions.
 */

const QUEUE_KEY = 'ntl_offline_queue';

export function getQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch (e) {
    return [];
  }
}

function saveQueue(queue) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

export function enqueueOfflinePayment(payment) {
  const queue = getQueue();
  // client_ref unique anti-doublon
  const clientRef = `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  queue.push({ ...payment, client_ref: clientRef, created_at: new Date().toISOString() });
  saveQueue(queue);
  return clientRef;
}

export function getQueueCount() {
  return getQueue().length;
}

export function clearQueue() {
  localStorage.removeItem(QUEUE_KEY);
}

/**
 * Synchronise la file vers le serveur. Retourne les résultats.
 * Nécessite une connexion (sinon retourne un indicateur d'échec).
 */
export async function syncOfflineQueue() {
  const queue = getQueue();
  if (!queue.length) return { synced: 0, results: [] };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: 0, results: [], offline: true };
  }
  const token = getToken();
  if (!token) return { synced: 0, results: [], noAuth: true };

  const results = await api('POST', '/payments/sync', queue);
  const okItems = (results.results || []).filter((r) => r.ok);
  // On retire de la file les opérations synchronisées (ok) ; on conserve les échecs.
  const failed = queue.filter((item) => {
    const res = results.results.find((r) => r.client_ref === item.client_ref);
    return !res || !res.ok;
  });
  if (failed.length) saveQueue(failed);
  else clearQueue();
  return { synced: okItems.length, total: queue.length, results: results.results };
}

/**
 * Enregistre les écouteurs de connexion pour synchroniser automatiquement
 * au retour d'Internet. Retourne une fonction de désenregistrement.
 */
export function startAutoSync(onSynced) {
  const handler = () => {
    syncOfflineQueue().then((r) => { if (onSynced) onSynced(r); });
  };
  window.addEventListener('online', handler);
  // Synchronisation aussi au chargement de la page si en ligne.
  window.addEventListener('load', () => {
    if (navigator.onLine) handler();
  });
  return () => window.removeEventListener('online', handler);
}
