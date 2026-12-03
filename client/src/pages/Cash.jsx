import React, { useState } from 'react';
import { api, fmtMoney, fmtDateTime, fmtMethod } from '../api.js';
import { Card, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';
import { useRefresh } from '../useRefresh.js';

export default function Cash() {
  const { user } = useAuth();
  const isAdmin = user.role_code === 'administrateur' || user.role_code === 'direction' || user.role_code === 'financier';
  const today = new Date().toISOString().slice(0, 10);
  const [registers, setRegisters] = useState([]);
  const [activeRegister, setActiveRegister] = useState('');
  const [date, setDate] = useState(today);
  const [session, setSession] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [closureHistory, setClosureHistory] = useState([]);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    api('GET', '/cash/registers').then((rows) => {
      setRegisters(rows);
      setActiveRegister((cur) => cur || (rows[0]?.id ?? ''));
    }).catch((e) => setMsg(e.message));
  }, []);

  useRefresh(async () => {
    try { const rows = await api('GET', '/cash/registers'); setRegisters(rows); }
    catch (e) { setMsg('Actualisation impossible : ' + e.message); }
    setRefreshVersion(v => v + 1);
  });

  // session pour la caisse active + la date choisie
  React.useEffect(() => {
    if (!activeRegister) { setSession(null); return; }
    let active = true;
    api('GET', `/cash/sessions?date=${date}`).then((rows) => {
      if (!active) return;
      setSessions(rows);
      const mine = rows.find((s) => s.cash_register_id === Number(activeRegister) && s.status === 'ouverte')
        || rows.find((s) => s.cash_register_id === Number(activeRegister));
      if (mine) {
        api('GET', `/cash/sessions/${mine.id}`).then((d) => { if (active) setSession(d); }).catch((e) => { if (active) setMsg('Actualisation impossible : ' + e.message); });
      } else {
        setSession(null);
      }
    }).catch((e) => { if (active) setMsg('Actualisation impossible : ' + e.message); });
    return () => { active = false; };
  }, [activeRegister, date, refreshVersion]);

  React.useEffect(() => {
    if (!session?.id || user.permissions?.['history.view'] === false) { setClosureHistory([]); return; }
    let active=true;
    api('GET', `/cash/sessions/${session.id}/closure-history`).then(r=>{if(active)setClosureHistory(r.history||[])}).catch(e=>{if(active){setClosureHistory([]);setMsg(e.message)}});
    return ()=>{active=false};
  }, [session?.id,refreshVersion,user.permissions?.['history.view']]);

  const openCash = async () => {
    try {
      const selectedRegister = registers.find((r) => r.id === Number(activeRegister));
      await api('POST', '/cash/sessions/open', { date, cashierId: selectedRegister?.cashier_id || user.id });
      setMsg("Caisse ouverte — solde d'ouverture forcé à 0");
      setRefreshVersion((v) => v + 1);
    } catch (e) { setMsg(e.message); }
  };

  const closeCash = async () => {
    if (!session) return;
    const counted = prompt('Montant compté (espèces en caisse, FCFA) :');
    if (counted === null) return;
    const value = counted.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(value) || !Number.isFinite(Number(value)) || Number(value) > Number.MAX_SAFE_INTEGER / 100) {
      setMsg('Veuillez saisir le montant réellement compté : un nombre positif ou zéro.');
      return;
    }
    try {
      const r = await api('POST', `/cash/sessions/${session.id}/close`, { countedCash: value, note: '' });
      const diff = r.closure.difference;
      setMsg(diff > 0
        ? `Clôture validée — écart de +${fmtMoney(diff)} (alerte écart enregistrée)`
        : diff < 0
          ? `Clôture validée — écart de ${fmtMoney(diff)} (alerte écart enregistrée)`
          : 'Clôture validée — aucune différence');
      setRefreshVersion((v) => v + 1);
    } catch (e) { setMsg(e.message); }
  };

  const reopenCash = async () => {
    if (!session || session.status !== 'cloturee') return;
    const reason = prompt('Motif obligatoire de la réouverture de cette caisse :');
    if (reason === null) return;
    if (!reason.trim()) { setMsg('Le motif de réouverture est obligatoire.'); return; }
    if (!confirm('Confirmer la réouverture de cette caisse ? Elle sera enregistrée dans l’historique.')) return;
    try {
      await api('POST', `/cash/sessions/${session.id}/reopen`, {reason: reason.trim()});
      setMsg('Caisse rouverte avec motif enregistré.'); setRefreshVersion(v=>v+1);
    } catch (e) { setMsg(e.message); }
  };

  const reg = registers.find((r) => r.id === Number(activeRegister));
  const totalMoves = (session?.movements || []).filter(m => ['encaissement','ajustement','regularisation'].includes(m.type));
  const cashTotal = totalMoves.filter(m => m.payment_method === 'especes').reduce((s,m) => s + Number(m.amount), 0);
  const elecTotal = totalMoves.filter(m => m.payment_method && m.payment_method !== 'especes').reduce((s,m) => s + Number(m.amount), 0);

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
              {session.status === 'cloturee' && ['administrateur','direction','caissier'].includes(user.role_code) && user.permissions?.['cash.close'] !== false && user.permissions?.['cash.open'] !== false && (
                <button className="btn secondary" onClick={reopenCash}>Réouvrir la caisse</button>
              )}
            </div>
          </>
        ) : (
          <div className="empty">
            Pas de session ouverte pour cette caisse et cette date.
            <div className="mt">{user.permissions?.['cash.open'] !== false && <button className="btn" onClick={openCash}>Ouvrir la caisse</button>}</div>
          </div>
        )}

        {session && <><h4 className="mt">Mouvements de caisse</h4>
          <p className="muted">Les totaux ci-dessus comprennent les ajustements tracés ; ils peuvent différer des montants déclarés des versements.</p>
          <Table rows={session.movements || []} columns={[
            {key:'receipt_number',label:'Reçu'}, {key:'type',label:'Nature'},
            {key:'amount',label:'Montant',render:m=>fmtMoney(m.amount)},
            {key:'payment_method',label:'Mode',render:m=>fmtMethod(m.payment_method)},
            {key:'note',label:'Motif'}, {key:'created_at',label:'Date'},
          ]} empty="Aucun mouvement" /></>}
        <h4 className="mt">Versements de la session</h4>
        <Table rows={session?.payments || []} columns={[
          { key: 'receipt_number', label: 'Reçu' },
          { key: 'driver', label: 'Chauffeur', render: (p) => `${p.matricule} ${p.driver_last_name} ${p.driver_first_name}` },
          { key: 'amount', label: 'Montant', render: (p) => fmtMoney(p.amount) },
          { key: 'method', label: "Méthode de versement", render: (p) => <Badge status={p.payment_method === 'especes' ? 'green' : 'blue'}>{fmtMethod(p.payment_method)}</Badge> },
          { key: 'status', label: 'Statut', render: (p) => <Badge status={p.status} /> },
        ]} empty="Aucun versement attaché à cette session" />
      </Card>

      {session && user.permissions?.['history.view'] !== false && <Card title="Versions précédentes de clôture">
        <Table rows={closureHistory} columns={[
          {key:'changed_at',label:'Date de remplacement',render:h=>fmtDateTime(h.changed_at)},
          {key:'actor',label:'Auteur'},
          {key:'event',label:'Opération',render:h=>h.event==='regularisation'?'Régularisation':'Nouvelle clôture'},
          {key:'expected',label:'Espèces théoriques',render:h=>fmtMoney(h.closure.expected_cash)},
          {key:'counted',label:'Espèces comptées',render:h=>fmtMoney(h.closure.counted_cash)},
          {key:'difference',label:'Écart',render:h=>fmtMoney(h.closure.difference)},
          {key:'note',label:'Note',render:h=>h.closure.note||'—'},
        ]} empty="Aucune version précédente enregistrée" />
      </Card>}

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
