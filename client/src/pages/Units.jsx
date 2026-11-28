import React, { useState } from 'react';
import { api } from '../api.js';
import { Card, Modal, Field, Table, useAsync } from '../components/ui.jsx';

const empty = { code: '', name: '', chefUnitName: '' };

export default function Units() {
  const list = useAsync(() => api('GET', '/units'), []);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');

  const save = async () => {
    try {
      if (form.id) await api('PUT', `/units/${form.id}`, form);
      else await api('POST', '/units', form);
      setMsg('Unité enregistrée'); setForm(null); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Unités" actions={<button className="btn" onClick={() => setForm({ ...empty })}>+ Ajouter</button>}>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'code', label: 'N° unité' },
            { key: 'name', label: 'Nom' },
            { key: 'chef_unit_name', label: "Chef d'unité", render: (u) => u.chef_unit_name || '—' },
            { key: 'driver_count', label: 'Chauffeurs' },
            { key: 'vehicle_count', label: 'Véhicules' },
            { key: 'actions', label: '', render: (u) => <button className="btn secondary sm" onClick={() => setForm({ ...u })}>Modifier</button> },
          ]}
        />
      </Card>
      {form && (
        <Modal title={form.id ? "Modifier l'unité" : 'Ajouter une unité'} onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          <Field label="Numéro d'unité (1→9+)"><input type="number" min="1" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Nom"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Nom du chef d'unité"><input value={form.chefUnitName || ''} onChange={(e) => setForm({ ...form, chefUnitName: e.target.value })} /></Field>
        </Modal>
      )}
    </div>
  );
}
