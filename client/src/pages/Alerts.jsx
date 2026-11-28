import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { Card, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';

export default function Alerts() {
  const [scope, setScope] = useState('all');
  const list = useAsync(() => api('GET', `/alerts?scope=${scope}`), [scope]);
  const [msg, setMsg] = useState('');

  const markAll = async (seen) => {
    try {
      await api('POST', '/alerts/mark-all-read', {});
      setMsg('Alertes marquées comme consultées'); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Alertes de supervision" actions={
        <div className="flex">
          <SelectSearch value={scope} onChange={(v) => setScope(v)}
            placeholder="Filtrer les alertes"
            options={[
              { value: 'all', label: 'Toutes les alertes' },
              { value: 'mine', label: 'Mes alertes' },
            ]} />
          <button className="btn secondary sm" onClick={markAll}>Marquer toutes comme lues</button>
        </div>
      }>
        <p className="muted">8 types d'alertes : retards de recettes, validations en attente, refus de versements, caisses ouvertes sans clôture, écarts de caisse, véhicules sans chauffeur, chauffeurs inactifs et absences consécutives.</p>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'type', label: 'Type', render: (a) => <Badge status={a.type.includes('retard') ? 'retard' : (a.type.includes('ecart') ? 'rejete' : (a.type.includes('attente') ? 'en_attente' : 'blue'))}>{a.type.replace(/_/g, ' ')}</Badge> },
            { key: 'message', label: 'Message' },
            { key: 'entity', label: 'Élément concerné', render: (a) => a.entity_name || a.entity_type },
            { key: 'raised_at', label: 'Émission', render: (a) => fmtDateTime(a.raised_at) },
            { key: 'read', label: 'Statut', render: (a) => <Badge status={a.read ? 'consultee' : 'nouvelle'} /> },
            { key: 'actions', label: '', render: (a) => {
              if (a.read) return null;
              return <button className="btn secondary sm" onClick={() => api('POST', `/alerts/${a.id}/read`, {}).then(() => list.reload())}>Marquer lue</button>;
            } },
          ]}
          empty="Aucune alerte pour cette période"
        />
      </Card>
    </div>
  );
}
