import React, { useState } from 'react';
import { api, fmtMoney, fmtDateTime } from '../api.js';
import { Card, Table, Badge } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function ArretCaisse() {
  const { user } = useAuth();
  const isGlobal = ['administrateur', 'direction', 'financier', 'pdg'].includes(user.role_code);
  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState('');
  const [arret, setArret] = useState(null);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    api('GET', '/cash/sessions?status=cloturee').then((rows) => {
      setSessions(rows);
      if (rows.length) setSelected(String(rows[0].id));
    }).catch((e) => setMsg(e.message));
  }, []);

  React.useEffect(() => {
    if (!selected) { setArret(null); return; }
    api('GET', `/arret-caisse/${selected}`).then((d) => setArret(d.arret)).catch((e) => setMsg(e.message));
  }, [selected]);

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Arrêtés de caisse journaliers" actions={
        <div className="flex">
          {arret && (
            <>
              <a className="btn sm" href={`/api/arret-caisse/${selected}/pdf`} target="_blank" rel="noreferrer">PDF</a>
              <a className="btn sm" href={`/api/arret-caisse/${selected}/xlsx`} target="_blank" rel="noreferrer">Excel</a>
            </>
          )}
        </div>
      }>
        <p className="muted">Génération automatique de l'arrêté de caisse journalier : montant compté, totaux par méthode, charges, solde net, écart théorique/réel. Logo NTL, visa caissier + espace responsable financier.</p>

        <div className="toolbar">
          <label className="field" style={{ minWidth: 280 }}>
            <span>Session (caisse + date)</span>
            <select value={selected} onChange={(e) => setSelected(e.target.value)}>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.session_date} — {s.cashier_name} ({s.status})</option>
              ))}
            </select>
          </label>
        </div>

        {arret && (
          <>
            <div className="grid cols-4">
              <div className="kpi"><div className="label">Caissier</div><div className="value">{arret.cashier_name}</div></div>
              <div className="kpi"><div className="label">Montant compté</div><div className="value">{fmtMoney(arret.counted_cash)}</div></div>
              <div className="kpi"><div className="label">Total brut</div><div className="value">{fmtMoney(arret.total_declared)}</div></div>
              <div className="kpi"><div className="label">Total charges</div><div className="value">{fmtMoney(arret.total_charges)}</div></div>
            </div>
            <div className="grid cols-4">
              <div className="kpi amber"><div className="label">Écart théorique/réel</div><div className="value">{fmtMoney(arret.difference)}</div></div>
              <div className="kpi"><div className="label">Solde net</div><div className="value">{fmtMoney(arret.net_balance)}</div></div>
              <div className="kpi"><div className="label">Statut</div><div className="value"><Badge status={arret.closure_status} /></div></div>
              <div className="kpi"><div className="label">Réouvertures</div><div className="value">{arret.reopenings?.length || 0}</div></div>
            </div>

            <h4 className="mt">Totaux par méthode de versement</h4>
            <Table rows={arret.byMethod || []} columns={[
              { key: 'method', label: 'Méthode', render: (m) => m.method },
              { key: 'amount', label: 'Montant', render: (m) => fmtMoney(m.amount) },
            ]} empty="Aucun versement" />

            {arret.reopenings && arret.reopenings.length > 0 && (
              <>
                <h4 className="mt">Historique des réouvertures</h4>
                <Table rows={arret.reopenings} columns={[
                  { key: 'reason', label: 'Motif' },
                  { key: 'reopened_by_name', label: 'Réouvert par' },
                  { key: 'reopened_at', label: 'Date', render: (r) => fmtDateTime(r.reopened_at) },
                ]} empty="Aucune réouverture" />
              </>
            )}
          </>
        )}
        {!arret && <div className="empty">Sélectionnez une session clôturée pour générer l'arrêté.</div>}
      </Card>
    </div>
  );
}
