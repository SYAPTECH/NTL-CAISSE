import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { Card, Table, useAsync } from '../components/ui.jsx';

export default function Audit() {
  const [q, setQ] = useState('');
  const list = useAsync(() => api('GET', `/audit?search=${encodeURIComponent(q)}`), [q]);

  return (
    <Card title="Journal d'audit (inmodifiable)" actions={
      <input placeholder="Rechercher (action, utilisateur, trace)" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
    }>
      <p className="muted">Toute action sensible (connexion, création, validation, rejet, correction, clôture, configuration) est enregistrée de manière immuable. Les utilisateurs normaux ne peuvent ni modifier ni supprimer ces traces.</p>
      <Table
        rows={list.data || []}
        columns={[
          { key: 'at', label: 'Date', render: (a) => fmtDateTime(a.created_at) },
          { key: 'user', label: 'Utilisateur', render: (a) => a.user_name || a.actor_name || '—' },
          { key: 'action', label: 'Action' },
          { key: 'entity', label: 'Élément', render: (a) => `${a.entity_type || ''} ${a.entity_id || ''}` },
          { key: 'trace', label: 'Trace', render: (a) => <code style={{ fontSize: 11 }}>{typeof a.trace === 'string' ? a.trace.slice(0, 80) : JSON.stringify(a.trace).slice(0, 80)}</code> },
        ]}
        empty="Aucune trace d'audit"
      />
    </Card>
  );
}
