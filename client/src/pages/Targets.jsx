import React, { useState } from 'react';
import { api, fmtDate, fmtMoney } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';

export default function Targets() {
  const targets = useAsync(() => api('GET', '/targets'), []);
  const colls = useAsync(() => api('GET', `/targets/collections?date=${new Date().toISOString().slice(0, 10)}`), []);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const save = async () => {
    try {
      await api('POST', '/targets', {
        scopeType: form.scopeType,
        scopeId: form.scopeType === 'global' ? null : Number(form.scopeId),
        amount: Number(form.amount),
        effectiveDate: form.effectiveDate,
        endDate: form.endDate || null,
      });
      setMsg('Objectif enregistré — historique conservé'); setForm(null); targets.reload();
    } catch (e) { setMsg(e.message); }
  };

  const generate = async () => {
    try {
      const r = await api('POST', '/targets/collections/generate', { date });
      setMsg(`Échéances générées pour le ${date} (${r.generated} chauffeurs)`);
      colls.reload();
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Configuration des recettes journalières" actions={<button className="btn" onClick={() => setForm({ scopeType: 'driver', scopeId: '', amount: '', effectiveDate: new Date().toISOString().slice(0, 10), endDate: '' })}>+ Configurer</button>}>
        <p className="muted">Priorité : chauffeur &gt; véhicule &gt; global. Les anciennes configurations ne sont jamais écrasées rétroactivement.</p>
        <Table
          rows={targets.data || []}
          columns={[
            { key: 'scope', label: 'Périmètre', render: (t) => t.scope_type === 'global' ? 'Global' : `${t.scope_type === 'driver' ? 'Chauffeur' : 'Véhicule'} #${t.scope_id}` },
            { key: 'amount', label: 'Montant', render: (t) => fmtMoney(t.amount) },
            { key: 'effective_date', label: 'Effet', render: (t) => fmtDate(t.effective_date) + (t.end_date ? ' → ' + fmtDate(t.end_date) : '') },
            { key: 'is_active', label: 'Statut', render: (t) => <Badge status={t.is_active ? 'actif' : 'inactif_'} /> },
            { key: 'created_by_name', label: 'Par' },
            { key: 'actions', label: '', render: (t) => t.is_active ? <button className="btn secondary sm" onClick={() => api('POST', `/targets/${t.id}/deactivate`).then(() => targets.reload())}>Désactiver</button> : null },
          ]}
        />
      </Card>

      <Card title="Échéances journalières" actions={
        <div className="flex">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="btn" onClick={generate}>Générer / recalculer</button>
        </div>
      }>
        <Table
          rows={colls.data || []}
          columns={[
            { key: 'driver', label: 'Chauffeur', render: (c) => `${c.matricule} ${c.last_name} ${c.first_name}` },
            { key: 'vehicle', label: 'Véhicule', render: (c) => c.vehicle_registration || '—' },
            { key: 'unit_name', label: 'Unité' },
            { key: 'target_amount', label: 'Objectif', render: (c) => fmtMoney(c.target_amount) },
            { key: 'collected_amount', label: 'Encassé', render: (c) => fmtMoney(c.collected_amount) },
            { key: 'status', label: 'Statut', render: (c) => <Badge status={c.status} /> },
          ]}
        />
      </Card>

      {form && (
        <Modal title="Configurer une recette journalière" onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          <Field label="Périmètre">
            <SelectSearch value={form.scopeType} onChange={(v) => setForm({ ...form, scopeType: v })}
              placeholder="Rechercher un périmètre"
              options={[
                { value: 'driver', label: 'Chauffeur' },
                { value: 'vehicle', label: 'Véhicule' },
                { value: 'global', label: 'Global (tous)' },
              ]} />
          </Field>
          {form.scopeType !== 'global' && (
            <Field label="Identifiant (ID chauffeur ou véhicule)"><input type="number" value={form.scopeId} onChange={(e) => setForm({ ...form, scopeId: e.target.value })} /></Field>
          )}
          <div className="row">
            <Field label="Montant (FCFA)"><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label="Date d'entrée en vigueur"><input type="date" value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} /></Field>
          </div>
          <Field label="Date de fin (facultatif)"><input type="date" value={form.endDate || ''} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
        </Modal>
      )}
    </div>
  );
}
