import React, { useState } from 'react';
import { api } from '../api.js';
import { Card, Modal, Table, useAsync } from '../components/ui.jsx';

export default function Roles() {
  const { data, reload } = useAsync(() => api('GET', '/users/roles'), []);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: '', name: '' });
  const [selected, setSelected] = useState(new Set());
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const roles = (data && data.roles) || [];
  const permissions = (data && data.permissions) || [];

  const toggle = (code) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  };

  const create = async (e) => {
    e.preventDefault();
    setMsg(''); setError('');
    if (!form.code.trim() || !form.name.trim()) { setError('Code et nom obligatoires.'); return; }
    try {
      await api('POST', '/users/roles', { code: form.code.trim(), name: form.name.trim(), permissions: [...selected] });
      setMsg(`Rôle « ${form.name} » créé avec ${selected.size} permission(s).`);
      setForm({ code: '', name: '' });
      setSelected(new Set());
      setCreating(false);
      reload();
    } catch (err) {
      setError(err.message || 'Échec de la création du rôle.');
    }
  };

  return (
    <div className="page">
      {msg && <div className="success-box">{msg}</div>}
      {error && <div className="error-box">{error}</div>}

      <Card title="Rôles existants" actions={<button className="btn sm" onClick={() => setCreating(true)}>+ Nouveau rôle</button>} className="mb">
        <Table
          columns={[
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Nom' },
            {
              key: 'permissions', label: 'Permissions', render: (r) =>
                <span>{(r.permissions || []).map((p) => p.code).join(', ') || '—'}</span>
            },
          ]}
          rows={roles}
          rowKey={(r) => r.id}
        />
      </Card>

      <Card title="Permissions disponibles">
        <div className="perm-grid">
          {permissions.map((p) => (
            <label className="perm-chip" key={p.id}>
              <input type="checkbox" checked={selected.has(p.code)} onChange={() => toggle(p.code)} />
              <span>{p.name} <small>({p.code})</small></span>
            </label>
          ))}
        </div>
      </Card>

      {creating && (
        <Modal title="Créer un rôle" onClose={() => setCreating(false)} footer={
          <>
            <button className="btn secondary" onClick={() => setCreating(false)}>Annuler</button>
            <button className="btn" onClick={create}>Créer</button>
          </>
        }>
          <label className="field">
            <span>Code du rôle</span>
            <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="ex. superviseur" />
          </label>
          <label className="field">
            <span>Nom du rôle</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="ex. Superviseur" />
          </label>
          <p className="muted" style={{ fontSize: 13 }}>
            Sélectionnez les permissions à accorder au rôle. La modification des permissions d'un rôle peut être ajoutée ultérieurement.
          </p>
        </Modal>
      )}
    </div>
  );
}
