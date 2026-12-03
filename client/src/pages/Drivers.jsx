import React, { useState } from 'react';
import { api, fmtDate } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

const emptyForm = { matricule: '', lastName: '', firstName: '', phone: '', unitId: '', vehicleId: '', entryDate: new Date().toISOString().slice(0, 10), dailyTargetAmount: '', observations: '', targetException: false };

export default function Drivers() {
  const { user } = useAuth();
  const isRestricted = user.role_code === 'caissier' || user.role_code === 'responsable_unite';
  const canManage = user.role_code !== 'caissier' && user.role_code !== 'pdg';
  const canCreate = user.role_code !== 'pdg' && user.permissions?.['drivers.create'] === true;
  const delegatedCreate = !['administrateur','direction','responsable_unite'].includes(user.role_code);
  const [units, setUnits] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const list = useAsync(() => api('GET', '/drivers'), []);
  const [filterUnit, setFilterUnit] = useState('');
  React.useEffect(() => {
    const refresh = () => { if (navigator.onLine && document.visibilityState === 'visible') list.reload(); };
    window.addEventListener('online', refresh); window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => { window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); window.clearInterval(timer); };
  }, [list.reload]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);
  const [officialAmount, setOfficialAmount] = useState(null);
  React.useEffect(() => { const refresh = () => api('GET', '/admin/montants').then(r => setOfficialAmount(r.montant?.amount ?? null)).catch(() => {}); refresh(); window.addEventListener('online', refresh); window.addEventListener('focus', refresh); return () => { window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); }; }, []);
  const [detail, setDetail] = useState(null);
  const [msg, setMsg] = useState('');
  const openDetail = async (d) => {
    try { setDetail(await api('GET', `/drivers/${d.id}`)); }
    catch (e) { setDetail(null); setMsg(e.message); }
  };

  React.useEffect(() => {
    Promise.all([api('GET', '/units'), api('GET', '/vehicles')]).then(([u, v]) => { setUnits(u); setVehicles(v); }).catch(() => {});
  }, []);

  const filtered = (list.data || []).filter((d) =>
    (!filterUnit || d.unit_id === Number(filterUnit)) &&
    (!q || [d.matricule, d.last_name, d.first_name, d.phone].join(' ').toLowerCase().includes(q.toLowerCase())));

  const save = async () => {
    try {
      const body = { ...form, unitId: form.unitId || null, vehicleId: form.vehicleId || null, dailyTargetAmount: Number(form.dailyTargetAmount) || 0 };
      if (form.id) {
        // Exception de montant : protégée des synchronisations générales.
        body.targetException = !!form.targetException;
        await api('PUT', `/drivers/${form.id}`, body);
      } else {
        await api('POST', '/drivers', body);
      }
      setMsg('Chauffeur enregistré'); setForm(null); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const toggleStatus = async (d) => {
    const action = d.status === 'actif' ? 'desactiver' : 'reactiver';
    await api('POST', `/drivers/${d.id}/${action}`);
    list.reload();
  };

  const [delTarget, setDelTarget] = useState(null);
  const doDelete = async () => {
    try {
      await api('DELETE', `/drivers/${delTarget.id}`);
      setMsg('Chauffeur supprimé (historique des versements conservé)');
      setDelTarget(null);
      list.reload();
    } catch (e) { setMsg(e.message); setDelTarget(null); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Chauffeurs" actions={canCreate ? <button className="btn" onClick={() => setForm({ ...emptyForm, unitId: isRestricted ? user.unit_id || '' : '', dailyTargetAmount: officialAmount ?? '' })}>+ Ajouter</button> : null}>
        <div className="toolbar">
          <SelectSearch value={filterUnit} onChange={(v) => setFilterUnit(v)} placeholder="Filtrer par unité"
            options={isRestricted
              ? units.map((u) => ({ value: u.id, label: u.name }))
              : [{ value: '', label: 'Toutes les unités' }, ...units.map((u) => ({ value: u.id, label: u.name }))]} />
          <input placeholder="Recherche (matricule, nom, téléphone)" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        </div>
        <Table
          rows={filtered}
          columns={[
            { key: 'matricule', label: 'Matricule' },
            { key: 'name', label: 'Nom', render: (d) => `${d.last_name} ${d.first_name}` },
            { key: 'phone', label: 'Téléphone' },
            { key: 'unit_name', label: 'Unité' },
            { key: 'vehicle', label: 'Véhicule', render: (d) => d.vehicle_registration || '—' },
            { key: 'entry_date', label: 'Entrée', render: (d) => fmtDate(d.entry_date) },
            { key: 'status', label: 'Statut', render: (d) => <Badge status={d.status === 'actif' ? 'actif' : 'inactif_'} /> },
            { key: 'actions', label: '', render: (d) => (
              <div className="flex">
                {user.permissions?.['history.view'] !== false && user.permissions?.['payments.view'] !== false && <button className="btn secondary sm" onClick={() => openDetail(d)}>Historique</button>}
                {canManage && user.permissions?.['drivers.update'] !== false && <button className="btn secondary sm" onClick={() => setForm({ ...d, unitId: d.unit_id || '', vehicleId: d.vehicle_id || '', dailyTargetAmount: d.daily_target_amount || '', targetException: !!d.target_exception })}>Modifier</button>}
                {canManage && user.permissions?.['drivers.update'] !== false && <button className="btn secondary sm" onClick={() => toggleStatus(d)}>{d.status === 'actif' ? 'Désactiver' : 'Réactiver'}</button>}
                {canManage && user.permissions?.['drivers.delete'] !== false && <button className="btn danger sm" onClick={() => setDelTarget(d)}>Supprimer</button>}
              </div>
            ) },
          ]}
        />
      </Card>

      {form && (
        <Modal title={form.id ? 'Modifier le chauffeur' : 'Ajouter un chauffeur'} onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          <Field label="Matricule"><input value={form.matricule} onChange={(e) => setForm({ ...form, matricule: e.target.value })} /></Field>
          <div className="row">
            <Field label="Nom"><input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></Field>
            <Field label="Prénom"><input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field label="Téléphone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Unité">
              <SelectSearch value={form.unitId} onChange={(v) => setForm({ ...form, unitId: v })}
                placeholder="Rechercher une unité"
                options={[{ value: '', label: '—' }, ...units.map((u) => ({ value: u.id, label: u.name }))]} />
            </Field>
          </div>
          <div className="row">
            {delegatedCreate && !form.id ? <p className="muted">La création seule ne permet pas d’affecter un véhicule.</p> : <Field label="Véhicule"><SelectSearch value={form.vehicleId} onChange={(v) => setForm({ ...form, vehicleId: v })}
              placeholder="Rechercher un véhicule (immatriculation, marque, modèle)"
              options={[{ value: '', label: '—' }, ...vehicles.map((v) => ({ value: v.id, label: `${v.registration} — ${v.brand} ${v.model}` }))]} /></Field>}
            <Field label="Recette journalière (FCFA)"><input type="number" readOnly={(delegatedCreate && !form.id) || (officialAmount != null && !form.targetException)} value={form.dailyTargetAmount} onChange={(e) => setForm({ ...form, dailyTargetAmount: e.target.value })} /></Field>
          </div>
          {form.id && (
            <label className="field" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0', fontSize: 13 }}>
              <input type="checkbox" checked={!!form.targetException}
                onChange={(e) => setForm({ ...form, targetException: e.target.checked, dailyTargetAmount: !e.target.checked && officialAmount != null ? officialAmount : form.dailyTargetAmount })} />
              <span>Montant exceptionnel — <b>protégé</b> des synchronisations générales (ne sera pas écrasé)</span>
            </label>
          )}
          <Field label="Date d'entrée"><input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} /></Field>
          <Field label="Observations"><textarea rows={2} value={form.observations || ''} onChange={(e) => setForm({ ...form, observations: e.target.value })} /></Field>
        </Modal>
      )}

      {detail && user.permissions?.['history.view'] !== false && user.permissions?.['payments.view'] !== false && (
        <Modal title={`Fiche ${detail.matricule} — ${detail.last_name} ${detail.first_name}`} onClose={() => setDetail(null)}>
          <h4 style={{ marginBottom: 8 }}>Affectations (historique complet)</h4>
          <Table rows={detail.assignments || []} columns={[
            { key: 'vehicle', label: 'Véhicule', render: (a) => a.registration },
            { key: 'period', label: 'Période', render: (a) => `${a.start_at} → ${a.end_at || 'en cours'}` },
            { key: 'note', label: 'Motif' },
            { key: 'done_by_name', label: 'Par' },
          ]} />
          <h4 className="mt">Versements (historique)</h4>
          <Table rows={(detail.payments || []).slice(0, 50)} columns={[
            { key: 'receipt_number', label: 'Reçu' },
            { key: 'date', label: 'Date', render: (p) => p.payment_date },
            { key: 'amount', label: 'Montant' },
            { key: 'status', label: 'Statut', render: (p) => <Badge status={p.status} /> },
          ]} />
        </Modal>
      )}

      {delTarget && (
        <Modal title="Supprimer le chauffeur" onClose={() => setDelTarget(null)}
          footer={<><button className="btn secondary" onClick={() => setDelTarget(null)}>Annuler</button><button className="btn danger" onClick={doDelete}>Supprimer</button></>}>
          <p>Confirmez la suppression du chauffeur <b>{delTarget.matricule} — {delTarget.last_name} {delTarget.first_name}</b>.</p>
          <p className="muted" style={{ fontSize: 13 }}>Suppression logique : le chauffeur disparaît des listes actives. Son historique de versements et d'affectations est conservé en base.</p>
        </Modal>
      )}
    </div>
  );
}
