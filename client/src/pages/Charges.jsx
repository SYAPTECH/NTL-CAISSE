import React, { useState } from 'react';
import { api, fmtMoney, fmtDateTime } from '../api.js';
import { Card, Table, Badge, Modal, Field } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function Charges() {
  const { user } = useAuth();
  const isAdmin = user.role_code === 'administrateur' || user.role_code === 'direction' || user.role_code === 'financier' || user.role_code === 'pdg';
  const canEdit = user.role_code !== 'pdg';
  const [charges, setCharges] = useState([]);
  const [agreges, setAgreges] = useState({ byCategory: [], byUnit: [], grandTotal: { total: 0, n: 0 } });
  const [filters, setFilters] = useState({ unitId: '', driverId: '', category: '', from: '', to: '' });
  const [msg, setMsg] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ paymentId: '', category: 'carburant', amount: '', observation: '' });

  const load = () => {
    const params = new URLSearchParams();
    if (filters.unitId) params.set('unitId', filters.unitId);
    if (filters.driverId) params.set('driverId', filters.driverId);
    if (filters.category) params.set('category', filters.category);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    const qs = params.toString();
    api('GET', `/charges${qs ? '?' + qs : ''}`).then((d) => setCharges(d.charges || [])).catch((e) => setMsg(e.message));
    api('GET', `/charges/agreges${qs ? '?' + qs : ''}`).then((d) => setAgreges(d)).catch(() => {});
  };

  React.useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!form.paymentId || !form.amount) { setMsg('Versement et montant obligatoires'); return; }
    try {
      await api('POST', '/charges', {
        paymentId: Number(form.paymentId),
        category: form.category,
        amount: Number(form.amount),
        observation: form.observation,
      });
      setMsg('Charge ajoutée');
      setModal(null);
      setForm({ paymentId: '', category: 'carburant', amount: '', observation: '' });
      load();
    } catch (e) { setMsg(e.message); }
  };

  const remove = async (id) => {
    if (!confirm('Supprimer cette charge ?')) return;
    try {
      await api('DELETE', `/charges/${id}`);
      setMsg('Charge supprimée');
      load();
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}

      <Card title="Charges sur versements" actions={
        <div className="flex">
          {canEdit && <button className="btn" onClick={() => setModal('form')}>Ajouter une charge</button>}
        </div>
      }>
        <p className="muted">Déduisez des charges du montant brut du versement. SOLDE NET = MONTANT BRUT − TOTAL DES CHARGES. Les charges ne peuvent être modifiées après validation définitive du versement.</p>

        <div className="toolbar">
          <Field label="Unité">
            <select value={filters.unitId} onChange={(e) => { setFilters({ ...filters, unitId: e.target.value }); }}>
              <option value="">Toutes</option>
            </select>
          </Field>
          <Field label="Catégorie">
            <select value={filters.category} onChange={(e) => { setFilters({ ...filters, category: e.target.value }); }}>
              <option value="">Toutes</option>
              <option value="carburant">Carburant</option>
              <option value="peage">Péage</option>
              <option value="police">Police</option>
              <option value="lavage">Lavage</option>
              <option value="reparation">Réparation</option>
              <option value="autre">Autre</option>
            </select>
          </Field>
          <Field label="Du">
            <input type="date" value={filters.from} onChange={(e) => { setFilters({ ...filters, from: e.target.value }); }} />
          </Field>
          <Field label="Au">
            <input type="date" value={filters.to} onChange={(e) => { setFilters({ ...filters, to: e.target.value }); }} />
          </Field>
        </div>

        <div className="grid cols-4">
          <div className="kpi"><div className="label">Total charges</div><div className="value">{fmtMoney(agreges.grandTotal?.total)}</div></div>
          <div className="kpi"><div className="label">Nombre de charges</div><div className="value">{agreges.grandTotal?.n || 0}</div></div>
        </div>

        <h4 className="mt">Répartition par catégorie</h4>
        <Table rows={agreges.byCategory || []} columns={[
          { key: 'category', label: 'Catégorie', render: (r) => r.category },
          { key: 'n', label: 'Nombre' },
          { key: 'total', label: 'Total', render: (r) => fmtMoney(r.total) },
        ]} empty="Aucune charge" />

        <h4 className="mt">Détail des charges</h4>
        <Table rows={charges} columns={[
          { key: 'receipt_number', label: 'Reçu' },
          { key: 'payment_date', label: 'Date', render: (r) => fmtDateTime(r.payment_date + ' ' + r.payment_time) },
          { key: 'driver', label: 'Chauffeur', render: (r) => `${r.driver_last_name} ${r.driver_first_name} (${r.driver_matricule})` },
          { key: 'vehicle', label: 'Véhicule', render: (r) => r.vehicle_registration ? `${r.vehicle_registration} — ${r.vehicle_brand}` : '—' },
          { key: 'category', label: 'Catégorie', render: (r) => <Badge status="blue">{r.category}</Badge> },
          { key: 'amount', label: 'Montant', render: (r) => fmtMoney(r.amount) },
          { key: 'created_by_name', label: 'Créé par' },
          canEdit ? { key: 'id', label: '', render: (r) => <button className="btn sm danger" onClick={() => remove(r.id)}>Sup</button> } : null,
        ].filter(Boolean)} empty="Aucune charge pour ces filtres" />

        <div className="flex mt">
          <a className="btn sm" href={`/api/charges/export/xlsx${qs ? '?' + qs : ''}`} target="_blank" rel="noreferrer">Export Excel</a>
          <a className="btn sm" href={`/api/charges/export/pdf${qs ? '?' + qs : ''}`} target="_blank" rel="noreferrer">Export PDF</a>
        </div>
      </Card>

      {modal === 'form' && (
        <Modal title="Ajouter une charge" onClose={() => setModal(null)}>
          <Field label="Versement (ID)">
            <input type="number" value={form.paymentId} onChange={(e) => setForm({ ...form, paymentId: e.target.value })} placeholder="ID du versement" />
          </Field>
          <Field label="Catégorie">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="carburant">Carburant</option>
              <option value="peage">Péage</option>
              <option value="police">Police</option>
              <option value="lavage">Lavage</option>
              <option value="reparation">Réparation</option>
              <option value="autre">Autre</option>
            </select>
          </Field>
          <Field label="Montant (FCFA)">
            <input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </Field>
          <Field label="Observation">
            <textarea value={form.observation} onChange={(e) => setForm({ ...form, observation: e.target.value })} />
          </Field>
          <div className="flex mt">
            <button className="btn" onClick={submit}>Enregistrer</button>
            <button className="btn ghost" onClick={() => setModal(null)}>Annuler</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
