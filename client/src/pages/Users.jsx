import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync } from '../components/ui.jsx';

const empty = { username: '', password: '', fullName: '', email: '', role: 'caissier', unitId: '', mustChangePassword: false };

export default function Users() {
  const list = useAsync(() => api('GET', '/users'), []);
  const [roles, setRoles] = useState([]);
  const [units, setUnits] = useState([]);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    Promise.all([api('GET', '/users/roles'), api('GET', '/units')]).then(([r, u]) => { setRoles(r); setUnits(u); }).catch(() => {});
  }, []);

  const save = async () => {
    try {
      const body = { ...form, unitId: form.unitId || null };
      if (form.id) { delete body.password; delete body.username; await api('PUT', `/users/${form.id}`, body); }
      else await api('POST', '/users', body);
      setMsg('Utilisateur enregistré'); setForm(null); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const toggle = async (u) => {
    try {
      await api('PUT', `/users/${u.id}`, { isActive: !u.is_active });
      setMsg(u.is_active ? 'Compte désactivé' : 'Compte réactivé'); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  const resetPassword = async (u) => {
    const pwd = prompt(`Nouveau mot de passe pour ${u.full_name} (min 8 caractères) :`);
    if (!pwd) return;
    try { await api('POST', `/users/${u.id}/reset-password`, { newPassword: pwd }); setMsg('Mot de passe réinitialisé'); }
    catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Utilisateurs et rôles" actions={<button className="btn" onClick={() => setForm({ ...empty })}>+ Créer un compte</button>}>
        <Table
          rows={list.data || []}
          columns={[
            { key: 'username', label: 'Identifiant' },
            { key: 'full_name', label: 'Nom' },
            { key: 'role_code', label: 'Rôle', render: (u) => <Badge status="blue">{u.role_code.replace('_', ' ')}</Badge> },
            { key: 'unit_name', label: 'Unité' },
            { key: 'is_active', label: 'Statut', render: (u) => <Badge status={u.is_active ? 'actif' : 'inactif_'} /> },
            { key: 'last_login_at', label: 'Dernière connexion', render: (u) => fmtDateTime(u.last_login_at) },
            { key: 'actions', label: '', render: (u) => (
              <div className="flex">
                <button className="btn secondary sm" onClick={() => setForm({ ...u, unitId: u.unit_id || '', role: u.role_code, password: '' })}>Modifier</button>
                <button className="btn secondary sm" onClick={() => resetPassword(u)}>Réinit. mot de passe</button>
                <button className="btn secondary sm" onClick={() => toggle(u)}>{u.is_active ? 'Désactiver' : 'Réactiver'}</button>
              </div>
            ) },
          ]}
        />
      </Card>
      {form && (
        <Modal title={form.id ? "Modifier l'utilisateur" : 'Créer un compte'} onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          <div className="row">
            <Field label="Identifiant"><input value={form.username || ''} onChange={(e) => setForm({ ...form, username: e.target.value })} disabled={!!form.id} /></Field>
            <Field label="Nom complet"><input value={form.fullName || ''} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field label="Rôle">
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
              </select>
            </Field>
            <Field label="Unité">
              <select value={form.unitId || ''} onChange={(e) => setForm({ ...form, unitId: e.target.value })}>
                <option value="">—</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="row">
            <Field label="Email"><input value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            {!form.id && <Field label="Mot de passe (min 8 caractères)"><input type="password" value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>}
          </div>
        </Modal>
      )}
    </div>
  );
}
