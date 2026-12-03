import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function Assignments() {
  const { user } = useAuth();
  const [deleting, setDeleting] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteLock = React.useRef(false);
  const list = useAsync(() => api('GET', '/assignments'), []);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    Promise.all([api('GET', '/drivers'), api('GET', '/vehicles')]).then(([d, v]) => { setDrivers(d); setVehicles(v); }).catch(() => {});
  }, []);

  const save = async () => {
    try {
      await api('POST', '/assignments', { vehicleId: Number(form.vehicleId), driverId: Number(form.driverId), note: form.note });
      setMsg('Affectation enregistrée — historique conservé'); setForm(null); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const close = async (a) => {
    try {
      const endAt = prompt("Date de fin de l'affectation (YYYY-MM-DD HH:MM:SS) :", new Date().toISOString().replace('T', ' ').slice(0, 19));
      if (!endAt) return;
      await api('POST', `/assignments/${a.id}/close`, { endAt });
      setMsg('Affectation clôturée'); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const remove = async () => {
    if (deleteLock.current) return;
    if (deleteReason.trim().length < 3 || confirmation !== 'SUPPRIMER') {
      setDeleteError('Indiquez un motif (au moins 3 caractères) et tapez SUPPRIMER.'); return;
    }
    deleteLock.current = true; setDeleteBusy(true); setDeleteError('');
    try {
      await api('DELETE', `/assignments/${deleting.id}`, {reason: deleteReason.trim(), confirm: confirmation, expected: {vehicleId: deleting.vehicle_id, driverId: deleting.driver_id, startAt: deleting.start_at, endAt: deleting.end_at}});
      setDeleting(null); setMsg('Affectation supprimée définitivement ; opération enregistrée dans le journal.'); list.reload();
    } catch (e) { setDeleteError(e.message); }
    finally { deleteLock.current = false; setDeleteBusy(false); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Affectations véhicule / chauffeur" actions={<button className="btn" onClick={() => setForm({ vehicleId: '', driverId: '', note: '' })}>+ Affecter</button>}>
        <p className="muted">Toute affectation est tracée. Un véhicule ne peut avoir deux affectations actives simultanées ; les remplacements clôturent l'affectation précédente sans perte d'historique.</p>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'vehicle', label: 'Véhicule', render: (a) => `${a.registration} (${a.vehicle_identifier})` },
            { key: 'driver', label: 'Chauffeur', render: (a) => `${a.matricule} ${a.last_name} ${a.first_name}` },
            { key: 'period', label: 'Période', render: (a) => <>{fmtDateTime(a.start_at)} → {a.end_at ? fmtDateTime(a.end_at) : <Badge status="actif" />}</> },
            { key: 'note', label: 'Motif' },
            { key: 'done_by_name', label: 'Effectué par' },
            { key: 'actions', label: '', render: (a) => <div className="flex">
              {!a.end_at && <button className="btn secondary sm" onClick={() => close(a)}>Clôturer</button>}
              {user.role_code === 'administrateur' && <button className="btn danger sm" onClick={() => { setDeleting(a); setDeleteReason(''); setConfirmation(''); setDeleteError(''); }}>Supprimer définitivement</button>}
            </div> },
          ]}
        />
      </Card>

      {deleting && <Modal title="Supprimer définitivement l’affectation" onClose={() => { if (!deleteBusy) setDeleting(null); }}
        footer={<><button className="btn secondary" disabled={deleteBusy} onClick={() => setDeleting(null)}>Annuler</button><button className="btn danger" disabled={deleteBusy} onClick={remove}>Confirmer la suppression définitive</button></>}>
        <p><b>Véhicule :</b> {deleting.registration} ({deleting.vehicle_identifier})<br/>
        <b>Chauffeur :</b> {deleting.matricule} {deleting.last_name} {deleting.first_name}<br/>
        <b>Période :</b> {fmtDateTime(deleting.start_at)} → {deleting.end_at ? fmtDateTime(deleting.end_at) : 'active'}</p>
        <p className="alert warn">Action irréversible. Pour une affectation active, le chauffeur et le véhicule seront détachés. Vérifiez d’abord que les caissiers n’ont aucun versement hors ligne en attente : le serveur ne peut pas les voir.</p>
        <Field label="Motif obligatoire"><textarea maxLength={1000} value={deleteReason} onChange={e => setDeleteReason(e.target.value)} /></Field>
        <Field label="Pour confirmer, tapez SUPPRIMER"><input value={confirmation} onChange={e => setConfirmation(e.target.value)} /></Field>
        {deleteError && <div className="alert warn" role="alert">{deleteError}</div>}
      </Modal>}
      {form && (
        <Modal title="Affectation d'un véhicule à un chauffeur" onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Affecter</button></>}>
          <Field label="Véhicule">
            <SelectSearch value={form.vehicleId} onChange={(v) => setForm({ ...form, vehicleId: v })}
              placeholder="Rechercher un véhicule (immatriculation, marque, modèle)"
              options={[{ value: '', label: '—' }, ...vehicles.map((v) => ({ value: v.id, label: `${v.registration} — ${v.brand} ${v.model} (${v.status})` }))]} />
          </Field>
          <Field label="Chauffeur">
            <SelectSearch value={form.driverId} onChange={(v) => {
              // Pré-suggérer automatiquement le véhicule du chauffeur si non encore choisi.
              const d = drivers.find((x) => String(x.id) === String(v));
              setForm({ ...form, driverId: v, vehicleId: d && d.vehicle_id && !form.vehicleId ? d.vehicle_id : form.vehicleId });
            }}
              placeholder="Rechercher un chauffeur (matricule, nom)"
              options={[{ value: '', label: '—' }, ...drivers.map((d) => ({ value: d.id, label: `${d.matricule} — ${d.last_name} ${d.first_name}` }))]} />
          </Field>
          <Field label="Motif (facultatif)"><input value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        </Modal>
      )}
    </div>
  );
}
