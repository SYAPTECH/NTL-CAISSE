import React, { useState } from 'react';
import { api, apiDownload, fmtDateTime } from '../api.js';
import { Card, Table, useAsync } from '../components/ui.jsx';

export default function Backups() {
  const list = useAsync(() => api('GET', '/backups'), []);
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

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Sauvegardes et restauration" actions={<button className="btn" onClick={create} disabled={busy}>+ Créer une sauvegarde</button>}>
        <p className="muted">Ces copies locales peuvent disparaître avec le serveur et ne comprennent pas les pièces jointes. Une sauvegarde indépendante vérifiée reste indispensable. La restauration à chaud est suspendue : elle nécessite une procédure supervisée.</p>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'name', label: 'Fichier' },
            { key: 'size', label: 'Taille', render: (b) => (b.size / 1024).toFixed(1) + ' Ko' },
            { key: 'createdAt', label: 'Créée', render: (b) => fmtDateTime(b.createdAt) },
            { key: 'actions', label: '', render: (b) => (
              <div className="flex">
                <button className="btn secondary sm" onClick={() => apiDownload(`/backups/${encodeURIComponent(b.name)}/download`, b.name)}>Télécharger</button>
              </div>
            ) },
          ]}
          empty="Aucune sauvegarde"
        />
      </Card>

    </div>
  );
}
