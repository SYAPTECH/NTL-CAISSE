import React, { useState } from 'react';
import { api, fmtDateTime } from '../api.js';
import { useAuth } from '../App.jsx';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';

const empty = { username: '', password: '', fullName: '', email: '', role: 'caissier', unitId: '', numCaisse: '', mustChangePassword: true };

export default function Users() {
  const { user } = useAuth();
  const [permPanel, setPermPanel] = useState(null);
  const [permBusy, setPermBusy] = useState(false);
  const openPermissions = async (u) => { try { setPermPanel(await api('GET', `/users/${u.id}/permissions`)); } catch(e) { setMsg(e.message); } };
  const savePermissions = async () => {
    setPermBusy(true);
    try { await api('PUT', `/users/${permPanel.user.id}/permissions`, { permissions: Object.fromEntries(permPanel.permissions.map(p => [p.code, p.allowed])) }); setMsg('Autorisations enregistrées et appliquées'); setPermPanel(null); }
    catch(e) { setMsg(e.message); } finally { setPermBusy(false); }
  };
  const list = useAsync(() => api('GET', '/users'), []);
  const [roles, setRoles] = useState([]);
  const [units, setUnits] = useState([]);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');

  React.useEffect(() => {
    Promise.all([api('GET', '/users/roles'), api('GET', '/units')]).then(([r, u]) => { setRoles(r.roles || []); setUnits(u); }).catch(() => {});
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

  const [delTarget, setDelTarget] = useState(null);
  const doDelete = async () => {
    try {
      await api('DELETE', `/users/${delTarget.id}`);
      setMsg(`Compte « ${delTarget.full_name} » supprimé (historique conservé)`);
      setDelTarget(null);
      list.reload();
    } catch (e) { setMsg(e.message); setDelTarget(null); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Utilisateurs et rôles" actions={<button className="btn" onClick={() => setForm({ ...empty })}>+ Créer un compte</button>}>
        <Table
          rows={list.data || []}
          columns={[
            {
              key: 'full_name', label: 'Nom', render: (u) => (
                <div className="flex" style={{ gap: 8 }}>
                  {u.profile_photo ? (
                    <span className="avatar" style={{ backgroundImage: `url(${u.profile_photo})`, backgroundSize: 'cover', backgroundPosition: 'center', width: 28, height: 28, borderRadius: '50%', display: 'inline-block' }} />
                  ) : (
                    <span className="avatar" style={{ width: 28, height: 28 }}>{(u.full_name || 'U').slice(0, 1)}</span>
                  )}
                  <span>{u.full_name}</span>
                </div>
              )
            },
            { key: 'username', label: 'Identifiant' },
            { key: 'role_code', label: 'Rôle', render: (u) => <Badge status="blue">{u.role_code.replace('_', ' ')}</Badge> },
            { key: 'num_caisse', label: 'Num. caisse', render: (u) => u.num_caisse || '—' },
            { key: 'unit_name', label: 'Unité' },
            { key: 'is_active', label: 'Statut', render: (u) => <Badge status={u.is_active ? 'actif' : 'inactif_'} /> },
            { key: 'last_login_at', label: 'Dernière connexion', render: (u) => fmtDateTime(u.last_login_at) },
              { key: 'actions', label: '', render: (u) => (
                <div className="flex">
                  {user.username === 'admin' && user.role_code === 'administrateur' && <a className="btn secondary sm" href="/permissions">Autorisations</a>}
                  <button className="btn secondary sm" onClick={() => setForm({ ...u, unitId: u.unit_id || '', role: u.role_code, password: '', numCaisse: u.num_caisse || '' })}>Modifier</button>
                  <button className="btn secondary sm" onClick={() => resetPassword(u)}>Réinit. mot de passe</button>
                  <button className="btn secondary sm" onClick={() => toggle(u)}>{u.is_active ? 'Désactiver' : 'Réactiver'}</button>
                  <button className="btn danger sm" onClick={() => setDelTarget(u)}>Supprimer</button>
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
              <SelectSearch value={form.role} onChange={(v) => setForm({ ...form, role: v })}
                placeholder="Rechercher un rôle"
                options={roles.map((r) => ({ value: r.code, label: r.name }))} />
            </Field>
            <Field label="Unité">
              <SelectSearch value={form.unitId || ''} onChange={(v) => setForm({ ...form, unitId: v })}
                placeholder="Rechercher une unité"
                options={[{ value: '', label: '—' }, ...units.map((u) => ({ value: u.id, label: u.name }))]} />
            </Field>
          </div>
          <div className="row">
            <Field label="Email"><input value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Numéro de caisse (optionnel)"><input value={form.numCaisse || ''} onChange={(e) => setForm({ ...form, numCaisse: e.target.value })} placeholder="ex. Caisse 1" /></Field>
          </div>
          <div className="row">
            {!form.id && <Field label="Mot de passe (min 8 caractères)"><input type="password" value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>}
          </div>
          <p className="muted" style={{ fontSize: 12 }}>À la création, l'utilisateur doit réinitialiser son mot de passe à la première connexion.</p>
        </Modal>
      )}

      {permPanel && (
        <Modal title={`Autorisations — ${permPanel.user.full_name}`} onClose={() => setPermPanel(null)}
          footer={<><button className="btn secondary" onClick={() => setPermPanel(null)}>Fermer</button>{permPanel.user.role_code !== 'administrateur' && <button className="btn" disabled={permBusy} onClick={savePermissions}>Enregistrer</button>}</>}>
          <p>Rôle : <b>{permPanel.user.role_code}</b>. Les cases indisponibles restent interdites par le rôle. Les contrôles de caisse, d’unité et de double validation restent obligatoires.</p>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:10}}>
            {permPanel.permissions.map(p => <label key={p.code} style={{display:'flex',gap:8,alignItems:'start',opacity:p.locked||!p.roleAllowed?0.65:1}}>
              <input type="checkbox" checked={p.allowed} disabled={p.locked || !p.roleAllowed} onChange={e => setPermPanel(x => ({...x, permissions:x.permissions.map(q=>q.code===p.code?{...q,allowed:e.target.checked}:q)}))} />
              <span>{p.label}{!p.roleAllowed && !p.locked ? ' — interdit par le rôle' : ''}</span>
            </label>)}
          </div>
          <h3>Historique des modifications</h3>
          {permPanel.history.length === 0 ? <p className="muted">Aucune modification individuelle enregistrée.</p> : <div style={{maxHeight:180,overflow:'auto'}}>{permPanel.history.map(h=><p key={h.id}>{h.changed_at} · {h.actor} · {h.permission_code} : {h.new_allowed ? 'accordée' : 'retirée'}</p>)}</div>}
        </Modal>
      )}

      {delTarget && (
        <Modal title="Supprimer le compte" onClose={() => setDelTarget(null)}
          footer={<><button className="btn secondary" onClick={() => setDelTarget(null)}>Annuler</button><button className="btn danger" onClick={doDelete}>Supprimer</button></>}>
          <p>Confirmez la suppression du compte de <b>{delTarget.full_name}</b> ({delTarget.username}).</p>
          <p className="muted" style={{ fontSize: 13 }}>Suppression logique : le compte ne pourra plus se connecter et disparaît des listes. L'historique (audit, versements) est conservé.</p>
        </Modal>
      )}
    </div>
  );
}
