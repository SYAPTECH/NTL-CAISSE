import React, { useState } from 'react';
import { api } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

const emptyForm = { vehicleIdentifier: '', registration: '', brand: '', model: '', type: 'camion', unitId: '', dailyTargetAmount: '', observations: '', status: 'en_service' };

const TYPES = [
  { code: 'camion', label: 'Camion' },
  { code: 'pick-up', label: 'Pick-up' },
  { code: 'berline', label: 'Berline' },
  { code: 'camionnette', label: 'Camionnette' },
];

export default function Vehicles() {
  const { user } = useAuth();
  const canManage = user.role_code !== 'caissier' && user.role_code !== 'pdg';
  const list = useAsync(() => api('GET', '/vehicles'), []);
  const [catalog, setCatalog] = useState({ marques_modeles: [], types: TYPES });
  const [units, setUnits] = useState([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(null);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    Promise.all([api('GET', '/vehicles/modeles'), api('GET', '/units')])
      .then(([c, u]) => { setCatalog(c); setUnits(u); })
      .catch(() => {});
  }, []);

  const filtered = (list.data || []).filter((v) => !q || [v.registration, v.vehicle_identifier, v.brand, v.model].join(' ').toLowerCase().includes(q.toLowerCase()));

  const save = async () => {
    try {
      const body = { ...form, unitId: form.unitId || null, dailyTargetAmount: Number(form.dailyTargetAmount) || 0 };
      if (form.id) await api('PUT', `/vehicles/${form.id}`, body);
      else await api('POST', '/vehicles', body);
      setMsg('Véhicule enregistré'); setForm(null); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const applySuggestion = (s) => {
    setForm((f) => ({ ...f, brand: s.marque, model: s.modele }));
  };

  const [delTarget, setDelTarget] = useState(null);
  const doDelete = async () => {
    try {
      await api('DELETE', `/vehicles/${delTarget.id}`);
      setMsg('Véhicule supprimé (historique des versements conservé)');
      setDelTarget(null);
      list.reload();
    } catch (e) { setMsg(e.message); setDelTarget(null); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Parc automobile" actions={canManage ? <button className="btn" onClick={() => setForm({ ...emptyForm })}>+ Ajouter</button> : null}>
        <div className="toolbar">
          <input placeholder="Recherche (immatriculation, marque, modèle)" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 340 }} />
        </div>
        <Table
          rows={filtered}
          columns={[
            { key: 'registration', label: 'Immatriculation' },
            { key: 'vehicle', label: 'Véhicule', render: (v) => `${v.brand} ${v.model} (${v.vehicle_identifier})` },
            { key: 'type', label: 'Type', render: (v) => TYPES.find((t) => t.code === v.type)?.label || v.type },
            { key: 'unit_name', label: 'Unité' },
            { key: 'driver', label: 'Chauffeur', render: (v) => (v.driver_matricule ? `${v.driver_matricule} ${v.driver_last_name} ${v.driver_first_name}` : '—') },
            { key: 'status', label: 'Statut', render: (v) => <Badge status={v.status} /> },
            { key: 'actions', label: '', render: (v) => (
              <div className="flex">
                <button className="btn secondary sm" onClick={() => setDetail(v)}>Historique</button>
                {canManage && <button className="btn secondary sm" onClick={() => setForm({ ...v, unitId: v.unit_id || '', dailyTargetAmount: v.daily_target_amount || '' })}>Modifier</button>}
                {canManage && <button className="btn danger sm" onClick={() => setDelTarget(v)}>Supprimer</button>}
              </div>
            ) },
          ]}
        />
      </Card>

      <Card title="Référence marques / modèles" className="mt">
        <div className="flex wrap" style={{ gap: 8 }}>
          {catalog.marques_modeles.map((s) => (
            <button key={s.marque + s.modele} className="btn secondary sm" onClick={() => applySuggestion(s)}>
              {s.marque} {s.modele}
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
          Cliquez sur une référence pour l'appliquer. Vous pouvez aussi saisir librement une autre marque/modèle.
        </p>
      </Card>

      {form && (
        <Modal title={form.id ? 'Modifier le véhicule' : 'Ajouter un véhicule'} onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          <div className="row">
            <Field label="Identifiant"><input value={form.vehicleIdentifier} onChange={(e) => setForm({ ...form, vehicleIdentifier: e.target.value })} /></Field>
            <Field label="Immatriculation"><input value={form.registration} onChange={(e) => setForm({ ...form, registration: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field label="Marque (saisie libre)">
              <input list="marques-list" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="SUZUKI, TOYOTA, …" />
              <datalist id="marques-list">{catalog.marques_modeles.map((s) => <option key={s.marque} value={s.marque} />)}</datalist>
            </Field>
            <Field label="Modèle (saisie libre)">
              <input list="modeles-list" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="SPRESSO, VITZ, …" />
              <datalist id="modeles-list">{catalog.marques_modeles.map((s) => <option key={s.modele} value={s.modele} />)}</datalist>
            </Field>
          </div>
          <div className="row">
            <Field label="Type">
              <SelectSearch value={form.type} onChange={(v) => setForm({ ...form, type: v })}
                placeholder="Rechercher un type" options={TYPES.map((t) => ({ value: t.code, label: t.label }))} />
            </Field>
            <Field label="Unité">
              <SelectSearch value={form.unitId} onChange={(v) => setForm({ ...form, unitId: v })}
                placeholder="Rechercher une unité" options={units.map((u) => ({ value: u.id, label: u.name }))} />
            </Field>
          </div>
          <div className="row">
            <Field label="Statut">
              <SelectSearch value={form.status} onChange={(v) => setForm({ ...form, status: v })}
                placeholder="Rechercher un statut" options={[
                  { value: 'en_service', label: 'En service' },
                  { value: 'immobilise', label: 'Immobilisé' },
                  { value: 'maintenance', label: 'En maintenance' },
                  { value: 'hors_service', label: 'Hors service' },
                ]} />
            </Field>
            <Field label="Recette journalière (FCFA)"><input type="number" value={form.dailyTargetAmount} onChange={(e) => setForm({ ...form, dailyTargetAmount: e.target.value })} /></Field>
          </div>
          <Field label="Observations"><textarea rows={2} value={form.observations || ''} onChange={(e) => setForm({ ...form, observations: e.target.value })} /></Field>
        </Modal>
      )}

      {detail && (
        <Modal title={`Véhicule ${detail.registration} — historique d'affectations`} onClose={() => setDetail(null)}>
          <Table rows={detail.assignments || []} columns={[
            { key: 'driver', label: 'Chauffeur', render: (a) => `${a.matricule} ${a.last_name} ${a.first_name}` },
            { key: 'period', label: 'Période', render: (a) => `${a.start_at} → ${a.end_at || 'en cours'}` },
            { key: 'note', label: 'Motif' },
            { key: 'done_by_name', label: 'Par' },
          ]} />
          <h4 className="mt">Versements du véhicule</h4>
          <Table rows={(detail.payments || []).slice(0, 50)} columns={[
            { key: 'receipt_number', label: 'Reçu' },
            { key: 'date', label: 'Date', render: (p) => p.payment_date },
            { key: 'amount', label: 'Montant' },
            { key: 'status', label: 'Statut', render: (p) => <Badge status={p.status} /> },
          ]} />
        </Modal>
      )}

      {delTarget && (
        <Modal title="Supprimer le véhicule" onClose={() => setDelTarget(null)}
          footer={<><button className="btn secondary" onClick={() => setDelTarget(null)}>Annuler</button><button className="btn danger" onClick={doDelete}>Supprimer</button></>}>
          <p>Confirmez la suppression du véhicule <b>{delTarget.registration} — {delTarget.brand} {delTarget.model}</b>.</p>
          <p className="muted" style={{ fontSize: 13 }}>Suppression logique : le véhicule disparaît du parc actif. Son historique de versements et d'affectations est conservé en base.</p>
        </Modal>
      )}
    </div>
  );
}
