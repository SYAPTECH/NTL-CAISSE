import React, { useState } from 'react';
import { api, apiDownload, fmtMoney, fmtDateTime, fmtMethod } from '../api.js';
import { enqueueOfflinePayment, syncOfflineQueue, getQueueCount, getLegacyQueueCount, startAutoSync } from '../offline.js';
import { Card, Modal, Field, Table, Badge, useAsync, Autocomplete, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

const emptyForm = {
  driverId: '', vehicleId: '', paymentDate: new Date().toISOString().slice(0, 10),
  amount: '', method: 'especes', reference: '', note: '', isOffline: false,
};

export default function Payments() {
  const { user } = useAuth();
  const isCashier = user.role_code === 'caissier';
  const isFinance = user.role_code === 'financier' || user.role_code === 'direction' || user.role_code === 'administrateur';
  const isReadOnly = user.role_code === 'pdg';
  const [filters, setFilters] = useState({ date: new Date().toISOString().slice(0, 10), status: '', unitId: '' });
  const [stats, setStats] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(null);
  const [detail, setDetail] = useState(null);
  const [msg, setMsg] = useState('');
  const [reject, setReject] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [units, setUnits] = useState([]);

  React.useEffect(() => {
    Promise.all([api('GET', '/drivers'), api('GET', '/vehicles'), api('GET', '/units')])
      .then(([d, v, u]) => { setDrivers(d); setVehicles(v); setUnits(u); }).catch(() => {});
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const [s, list] = await Promise.all([
        user.permissions?.['dashboard.statistics'] === false ? Promise.resolve(null) : api('GET', `/payments/stats?date=${filters.date}`),
        api('GET', `/payments?date=${filters.date}&status=${filters.status}&unitId=${filters.unitId}`),
      ]);
      setStats(s); setRows(list);
    } catch (e) { setMsg(e.message); }
    setLoading(false);
  };
  React.useEffect(() => { load(); }, [filters.date, filters.status, filters.unitId]);

  const save = async () => {
    if (!form.driverId || Number.isNaN(Number(form.driverId))) {
      setMsg('Veuillez sélectionner un chauffeur dans les suggestions (ou saisir son matricule puis le choisir)');
      return;
    }
    if (form.vehicleId && Number.isNaN(Number(form.vehicleId))) {
      setMsg('Veuillez sélectionner un véhicule dans les suggestions (ou laisser vide)');
      return;
    }
    if (!Number.isFinite(Number(form.amount)) || Number(form.amount) <= 0) { setMsg('Le montant doit être strictement positif'); return; }
    const body = {
      driverId: Number(form.driverId),
      vehicleId: form.vehicleId ? Number(form.vehicleId) : null,
      paymentDate: form.paymentDate,
      amount: Number(form.amount),
      paymentMethod: form.method,
      transactionRef: form.reference,
      note: form.note,
    };
    try {
      if (form.isOffline) {
        if (!isCashier) throw new Error('La saisie hors ligne est réservée aux caissiers');
        const ref = await enqueueOfflinePayment(user.id, {
          ...body,
          payment_date: body.paymentDate,
          payment_time: new Date().toTimeString().slice(0, 8),
          driver_id: body.driverId,
          vehicle_id: body.vehicleId,
          unit_id: null,
          amount: body.amount,
          payment_method: body.paymentMethod,
        });
        setMsg("Versement saisi hors ligne (ref " + ref + ") — synchronisation au retour d'Internet");
        setForm(null);
      } else {
        await api('POST', '/payments', body);
        setMsg('Versement enregistre — 1ere validation necessaire');
        setForm(null);
      }
      if (!form.isOffline) load();
    } catch (e) { setMsg(e.message); }
  };

  // Les erreurs de synchronisation restent visibles et la file est conservée.
  const reportSync = (r) => {
    if (r.error) setMsg('Synchronisation impossible : ' + r.error + ' — opérations conservées sur cet appareil.');
    else if (r.results?.some(x => !x.ok)) setMsg('Certaines opérations restent en attente : ' + r.results.filter(x => !x.ok).map(x => x.error).join(' ; '));
    else if (r.synced > 0) { setMsg('Synchronisation confirmée par le serveur : ' + r.synced + ' opération(s).'); load(); }
  };
  React.useEffect(() => {
    if (!isCashier) return;
    return startAutoSync(user.id, reportSync);
  }, [user.id, isCashier]);
  let pendingCount = 0, legacyCount = 0, queueError = '';
  try { pendingCount = getQueueCount(user.id); legacyCount = getLegacyQueueCount(); }
  catch (e) { queueError = e.message; }

  const validate = async (p, step) => {
    try {
      await api('POST', `/payments/${p.id}/${step === 'caissier' ? 'first-validation' : 'final-validation'}`, {});
      setMsg(step === 'caissier' ? '1ère validation enregistrée — en attente de la validation financière' : 'Versement validé définitivement');
      setDetail(null); load();
    } catch (e) { setMsg(e.message); }
  };

  const doReject = async () => {
    if (!rejectReason.trim()) { setMsg('Le motif de rejet est obligatoire'); return; }
    try {
      await api('POST', `/payments/${reject.id}/reject`, { reason: rejectReason });
      setMsg('Versement rejeté — motif conservé'); setReject(null); setRejectReason(''); setDetail(null); load();
    } catch (e) { setMsg(e.message); }
  };

  const correct = async (p) => {
    const amount = prompt('Nouveau montant (FCFA) :', p.amount);
    if (!amount || Number(amount) <= 0) return;
    const note = prompt('Commentaire de correction (facultatif) :', '') || '';
    try {
      await api('PUT', `/payments/${p.id}/correct`, { amount: Number(amount), note });
      setMsg('Correction enregistrée — le versement repassera en double validation'); setDetail(null); load();
    } catch (e) { setMsg(e.message); }
  };

  const download = async (type) => {
    await apiDownload(`/payments/${detail.id}/receipt?format=${type}`, `receipt-${detail.receipt_number}.${type}`);
  };

  // Partage par e-mail : ouvre le client mail avec un texte préredigé + lien.
  const shareByEmail = () => {
    const subject = `Reçu de versement ${detail.receipt_number} — NTL GESTION CAISSE`;
    const body = [
      `Bonjour,`,
      ``,
      `Voici le reçu du versement n° ${detail.receipt_number} :`,
      `• Chauffeur : ${detail.driver_matricule} ${detail.driver_last_name} ${detail.driver_first_name}`,
      `• Véhicule : ${detail.vehicle_registration || '—'}`,
      `• Montant : ${fmtMoney(detail.amount)} (${(detail.payment_method || '').replace('_', ' ')})`,
      `• Date : ${fmtDateTime(detail.payment_date)}`,
      `• Statut : ${detail.status}`,
      ``,
      `Document disponible dans l'application NTL GESTION CAISSE (NDAW TRANSPORTS LOGISTIQUE).`,
      ``,
      `Cordialement,`,
      `NTL GESTION CAISSE`,
    ].join('\n');
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div>
      {(legacyCount > 0 || queueError) && <div className="alert warn">{queueError || `Ancienne file hors ligne sans propriétaire (${legacyCount}) conservée sur cet appareil ; contactez un administrateur avant toute réattribution.`}</div>}
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Versements des recettes" actions={
        <div className="flex">
          {pendingCount > 0 && (
            <button className="btn secondary sm" onClick={() => syncOfflineQueue(user.id).then(reportSync).catch((e) => reportSync({error:e.message}))}>
              ↻ Synchroniser hors ligne ({pendingCount})
            </button>
          )}
          {!isReadOnly && user.permissions?.['payments.create'] !== false && <button className="btn" onClick={() => setForm({ ...emptyForm })}>+ Enregistrer</button>}
          <button className="btn secondary" onClick={() => apiDownload(`/payments/export/xlsx?date=${filters.date}&status=${filters.status}&unitId=${filters.unitId}`, `versements-${filters.date}.xlsx`)}>📊 Export Excel</button>
        </div>
      }>
        <div className="toolbar">
          <input type="date" value={filters.date} onChange={(e) => setFilters({ ...filters, date: e.target.value })} />
          <SelectSearch value={filters.status} onChange={(v) => setFilters({ ...filters, status: v })}
            placeholder="Statut"
            options={[
              { value: '', label: 'Tous les statuts' },
              { value: 'enregistre', label: 'Enregistrés' },
              { value: 'valide_caissier', label: '1ère validation' },
              { value: 'en_attente_validation', label: 'En attente validation' },
              { value: 'valide', label: 'Validés' },
              { value: 'rejete', label: 'Rejetés' },
            ]} />
          <SelectSearch value={filters.unitId} onChange={(v) => setFilters({ ...filters, unitId: v })}
            placeholder="Unité"
            options={[{ value: '', label: 'Toutes les unités' }, ...units.map((u) => ({ value: u.id, label: u.name }))]} />
        </div>

        {stats && (
          <div className="grid cols-4 mt mb">
            <div className="kpi"><div className="label">Enregistrés</div><div className="value">{fmtMoney(stats.enregistre)}</div></div>
            <div className="kpi amber"><div className="label">En attente validation</div><div className="value">{fmtMoney(stats.en_attente)}</div></div>
            <div className="kpi green"><div className="label">Validés</div><div className="value">{fmtMoney(stats.valide)}</div></div>
            <div className="kpi red"><div className="label">Rejetés</div><div className="value">{fmtMoney(stats.rejete)}</div></div>
          </div>
        )}

        {loading ? <div className="empty">Chargement…</div> : (
          <Table
            rows={rows}
            columns={[
              { key: 'receipt_number', label: 'Reçu' },
              { key: 'entity', label: 'Chauffeur / Véhicule', render: (p) => `${p.driver_matricule} ${p.driver_last_name} ${p.driver_first_name}${p.vehicle_registration ? ' · ' + p.vehicle_registration : ''}` },
              { key: 'payment_date', label: 'Date', render: (p) => fmtDateTime(p.payment_date) },
              { key: 'amount', label: 'Montant', render: (p) => fmtMoney(p.amount) },
              { key: 'method', label: "Méthode de versement", render: (p) => <Badge status="blue">{fmtMethod(p.payment_method)}</Badge> },
              { key: 'status', label: 'Statut', render: (p) => <Badge status={p.status} /> },
              { key: 'actions', label: '', render: (p) => (
                <div className="flex">
                  <button className="btn secondary sm" onClick={() => setDetail(p)}>Détail</button>
                  {isCashier && user.permissions?.['payments.create'] !== false && p.status === 'enregistre' && <button className="btn success sm" onClick={() => validate(p, 'caissier')}>Valider caisse</button>}
                  {isFinance && user.permissions?.['payments.financial_validation'] !== false && p.status === 'en_attente_validation' && <button className="btn success sm" onClick={() => validate(p, 'finance')}>Valider définitif</button>}
                  {isFinance && user.permissions?.['payments.financial_validation'] !== false && (p.status === 'enregistre' || p.status === 'valide_caissier') && <button className="btn danger sm" onClick={() => setReject(p)}>Rejeter</button>}
                  {isCashier && user.permissions?.['payments.update'] !== false && p.status === 'rejete' && <button className="btn secondary sm" onClick={() => correct(p)}>Corriger</button>}
                </div>
              ) },
            ]}
          />
        )}
      </Card>

      {form && (
        <Modal title="Enregistrer un versement" onClose={() => setForm(null)}
          footer={<><button className="btn secondary" onClick={() => setForm(null)}>Annuler</button><button className="btn" onClick={save}>Enregistrer</button></>}>
          <p className="muted">Avant validation financière, le versement n'est pas comptabilisé définitivement. La double validation est obligatoire.</p>
          <Field label="Chauffeur (taper matricule ou nom, suggestions automatiques)">
            <Autocomplete
              value={form.driverId}
              placeholder="Ex. D-1001 ou Ndiaye"
              options={drivers}
              onChange={(v) => setForm({ ...form, driverId: v })}
              onSelect={(d) => setForm({ ...form, driverId: d.id, vehicleId: d.vehicle_id || form.vehicleId })}
              renderLabel={(d) => `${d.matricule} — ${d.last_name} ${d.first_name} (${d.unit_name || '—'})`}
            />
          </Field>
          <Field label="Véhicule (facultatif — immatriculation, marque, modèle)">
            <Autocomplete
              value={form.vehicleId}
              placeholder="Ex. A-123-B ou SUZUKI"
              options={vehicles}
              onChange={(v) => setForm({ ...form, vehicleId: v })}
              onSelect={(v) => setForm({ ...form, vehicleId: v.id })}
              renderLabel={(v) => `${v.registration} — ${v.brand} ${v.model}`}
            />
          </Field>
          <div className="row">
            <Field label="Date"><input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} /></Field>
            <Field label="Montant (FCFA)"><input type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field label="Méthode de versement">
              <SelectSearch value={form.method} onChange={(v) => setForm({ ...form, method: v })}
                placeholder="Méthode de versement"
                options={[
                  { value: 'especes', label: 'Espèces' },
                  { value: 'wave', label: 'Wave' },
                  { value: 'orange_money', label: 'Orange Money' },
                  { value: 'autre_mobile_money', label: 'Autre Mobile Money' },
                ]} />
            </Field>
            <Field label="Référence (facultatif)"><input value={form.reference || ''} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
          </div>
          <Field label="Commentaire"><input value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          {isCashier && <label className="checkbox"><input type="checkbox" checked={form.isOffline} onChange={(e) => setForm({ ...form, isOffline: e.target.checked })} /> Capturé hors ligne (non confirmé par le serveur ; synchronisation ultérieure)</label>}
        </Modal>
      )}

      {detail && (
        <Modal title={`Versement ${detail.receipt_number}`} onClose={() => setDetail(null)}
          footer={
            <div className="flex">
              <button className="btn secondary" onClick={() => download('pdf')}>Reçu PDF</button>
              <button className="btn secondary" onClick={() => download('xlsx')}>Reçu Excel</button>
              <button className="btn secondary" onClick={shareByEmail}>✉️ Partager par e-mail</button>
            </div>
          }>
          <div className="detail-grid">
            <div><b>Date :</b> {fmtDateTime(detail.payment_date)}</div>
            <div><b>Chauffeur :</b> {detail.driver_matricule} {detail.driver_last_name} {detail.driver_first_name}</div>
            <div><b>Véhicule :</b> {detail.vehicle_registration || '—'}</div>
            <div><b>Montant :</b> {fmtMoney(detail.amount)}</div>
            <div><b>Méthode de versement :</b> {fmtMethod(detail.payment_method)}</div>
            <div><b>Référence :</b> {detail.transaction_ref || '—'}</div>
            <div><b>Statut :</b> <Badge status={detail.status} /></div>
            <div><b>Note :</b> {detail.note || '—'}</div>
            {detail.reject_reason && <div><b>Motif de rejet :</b> {detail.reject_reason}</div>}
            <div><b>Enregistré par :</b> {detail.cashier_name}</div>
          </div>
          <h4 className="mt">Traçabilité</h4>
          <Table rows={detail.validations || []} columns={[
            { key: 'step', label: 'Étape' },
            { key: 'by', label: 'Par' },
            { key: 'at', label: 'Le', render: (v) => fmtDateTime(v.validated_at) },
            { key: 'note', label: 'Commentaire' },
          ]} />
        </Modal>
      )}

      {reject && (
        <Modal title={`Rejet du versement ${reject.receipt_number}`} onClose={() => { setReject(null); setRejectReason(''); }}
          footer={<><button className="btn secondary" onClick={() => { setReject(null); setRejectReason(''); }}>Annuler</button><button className="btn danger" onClick={doReject}>Rejeter</button></>}>
          <Field label="Motif de rejet (obligatoire)"><textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} autoFocus /></Field>
        </Modal>
      )}
    </div>
  );
}
