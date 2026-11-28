import React, { useState } from 'react';
import { api, apiDownload, fmtMoney } from '../api.js';
import { Card, Table, useAsync, SelectSearch } from '../components/ui.jsx';

export default function Reports() {
  const [type, setType] = useState('journalier_general');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [msg, setMsg] = useState('');

  const types = useAsync(() => api('GET', '/reports/types'), []);
  const report = useAsync(() => api('GET', `/reports/${type}?date=${date}`), [type, date]);

  const exportReport = async (fmt) => {
    setMsg('Génération en cours…');
    try {
      await apiDownload(`/reports/${type}/${fmt}?date=${date}`, `rapport-${type}-${date}.${fmt}`);
      setMsg('Téléchargement lancé');
    } catch (e) { setMsg(e.message); }
  };

  const shareByEmail = () => {
    const t = (types.data || []).find((x) => x.code === type);
    const subject = `${t ? t.title : 'Rapport'} — ${date} — NTL GESTION CAISSE`;
    const body = [
      'Bonjour,', '',
      `Veuillez trouver le rapport « ${t ? t.title : type} » pour la date du ${date}.`,
      '', 'Document généré par NTL GESTION CAISSE — NDAW TRANSPORTS LOGISTIQUE.',
      '', 'Cordialement,', 'NTL GESTION CAISSE',
    ].join('\n');
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const r = report.data;

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Rapports et exports" actions={
        <div className="flex">
          <button className="btn" onClick={() => exportReport('pdf')}>Export PDF</button>
          <button className="btn" onClick={() => exportReport('xlsx')}>Export Excel</button>
          <button className="btn secondary" onClick={shareByEmail}>✉️ Partager par e-mail</button>
        </div>
      }>
        <div className="row">
          <label className="field" style={{ minWidth: 200 }}>
            <span>Type de rapport</span>
            <SelectSearch value={type} onChange={(v) => setType(v)}
              placeholder="Rechercher un rapport"
              options={(types.data || []).map((t) => ({ value: t.code, label: t.title }))} />
          </label>
          <label className="field">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        {r && (
          <>
            <div className="hint">{(types.data || []).find((t) => t.code === type)?.desc || r.title}</div>
            <div className="grid cols-4 mt">
              <div className="kpi"><div className="label">Lignes</div><div className="value">{r.rows.length}</div></div>
              <div className="kpi"><div className="label">Colonnes</div><div className="value">{r.columns.length}</div></div>
              {(() => {
                const amountCol = r.columns.find((c) => c.key === 'amount');
                if (!amountCol) return <div className="kpi"><div className="label">Total</div><div className="value">—</div></div>;
                const total = r.rows.reduce((s, row) => s + (Number(row[amountCol.key]) || 0), 0);
                return <div className="kpi green"><div className="label">Total FCFA</div><div className="value">{fmtMoney(total)}</div></div>;
              })()}
              <div className="kpi"><div className="label">Période</div><div className="value" style={{ fontSize: 16 }}>{date}</div></div>
            </div>
          </>
        )}

        <h4 className="mt">Aperçu</h4>
        {report.loading ? <div className="empty">Chargement…</div> : r ? (
          <Table
            rows={r.rows}
            columns={r.columns.map((c) => ({
              key: c.key,
              label: c.header,
              render: (row) => {
                const val = row[c.key];
                if (c.key === 'amount' || ['enregistre', 'valide', 'rejete', 'expected', 'counted', 'electronic', 'difference', 'target', 'collected', 'attendu'].includes(c.key)) {
                  return typeof val === 'number' ? fmtMoney(val) : val;
                }
                return val;
              },
            }))}
          />
        ) : <div className="empty">Aucune donnée</div>}
      </Card>
    </div>
  );
}
