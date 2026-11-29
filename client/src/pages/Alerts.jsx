import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { Card, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';

export default function Alerts() {
  const [scope, setScope] = useState('all');
  const [filter, setFilter] = useState('nouvelle');
  const list = useAsync(() => api('GET', `/alerts?scope=${scope}&status=${filter}`), [scope, filter]);
  const [msg, setMsg] = useState('');

  const markAll = async () => {
    try {
      await api('POST', '/alerts/mark-all-read', {});
      setMsg('Alertes marquées comme lues'); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const setStatus = (a, endpoint, label) => {
    setMsg('');
    api('POST', `/alerts/${a.id}/${endpoint}`, {}).then(() => {
      setMsg(`Alerte ${label}`); list.reload();
    }).catch((e) => setMsg(e.message));
  };

  const statusBadge = (s) => {
    if (s === 'nouvelle') return <Badge status='nouvelle'>Nouvelle</Badge>;
    if (s === 'consultee') return <Badge status='consultee'>Lu</Badge>;
    if (s === 'traitee') return <Badge status='valide'>Traitée</Badge>;
    if (s === 'archivee') return <Badge status='archivee'>Archivée</Badge>;
    return <Badge status='blue'>{s}</Badge>;
  };

  const showActions = (a) => {
    // Actions disponibles selon l'état courant de l'alerte.
    const btns = [];
    if (a.status === 'nouvelle') {
      btns.push(<button key='read' className="btn secondary sm" onClick={() => setStatus(a, 'read', 'marquée lue')}>Marquer lue</button>);
      btns.push(<button key='arch' className="btn ghost sm" onClick={() => setStatus(a, 'archive', 'archivée')}>Archiver</button>);
    } else if (a.status === 'consultee') {
      btns.push(<button key='arch' className="btn secondary sm" onClick={() => setStatus(a, 'archive', 'archivée')}>Archiver</button>);
      btns.push(<button key='handle' className="btn sm" onClick={() => setStatus(a, 'handle', 'traitée')}>Marquer traitée</button>);
    } else if (a.status === 'traitee') {
      btns.push(<button key='arch' className="btn ghost sm" onClick={() => setStatus(a, 'archive', 'archivée')}>Archiver</button>);
    } else if (a.status === 'archivee') {
      btns.push(<button key='restore' className="btn secondary sm" onClick={() => setStatus(a, 'restore', 'restaurée')}>Restaurer</button>);
    }
    return <div className="flex" style={{ gap: 6 }}>{btns}</div>;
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
          <SelectSearch value={filter} onChange={(v) => setFilter(v)}
            placeholder="Statut"
            options={[
              { value: 'nouvelle', label: 'Non lues' },
              { value: 'consultee', label: 'Lues' },
              { value: 'traitee', label: 'Traitées' },
              { value: 'archivee', label: 'Archivées' },
              { value: 'all', label: 'Tous les statuts' },
            ]} />
          <button className="btn secondary sm" onClick={markAll}>Marquer toutes comme lues</button>
        </div>
      }>
        <p className="muted">8 types d'alertes : retards de recettes, validations en attente, refus de versements, caisses ouvertes sans clôture, écarts de caisse, véhicules sans chauffeur, chauffeurs inactifs et absences consécutives. Les alertes archivées restent consultables et peuvent être restaurées.</p>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'type', label: 'Type', render: (a) => <Badge status={a.type.includes('retard') ? 'retard' : (a.type.includes('ecart') ? 'rejete' : (a.type.includes('attente') ? 'en_attente' : 'blue'))}>{a.type.replace(/_/g, ' ')}</Badge> },
            { key: 'message', label: 'Message' },
            { key: 'entity', label: 'Élément concerné', render: (a) => a.entity_name || a.entity_type },
            { key: 'raised_at', label: 'Émission', render: (a) => fmtDateTime(a.raised_at || a.created_at) },
            { key: 'status', label: 'Statut', render: (a) => statusBadge(a.status) },
            { key: 'actions', label: '', render: (a) => showActions(a) },
          ]}
          empty="Aucune alerte pour ce filtre"
        />
      </Card>
    </div>
  );
}
