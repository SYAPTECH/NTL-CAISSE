import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Card } from '../components/ui.jsx';

// Préparation locale : les anciennes gardes de rôle ne sont pas toutes migrées.
export default function Permissions() {
  const [users,setUsers]=useState([]),[roles,setRoles]=useState([]),[query,setQuery]=useState('');
  const [mode,setMode]=useState('user'),[panel,setPanel]=useState(null),[original,setOriginal]=useState({});
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{Promise.all([api('GET','/users'),api('GET','/users/roles')]).then(([u,r])=>{setUsers(u);setRoles(r.roles||[])}).catch(e=>setMessage(e.message))},[]);
  const open=async(type,id)=>{try{
    const data=await api('GET',type==='user'?`/users/${id}/permissions`:`/users/roles/${id}/permissions`);
    setMode(type);setPanel(data);setOriginal(Object.fromEntries(data.permissions.map(p=>[p.code,p.allowed])));setMessage('');
  }catch(e){setMessage(e.message)}};
  const edit=(code,value)=>setPanel(x=>({...x,permissions:x.permissions.map(p=>p.code===code?{...p,allowed:value}:p)}));
  const all=(value)=>setPanel(x=>({...x,permissions:x.permissions.map(p=>p.locked?p:{...p,allowed:value})}));
  const save=async()=>{
    const changed=panel.permissions.filter(p=>!p.locked&&p.allowed!==original[p.code]);
    if(!changed.length){setMessage('Aucune modification.');return;}
    const removed=changed.filter(p=>!p.allowed).length;
    if(removed&&!window.confirm(`Retirer ${removed} autorisation(s) ? Les accès correspondants seront refusés.`))return;
    if(mode==='role'&&!window.confirm('Modifier le défaut de cette fonction ? Les personnalisations individuelles seront conservées.'))return;
    setBusy(true);try{
      const id=mode==='user'?panel.user.id:panel.role.id;
      const path=mode==='user'?`/users/${id}/permissions`:`/users/roles/${id}/permissions`;
      await api('PUT',path,{expectedRevision:panel.revision,permissions:Object.fromEntries(changed.map(p=>[p.code,p.allowed]))});
      await open(mode,id);setMessage('Modifications enregistrées.');
    }catch(e){setMessage(e.status===409 ? 'Les autorisations ont changé ailleurs. Rouvrez cette fiche pour vérifier avant d’enregistrer.' : e.message)}finally{setBusy(false)}
  };
  const filtered=users.filter(u=>[u.full_name,u.username,u.role_name,u.role_code].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase())));
  return <div>
    <Card title="Gestion des autorisations">
      <p>Choisissez un utilisateur ou une fonction. Les personnalisations individuelles priment sur les valeurs par fonction.</p>
      <p className="muted">Version de préparation : certains anciens contrôles de rôle et règles métier restent actifs ; un droit coché ne garantit pas encore l’accès à tous les modules.</p>
      {message&&<div role="status" className="card">{message}</div>}
      <label className="field"><span>Rechercher un utilisateur</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nom, identifiant ou fonction" /></label>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:8}}>
        {filtered.map(u=><button className="btn secondary" key={u.id} onClick={()=>open('user',u.id)}>{u.full_name} · {u.username} · {u.role_name||u.role_code}</button>)}
      </div>
      <h3>Gestion par fonction</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:8}}>{roles.map(r=><button className="btn secondary" key={r.id} onClick={()=>open('role',r.id)}>{r.name}</button>)}</div>
    </Card>
    {panel&&<Card title={mode==='user'?`Autorisations — ${panel.user.full_name}`:`Fonction — ${panel.role.name}`}>
      {mode==='role'&&<p>{panel.individualOverrides} personnalisation(s) individuelle(s) existante(s) seront conservées.</p>}
      {mode==='user'&&panel.user.username==='admin'&&<p>Les droits du compte principal sont protégés.</p>}
      <div className="flex"><button className="btn secondary" disabled={busy} onClick={()=>all(true)}>Tout autoriser</button><button className="btn secondary" disabled={busy} onClick={()=>all(false)}>Tout retirer</button></div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(250px,1fr))',gap:10,marginTop:16}}>
        {panel.permissions.map(p=><label key={p.code} style={{display:'flex',gap:8,alignItems:'start'}}><input type="checkbox" style={{width:18,height:18,flex:'0 0 18px',marginTop:2,scrollMarginTop:130}} checked={p.allowed} disabled={busy||p.locked} onChange={e=>edit(p.code,e.target.checked)}/><span>{p.label} — {p.allowed?'active':'inactive'}{p.customized?' · individuelle':mode==='user'?' · héritée':''}</span></label>)}
      </div>
      <div style={{marginTop:16}}><button className="btn" disabled={busy||panel.user?.username==='admin'} onClick={save}>Enregistrer les modifications</button></div>
      <h3>Historique</h3>{panel.history.length?<div style={{maxHeight:240,overflow:'auto'}}>{panel.history.map(h=><p key={h.id}>{h.changed_at} · {h.actor} · {h.permission_code} : {h.new_allowed?'accordée':'retirée'}</p>)}</div>:<p className="muted">Aucune modification enregistrée.</p>}
    </Card>}
  </div>;
}
