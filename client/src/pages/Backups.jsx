import React, { useState } from 'react';
import { api, apiDownload, fmtDateTime } from '../api.js';
import { Card, Modal, Table, useAsync } from '../components/ui.jsx';

export default function Backups() {
  const list = useAsync(() => api('GET', '/backups'), []);
  const [confirm, setConfirm] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const r = await api('POST', '/backups', {});
      setMsg(`Sauvegarde créée : ${(r.file || '').split(/[\\/]/).pop()}`);
      list.reload();
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };

  const restore = async () => {
    setBusy(true);
    try {
      await api('POST', '/backups/restore', { name: confirm.name });
      setMsg(`Restauration effectuée depuis ${confirm.name} — connexion à la base réinitialisée`);
      setConfirm(null);
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Sauvegardes et restauration" actions={<button className="btn" onClick={create} disabled={busy}>+ Créer une sauvegarde</button>}>
        <p className="muted">La restauration remplace le contenu actuel de la base. Une copie de sécurité du fichier existant est conservée avant toute restauration. Les sauvegardes démarrent également la rotation automatique.</p>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'name', label: 'Fichier' },
            { key: 'size', label: 'Taille', render: (b) => (b.size / 1024).toFixed(1) + ' Ko' },
            { key: 'createdAt', label: 'Créée', render: (b) => fmtDateTime(b.createdAt) },
            { key: 'actions', label: '', render: (b) => (
              <div className="flex">
                <button className="btn secondary sm" onClick={() => apiDownload(`/backups/${encodeURIComponent(b.name)}/download`, b.name)}>Télécharger</button>
                <button className="btn danger sm" onClick={() => setConfirm(b)}>Restaurer</button>
              </div>
            ) },
          ]}
          empty="Aucune sauvegarde"
        />
      </Card>

      {confirm && (
        <Modal title="Restaurer la base" onClose={() => setConfirm(null)}
          footer={<><button className="btn secondary" onClick={() => setConfirm(null)}>Annuler</button><button className="btn danger" onClick={restore} disabled={busy}>Restaurer {confirm.name}</button></>}>
          <div className="error-box">Cette opération est irréversible pour le contenu actuel de la base. Confirmez-vous la restauration à partir de « {confirm.name} » ?</div>
          <p className="muted">Une copie de sécurité du fichier actuel sera conservée avant l'opération.</p>
        </Modal>
      )}
    </div>
  );
}
