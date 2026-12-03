import React, { useState } from 'react';
import { api, fmtDate } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';

export default function RestDays() {
  const [tab, setTab] = useState('rest');
  const rests = useAsync(() => api('GET', '/rest-days/rest-days'), [tab]);
  const absences = useAsync(() => api('GET', '/rest-days/absences'), [tab]);
  const [drivers, setDrivers] = useState([]);
  const [form, setForm] = useState(null);
  const [absForm, setAbsForm] = useState(null);
  const [msg, setMsg] = useState('');

  React.useEffect(() => { api('GET', '/drivers').then(setDrivers).catch(() => {}); }, []);

  const decide = async (r, decision) => {
    const justification = decision === 'refuse' ? prompt('Motif de refus (obligatoire) :') : '';
    if (decision === 'refuse' && !justification) return;
    try {
      await api('POST', `/rest-days/rest-days/${r.id}/decide`, { decision, justification });
      setMsg('Décision enregistrée'); rests.reload();
    } catch (e) { setMsg(e.message); if (e.status === 409) rests.reload(); }
  };

  const saveRest = async () => {
    try {
      await api('POST', '/rest-days/rest-days', {
        driverId: Number(form.driverId), restDate: form.restDate, kind: form.kind, justification: form.justification,
      });
      setMsg('Repos enregistré'); setForm(null); rests.reload();
    } catch (e) { setMsg(e.message); }
  };

  const saveAbsence = async () => {
    try {
      await api('POST', '/rest-days/absences', {
        driverId: Number(absForm.driverId), absenceDate: absForm.absenceDate, reason: absForm.reason,
      });
      setMsg("Demande d'absence enregistrée"); setAbsForm(null); absences.reload();
    } catch (e) { setMsg(e.message); }
  };

  const decideAbsence = async (a, decision) => {
    const reason = decision === 'refuse' ? prompt('Motif de refus (obligatoire) :') : '';
    if (decision === 'refuse' && !reason) return;
    try {
      await api('POST', `/rest-days/absences/${a.id}/decide`, { decision, rejectionReason: reason });
      setMsg('Décision enregistrée'); absences.reload();
    } catch (e) { setMsg(e.message); if (e.status === 409) absences.reload(); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <div className="tabs">
        <div className={'tab ' + (tab === 'rest' ? 'active' : '')} onClick={() => setTab('rest')}>Jours de repos</div>
        <div className={'tab ' + (tab === 'abs' ? 'active' : '')} onClick={() => setTab('abs')}>Demandes d'absence</div>
      </div>

      {tab === 'rest' ? (
        <Card title="Jours de repos" actions={<button className="btn" onClick={() => setForm({ driverId: '', restDate: new Date().toISOString().slice(0, 10), kind: 'demande', justification: '' })}>+ Enregistrer</button>}>
          <Table
            rows={rests.data || []}
            columns={[
              { key: 'driver', label: 'Chauffeur', render: (r) => `${r.matricule} ${r.last_name} ${r.first_name}` },
              { key: 'rest_date', label: 'Date', render: (r) => fmtDate(r.rest_date) },
              { key: 'kind', label: 'Nature', render: (r) => <Badge status={r.status} /> },
              { key: 'justification', label: 'Justification' },
              { key: 'actions', label: '', render: (r) => r.status === 'en_attente' ? (
                <div className="flex">
                  <button className="btn success sm" onClick={() => decide(r, 'approuve')}>Accepter</button>
                  <button className="btn danger sm" onClick={() => decide(r, 'refuse')}>Refuser</button>
                </div>
              ) : null }
            ]}
          />
        </Card>
      ) : (
        <Card title="Demandes d'absence" actions={<button className="btn" onClick={() => setAbsForm({ driverId: '', absenceDate: new Date().toISOString().slice(0, 10), reason: '' })}>+ Déclarer</button>}>
          <Table
            rows={absences.data || []}
            columns={[
              { key: 'driver', label: 'Chauffeur', render: (a) => `${a.matricule} ${a.last_name} ${a.first_name}` },
              { key: 'absence_date', label: 'Date', render: (a) => fmtDate(a.absence_date) },
              { key: 'reason', label: 'Motif' },
              { key: 'status', label: 'Statut', render: (a) => <Badge status={a.status === 'en_attente' ? 'en_attente' : (a.status === 'accepte' ? 'approuve' : 'refuse')} /> },
              { key: 'actions', label: '', render: (a) => a.status === 'en_attente' ? (
                <div className="flex">
                  <button className="btn success sm" onClick={() => decideAbsence(a, 'accepte')}>Accepter</button>
                  <button className="btn danger sm" onClick={() => decideAbsence(a, 'refuse')}>Refuser</button>
                </div>
              ) : null }
            ]}
          />
        </Card>
      )}

      {form && (
        <Modal title="Enregistrer un jour de repos" onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={saveRest}>Enregistrer</button></>}>
          <Field label="Chauffeur">
            <SelectSearch value={form.driverId} onChange={(v) => setForm({ ...form, driverId: v })}
              placeholder="Rechercher un chauffeur (matricule, nom)"
              options={[{ value: '', label: '—' }, ...drivers.map((d) => ({ value: d.id, label: `${d.matricule} — ${d.last_name} ${d.first_name}` }))]} />
          </Field>
          <div className="row">
            <Field label="Date"><input type="date" value={form.restDate} onChange={(e) => setForm({ ...form, restDate: e.target.value })} /></Field>
            <Field label="Nature">
              <SelectSearch value={form.kind} onChange={(v) => setForm({ ...form, kind: v })}
                placeholder="Rechercher une nature"
                options={[
                  { value: 'demande', label: 'Demande (à valider)' },
                  { value: 'prevu', label: 'Repos prévu' },
                ]} />
            </Field>
          </div>
          <Field label="Justification"><input value={form.justification || ''} onChange={(e) => setForm({ ...form, justification: e.target.value })} /></Field>
        </Modal>
      )}

      {absForm && (
        <Modal title="Déclarer une absence" onClose={() => setAbsForm(null)}
          footer={<><button className="btn secondary" onClick={() => setAbsForm(null)}>Annuler</button><button className="btn" onClick={saveAbsence}>Enregistrer</button></>}>
          <Field label="Chauffeur">
            <SelectSearch value={absForm.driverId} onChange={(v) => setAbsForm({ ...absForm, driverId: v })}
              placeholder="Rechercher un chauffeur (matricule, nom)"
              options={[{ value: '', label: '—' }, ...drivers.map((d) => ({ value: d.id, label: `${d.matricule} — ${d.last_name} ${d.first_name}` }))]} />
          </Field>
          <Field label="Date"><input type="date" value={absForm.absenceDate} onChange={(e) => setAbsForm({ ...absForm, absenceDate: e.target.value })} /></Field>
          <Field label="Motif"><textarea rows={2} value={absForm.reason} onChange={(e) => setAbsForm({ ...absForm, reason: e.target.value })} /></Field>
        </Modal>
      )}
    </div>
  );
}
