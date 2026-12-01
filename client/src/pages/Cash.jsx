import React, { useState } from 'react';
import { api, fmtMoney, fmtDateTime, fmtMethod } from '../api.js';
import { Card, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function Cash() {
  const { user } = useAuth();
  const isAdmin = user.role_code === 'administrateur' || user.role_code === 'direction' || user.role_code === 'financier';
  const today = new Date().toISOString().slice(0, 10);
  const [registers, setRegisters] = useState([]);
  const [activeRegister, setActiveRegister] = useState('');
  const [date, setDate] = useState(today);
  const [session, setSession] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    api('GET', '/cash/registers').then((rows) => {
      setRegisters(rows);
      setActiveRegister((cur) => cur || (rows[0]?.id ?? ''));
    }).catch((e) => setMsg(e.message));
  }, []);

  // session pour la caisse active + la date choisie
  React.useEffect(() => {
    if (!activeRegister) { setSession(null); return; }
    api('GET', `/cash/sessions?date=${date}`).then((rows) => {
      setSessions(rows);
      const mine = rows.find((s) => s.cash_register_id === activeRegister && s.status === 'ouverte')
        || rows.find((s) => s.cash_register_id === activeRegister);
      if (mine) {
        api('GET', `/cash/sessions/${mine.id}`).then((d) => setSession(d)).catch(() => setSession(null));
      } else {
        setSession(null);
      }
    }).catch((e) => setMsg(e.message));
  }, [activeRegister, date]);

  const openCash = async () => {
    try {
      await api('POST', '/cash/sessions/open', { date, cashierId: Number(activeRegister) || user.id });
      setMsg("Caisse ouverte — solde d'ouverture forcé à 0");
      setDate(new Date().toISOString().slice(0, 10));
    } catch (e) { setMsg(e.message); }
  };

  const closeCash = async () => {
    if (!session) return;
    const counted = prompt('Montant compté (espèces en caisse, FCFA) :');
    if (counted === null) return;
    try {
      const r = await api('POST', `/cash/sessions/${session.id}/close`, { countedCash: Number(counted || 0), note: '' });
      const diff = r.closure.difference;
      setMsg(diff > 0
        ? `Clôture validée — écart de +${fmtMoney(diff)} (alerte écart enregistrée)`
        : diff < 0
          ? `Clôture validée — écart de ${fmtMoney(diff)} (alerte écart enregistrée)`
          : 'Clôture validée — aucune différence');
      setSession(null);
    } catch (e) { setMsg(e.message); }
  };

  const reg = registers.find((r) => r.id === Number(activeRegister));
  const cashTotal = session?.payments?.filter((p) => p.payment_method === 'especes').reduce((s, p) => s + p.amount, 0) || 0;
  const elecTotal = session?.payments?.filter((p) => p.payment_method !== 'especes').reduce((s, p) => s + p.amount, 0) || 0;

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Caisses individuelles" actions={
        <div className="flex">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      }>
        <p className="muted">Chaque caissier gère sa propre caisse. Le solde d'ouverture est toujours 0 ; les recettes des jours précédents ne sont jamais modifiées. Les espèces ne sont jamais mélangées aux paiements électroniques.</p>

        <div className="toolbar">
          <label className="field" style={{ minWidth: 220 }}>
            <span>Caisse</span>
            <SelectSearch value={activeRegister} onChange={(v) => setActiveRegister(v)}
              placeholder="Rechercher une caisse"
              options={registers.map((r) => ({ value: r.id, label: `${r.label} (caissier #${r.cashier_id})` }))} />
          </label>
        </div>

        {session ? (
          <>
            <div className="grid cols-4">
              <div className="kpi"><div className="label">État</div><div className="value">{session.status === 'ouverte' ? <Badge status="actif" /> : <Badge status="cloturee" />}</div></div>
              <div className="kpi"><div className="label">Solde d'ouverture</div><div className="value">{fmtMoney(session.opening_balance)}</div></div>
              <div className="kpi amber"><div className="label">Espèces (cash)</div><div className="value">{fmtMoney(cashTotal)}</div></div>
              <div className="kpi"><div className="label">Electronique</div><div className="value">{fmtMoney(elecTotal)}</div></div>
            </div>
            <div className="flex">
              {session.status === 'ouverte' && user.permissions?.['cash.close'] !== false && (
                <button className="btn danger" onClick={closeCash}>Clôturer la caisse</button>
              )}
            </div>
          </>
        ) : (
          <div className="empty">
            Pas de session ouverte pour cette caisse et cette date.
            <div className="mt">{user.permissions?.['cash.open'] !== false && <button className="btn" onClick={openCash}>Ouvrir la caisse</button>}</div>
          </div>
        )}

        <h4 className="mt">Versements de la session</h4>
        <Table rows={session?.payments || []} columns={[
          { key: 'receipt_number', label: 'Reçu' },
          { key: 'driver', label: 'Chauffeur', render: (p) => `${p.matricule} ${p.driver_last_name} ${p.driver_first_name}` },
          { key: 'amount', label: 'Montant', render: (p) => fmtMoney(p.amount) },
          { key: 'method', label: "Méthode de versement", render: (p) => <Badge status={p.payment_method === 'especes' ? 'green' : 'blue'}>{fmtMethod(p.payment_method)}</Badge> },
          { key: 'status', label: 'Statut', render: (p) => <Badge status={p.status} /> },
        ]} empty="Aucun versement attaché à cette session" />
      </Card>

      <Card title="Historique des sessions de caisse">
        <Table rows={sessions} columns={[
          { key: 'session_date', label: 'Date', render: (s) => s.session_date },
          { key: 'cashier', label: 'Caissier', render: (s) => s.cashier_name },
          { key: 'opened', label: 'Ouverture', render: (s) => s.opened_at ? fmtDateTime(s.opened_at) : '—' },
          { key: 'total', label: 'Total mouvements', render: (s) => fmtMoney(s.total_movements) },
          { key: 'status', label: 'Statut', render: (s) => <Badge status={s.status === 'ouverte' ? 'actif' : (s.status === 'cloturee' ? 'cloturee' : 'ecarte')} /> },
          { key: 'actions', label: '', render: (s) => <button className="btn secondary sm" onClick={() => { setActiveRegister(String(s.cash_register_id)); setDate(s.session_date); }}>Consulter</button> },
        ]} empty="Aucune session" />
      </Card>
    </div>
  );
}
