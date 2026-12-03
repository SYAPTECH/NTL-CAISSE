import React, { useState } from 'react';
import { api } from '../api.js';
import { Card, Modal, Field, Table, Badge, useAsync, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

const emptyForm = { vehicleIdentifier: '', registration: '', brand: '', model: '', transmission: 'manuelle', type: 'camion', unitId: '', dailyTargetAmount: '', observations: '', status: 'en_service', mode: 'auto', targetException: false };

const TYPES = [
  { code: 'camion', label: 'Camion' },
  { code: 'pick-up', label: 'Pick-up' },
  { code: 'berline', label: 'Berline' },
  { code: 'camionnette', label: 'Camionnette' },
];

// Affiche le type de transmission avec une mise en forme lisible.
// Les véhicules anciens sans information fiable portent « Non renseigné ».
function transmissionLabel(t) {
  if (!t || t === 'Non renseigné' || t === 'non renseigné') return <span style={{ opacity: 0.6 }}>Non renseigné</span>;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function Vehicles() {
  const { user } = useAuth();
  const canManage = user.role_code !== 'caissier' && user.role_code !== 'pdg';
  const canCreate = user.role_code !== 'pdg' && user.permissions?.['vehicles.create'] === true;
  const isRestricted = user.role_code === 'caissier' || user.role_code === 'responsable_unite';
  const delegatedCreate = !['administrateur', 'direction', 'responsable_unite'].includes(user.role_code);
  const list = useAsync(() => api('GET', '/vehicles'), []);
  const [catalog, setCatalog] = useState({ marques_modeles: [], types: TYPES });
  const [units, setUnits] = useState([]);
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
  const openDetail = async (v) => {
    try { setDetail(await api('GET', `/vehicles/${v.id}`)); }
    catch (e) { setDetail(null); setMsg(e.message); }
  };

  React.useEffect(() => {
    Promise.all([api('GET', '/vehicles/modeles'), api('GET', '/units')])
      .then(([c, u]) => { setCatalog(c); setUnits(u); })
      .catch(() => {});
  }, []);

  const filtered = (list.data || []).filter((v) => !q || [v.registration, v.vehicle_identifier, v.brand, v.model].join(' ').toLowerCase().includes(q.toLowerCase()));

  const save = async () => {
    try {
      // Mode ajout automatique : le système attribue le numéro (V001, V002…).
      // Mode ajout manuel : l'identifiant saisi est vérifié (anti-doublon côté
      // serveur + message explicatif).
      const body = {
        registration: form.registration,
        brand: form.brand,
        model: form.model,
        transmission: form.transmission,
        type: form.type,
        unitId: form.unitId || null,
        dailyTargetAmount: Number(form.dailyTargetAmount) || 0,
        observations: form.observations || '',
        status: form.status,
      };
      if (form.id) {
        // Modification : l'identifiant n'est jamais modifié (règle de numérotation).
        // targetException : gestion de l'exception de montant.
        body.targetException = !!form.targetException;
        await api('PUT', `/vehicles/${form.id}`, body);
      } else {
        if (form.mode === 'manuel' && !String(form.vehicleIdentifier || '').trim()) {
          throw new Error('En mode ajout manuel, veuillez saisir un numéro de véhicule');
        }
        // Mode auto : ne pas transmettre l'identifiant → attribution automatique.
        if (form.mode === 'auto') delete body.vehicleIdentifier;
        else body.vehicleIdentifier = form.vehicleIdentifier;
        await api('POST', '/vehicles', body);
      }
      setMsg('Véhicule enregistré'); setForm(null); list.reload();
    } catch (e) { setMsg(e.message); }
  };

  // Vérification immédiate de disponibilité d'un identifiant (mode manuel).
  const [idCheck, setIdCheck] = useState(null);
  const checkIdentifier = async (val) => {
    const id = String(val || '').trim();
    if (!id) { setIdCheck(null); return; }
    try {
      const r = await api('GET', `/vehicles/check-identifier?identifier=${encodeURIComponent(id)}`);
      setIdCheck(r);
    } catch (e) { setIdCheck({ available: false, error: e.message }); }
  };

  const applySuggestion = (s) => {
    setForm((f) => ({ ...f, brand: s.marque, model: s.modele }));
  };

  const [renumber, setRenumber] = useState(null);
  const [availableNumbers, setAvailableNumbers] = useState([]);
  const [numberForm, setNumberForm] = useState({identifier:'',reason:'',confirm:''});
  const [numberError, setNumberError] = useState('');
  const [numberBusy, setNumberBusy] = useState(false);
  const numberLock = React.useRef(false);
  const openRenumber = async (v) => {
    setRenumber(v); setAvailableNumbers([]); setNumberForm({identifier:'',reason:'',confirm:''}); setNumberError('');
    try { const r = await api('GET','/admin/identifiants/disponibles?type=vehicle'); setAvailableNumbers((r.disponibles || []).filter(x=>/^V[0-9]{3,10}$/.test(x.identifier))); }
    catch(e) { setNumberError(e.message); }
  };
  const applyNumber = async () => {
    if (numberLock.current) return;
    if (!numberForm.identifier || numberForm.reason.trim().length < 3 || numberForm.confirm !== 'CONFIRMER') { setNumberError('Choisissez un numéro, indiquez un motif et tapez CONFIRMER.'); return; }
    numberLock.current=true; setNumberBusy(true); setNumberError('');
    try {
      const r=await api('POST',`/vehicles/${renumber.id}/numero-disponible`,{identifier:numberForm.identifier,expectedIdentifier:renumber.vehicle_identifier,reason:numberForm.reason.trim(),confirm:numberForm.confirm});
      setMsg(`Numéro changé : ${r.old_identifier} → ${r.new_identifier}. Le véhicule et ses affectations sont conservés.`);setRenumber(null);list.reload();
    } catch(e) { setNumberError(e.message); }
    finally {numberLock.current=false;setNumberBusy(false);}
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
      <Card title="Parc automobile" actions={canCreate ? <button className="btn" onClick={() => setForm({ ...emptyForm, unitId: isRestricted ? user.unit_id || '' : '', dailyTargetAmount: officialAmount ?? '' })}>+ Ajouter</button> : null}>
        <div className="toolbar">
          <input placeholder="Recherche (immatriculation, marque, modèle)" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 340 }} />
        </div>
        <Table
          rows={filtered}
          columns={[
            { key: 'registration', label: 'Immatriculation' },
            { key: 'vehicle', label: 'Véhicule', render: (v) => `${v.brand} ${v.model} (${v.vehicle_identifier})` },
            { key: 'transmission', label: 'Transmission', render: (v) => transmissionLabel(v.transmission) },
            { key: 'type', label: 'Type', render: (v) => TYPES.find((t) => t.code === v.type)?.label || v.type },
            { key: 'unit_name', label: 'Unité' },
            { key: 'driver', label: 'Chauffeur', render: (v) => (v.driver_matricule ? `${v.driver_matricule} ${v.driver_last_name} ${v.driver_first_name}` : '—') },
            { key: 'status', label: 'Statut', render: (v) => <Badge status={v.status} /> },
            { key: 'actions', label: '', render: (v) => (
              <div className="flex">
                {user.permissions?.['history.view'] !== false && user.permissions?.['payments.view'] !== false && <button className="btn secondary sm" onClick={() => openDetail(v)}>Historique</button>}
                {canManage && user.permissions?.['vehicles.update'] !== false && <button className="btn secondary sm" onClick={() => setForm({ ...v, unitId: v.unit_id || '', dailyTargetAmount: v.daily_target_amount || '', targetException: !!v.target_exception })}>Modifier</button>}
                {user.role_code === 'administrateur' && user.permissions?.['vehicles.update'] !== false && <button className="btn secondary sm" onClick={() => openRenumber(v)}>Changer le numéro</button>}
                {canManage && user.permissions?.['vehicles.delete'] !== false && <button className="btn danger sm" onClick={() => setDelTarget(v)}>Supprimer</button>}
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

      {renumber && <Modal title="Attribuer un numéro disponible" onClose={() => {if(!numberBusy)setRenumber(null);}}
        footer={<><button className="btn secondary" disabled={numberBusy} onClick={() => setRenumber(null)}>Annuler</button><button className="btn" disabled={numberBusy} onClick={applyNumber}>Confirmer le changement</button></>}>
        <p><b>Véhicule :</b> {renumber.registration} — numéro actuel {renumber.vehicle_identifier}</p>
        <p className="muted">Le véhicule, son chauffeur, ses affectations et ses versements restent les mêmes. Son numéro actuel sera libéré. Les anciens enregistrements peuvent afficher le nouveau numéro.</p>
        <Field label="Numéro disponible"><select value={numberForm.identifier} onChange={e=>setNumberForm({...numberForm,identifier:e.target.value})}><option value="">Sélectionner…</option>{availableNumbers.map(x=><option key={x.identifier} value={x.identifier}>{x.identifier}</option>)}</select></Field>
        {!availableNumbers.length && <p className="muted">Aucun numéro disponible trouvé ou chargement en cours.</p>}
        <Field label="Motif obligatoire"><textarea maxLength={1000} value={numberForm.reason} onChange={e=>setNumberForm({...numberForm,reason:e.target.value})}/></Field>
        <Field label="Pour confirmer, tapez CONFIRMER"><input value={numberForm.confirm} onChange={e=>setNumberForm({...numberForm,confirm:e.target.value})}/></Field>
        {numberError && <div className="alert warn" role="alert">{numberError}</div>}
      </Modal>}
      {form && (
        <Modal title={form.id ? 'Modifier le véhicule' : 'Ajouter un véhicule'} onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          {!form.id && (
            <div className="card" style={{ padding: 12, marginBottom: 14, background: 'var(--bg-soft)' }}>
              <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>Choisissez la méthode d'attribution du numéro du véhicule :</div>
              <div className="flex wrap" style={{ gap: 8 }}>
                <button type="button" className={'btn sm ' + (form.mode === 'auto' ? '' : 'secondary')}
                  onClick={() => { setForm({ ...form, mode: 'auto', vehicleIdentifier: '' }); setIdCheck(null); }}>
                  🔧 Ajout automatique — numéro attribué par le système (V001, V002, …)
                </button>
                <button type="button" className={'btn sm ' + (form.mode === 'manuel' ? '' : 'secondary')}
                  onClick={() => setForm({ ...form, mode: 'manuel' })}>
                  ✍️ Ajout manuel — vous saisissez le numéro
                </button>
              </div>
            </div>
          )}
          <div className="row">
            <Field label="Identifiant">
              {form.id ? (
                <input value={form.vehicleIdentifier || ''} disabled />
              ) : form.mode === 'auto' ? (
                <input value="Attribué automatiquement (V001, V002, …)" disabled />
              ) : (
                <div>
                  <input value={form.vehicleIdentifier} onChange={(e) => {
                    setForm({ ...form, vehicleIdentifier: e.target.value });
                    checkIdentifier(e.target.value);
                  }} placeholder="Ex. V010" />
                  {idCheck && (idCheck.available ? (
                    <div className="muted" style={{ fontSize: 12, color: 'var(--green)' }}>✅ Numéro disponible — non attribué à un autre véhicule actif.</div>
                  ) : (
                    <div className="muted" style={{ fontSize: 12, color: 'var(--red)' }}>❌ {idCheck.error || 'Numéro déjà attribué'}</div>
                  ))}
                </div>
              )}
            </Field>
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
            <Field label="TYPE DE TRANSMISSION" required>
              <select value={form.transmission} onChange={(e) => setForm({ ...form, transmission: e.target.value })}>
                <option value="manuelle">Manuelle</option>
                <option value="automatique">Automatique</option>
              </select>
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
            <Field label="Recette journalière (FCFA)"><input type="number" readOnly={(delegatedCreate && !form.id) || (officialAmount != null && !form.targetException)} value={form.dailyTargetAmount} onChange={(e) => setForm({ ...form, dailyTargetAmount: e.target.value })} /></Field>
          </div>
          {delegatedCreate && !form.id && <p className="muted">Le montant officiel est appliqué automatiquement ; la création seule ne permet pas de le modifier.</p>}
          {form.id && (
            <label className="field" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0', fontSize: 13 }}>
              <input type="checkbox" checked={!!form.targetException}
                onChange={(e) => setForm({ ...form, targetException: e.target.checked, dailyTargetAmount: !e.target.checked && officialAmount != null ? officialAmount : form.dailyTargetAmount })} />
              <span>Montant exceptionnel — <b>protégé</b> des synchronisations générales (ne sera pas écrasé)</span>
            </label>
          )}
          <Field label="Observations"><textarea rows={2} value={form.observations || ''} onChange={(e) => setForm({ ...form, observations: e.target.value })} /></Field>
        </Modal>
      )}

      {detail && user.permissions?.['history.view'] !== false && user.permissions?.['payments.view'] !== false && (
        <Modal title={`Véhicule ${detail.registration} — historique d'affectations`} onClose={() => setDetail(null)}>
          <p style={{ margin: '0 0 12px' }}>
            <b>{detail.brand} {detail.model}</b> — Identifiant <b>{detail.vehicle_identifier}</b> —
            {' '}<b>TYPE DE TRANSMISSION :</b> {transmissionLabel(detail.transmission)}
          </p>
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
