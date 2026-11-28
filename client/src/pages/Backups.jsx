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
      setMsg(`Sauvegarde créée : ${r.file} (${fmtDateTime(r.created_at)})`);
      list.reload();
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };

  const restore = async () => {
    setBusy(true);
    try {
      await api('POST', `/backups/${confirm.id}/restore`, {});
      setMsg(`Restauration effectuée depuis ${confirm.filename} — connexion à la base reinitialisee`);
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
            { key: 'filename', label: 'Fichier' },
            { key: 'size', label: 'Taille', render: (b) => (b.size_bytes / 1024).toFixed(1) + ' Ko' },
            { key: 'created_at', label: 'Créée', render: (b) => fmtDateTime(b.created_at) },
            { key: 'created_by_name', label: 'Par' },
            { key: 'actions', label: '', render: (b) => (
              <div className="flex">
                <button className="btn secondary sm" onClick={() => apiDownload('GET', `/backups/${b.id}/download`, b.filename)}>Télécharger</button>
                <button className="btn danger sm" onClick={() => setConfirm(b)}>Restaurer</button>
              </div>
            ) },
          ]}
          empty="Aucune sauvegarde"
        />
      </Card>

      {confirm && (
        <Modal title="Restaurer la base" onClose={() => setConfirm(null)}
          footer={<><button className="btn secondary" onClick={() => setConfirm(null)}>Annuler</button><button className="btn danger" onClick={restore} disabled={busy}>Restaurer {confirm.filename}</button></>}>
          <div className="error-box">Cette opération est irréversible pour le contenu actuel de la base. Confirmez-vous la restauration à partir de « {confirm.filename} » ?</div>
          <p className="muted">Une copie de sécurité du fichier actuel sera conservée avant l'opération.</p>
        </Modal>
      )}
    </div>
  );
}
