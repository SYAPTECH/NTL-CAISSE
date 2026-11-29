import { useState } from 'react';
import { Card, Table, Field, Modal, useAsync } from '../components/ui';
import { api } from '../api';
import { useAuth } from '../App';

const TYPE_LABELS = { vehicle: 'Véhicule', driver: 'Chauffeur' };
const TYPE_ICONS = { vehicle: '🚚', driver: '👤' };

export default function AdminReplacements() {
  const { user } = useAuth();
  const isAdmin = user?.role_code === 'administrateur' || user?.role_code === 'direction';
  const [open, setOpen] = useState(false);

  const { data, loading, reload } = useAsync(async () => {
    const r = await api('GET', '/admin/remplacements');
    return r.remplacements || [];
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Card title="🔁 Historique des remplacements" actions={
        <button className="btn primary sm" onClick={() => setOpen(true)}>Nouveau remplacement</button>
      }>
        <div className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
          Remplacement d'un véhicule (accidenté/brûlé/vendu/hors service) ou d'un chauffeur (démission/licenciement/départ).
          Le numéro ancien est réattribué au remplaçant. L'historique comptable (versements, factures) de l'ancien
          titulaire est conservé intact.
        </div>
        <Table
          rowKey={(r) => r.id}
          columns={[
            { key: 'type', label: 'Type', render: (r) => `${TYPE_ICONS[r.type]} ${TYPE_LABELS[r.type]}` },
            { key: 'old_label', label: 'Ancien titulaire', render: (r) => r.old_label || `#${r.old_entity_id}` },
            { key: 'old_identifier', label: 'Ancien n°', render: (r) => <b>{r.old_identifier}</b> },
            { key: 'new_identifier', label: 'Nouveau n°', render: (r) => <b>{r.new_identifier}</b> },
            { key: 'reuse', label: 'Réutilisation', render: (r) => r.reuse_identifier ? 'Oui' : 'Non' },
            { key: 'motif', label: 'Motif', render: (r) => r.motif },
            { key: 'date_remplacement', label: 'Date', render: (r) => new Date(r.date_remplacement + 'Z').toLocaleString('fr-FR') },
          ]}
          rows={data || []}
          empty="Aucun remplacement enregistré"
        />
      </Card>
      <ReplacementModal open={open} onClose={() => setOpen(false)} onReload={reload} />
    </div>
  );
}

function ReplacementModal({ open, onClose, onReload }) {
  const [step, setStep] = useState('vehicle'); // vehicle | driver
  const [step2, setStep2] = useState('choose'); // choose | confirm
  const [form, setForm] = useState({
    oldEntityId: '', motif: '', newEntityId: '', reuse: true, newIdentifier: '',
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Chargement des entités actives pour choisir l'ancien et le nouveau.
  const oldList = useAsync(async () => {
    const type = step === 'vehicle' ? '/vehicles' : '/drivers';
    const r = await api('GET', type);
    return r || [];
  }, [open, step]);

  if (!open) return null;

  const reset = () => { setStep('vehicle'); setStep2('choose'); setForm({ oldEntityId: '', motif: '', newEntityId: '', reuse: true, newIdentifier: '' }); setResult(null); setError(''); };
  const close = () => { reset(); onClose(); };

  const submit = async () => {
    setError(''); setBusy(true);
    try {
      const body = { motif: form.motif, newEntityId: Number(form.newEntityId), reuseIdentifier: form.reuse, newIdentifier: form.newIdentifier || undefined };
      const path = step === 'vehicle'
        ? `/vehicles/${form.oldEntityId}/remplacement`
        : `/drivers/${form.oldEntityId}/remplacement`;
      const key = step === 'vehicle' ? 'reuseIdentifier' : 'reuseMatricule';
      body[key] = form.reuse;
      const r = await api('POST', path, body);
      setResult(r);
      onReload();
    } catch (e) {
      setError(e.message || 'Échec du remplacement');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="🔁 Nouveau remplacement" onClose={close} width={560}>
      {!result ? (
        step2 === 'confirm' ? (
          <div>
            <div className="card-alert" style={{ marginBottom: 12 }}>
              <strong>Confirmation du remplacement</strong>
              <p style={{ margin: '8px 0' }}>
                {step === 'vehicle' ? 'Véhicule' : 'Chauffeur'} <b>{form.oldEntityId}</b> sera retiré.
                {form.reuse ? ` Son numéro sera réattribué au remplaçant.` : ` Un nouveau numéro sera attribué.`}
              </p>
              <p className="muted" style={{ fontSize: 12 }}>Motif : {form.motif}. L'historique de l'ancien titulaire est conservé.</p>
            </div>
            {error && <div className="card-alert error" style={{ marginBottom: 12 }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn secondary" onClick={() => setStep2('choose')}>Annuler</button>
              <button className="btn primary" disabled={busy} onClick={submit}>{busy ? 'Traitement…' : 'Confirmer le remplacement'}</button>
            </div>
          </div>
        ) : (
          <div>
            <Field label="Type de remplacement">
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button className={'btn sm ' + (step === 'vehicle' ? 'primary' : 'secondary')} onClick={() => { setStep('vehicle'); setStep2('choose'); setForm((f) => ({ ...f, oldEntityId: '', newEntityId: '' })); }}>🚚 Véhicule</button>
                <button className={'btn sm ' + (step === 'driver' ? 'primary' : 'secondary')} onClick={() => { setStep('driver'); setStep2('choose'); setForm((f) => ({ ...f, oldEntityId: '', newEntityId: '' })); }}>👤 Chauffeur</button>
              </div>
            </Field>
            <Field label={`${step === 'vehicle' ? 'Véhicule à remplacer' : 'Chauffeur à remplacer'}`}>
              <select className="input" value={form.oldEntityId}
                onChange={(e) => setForm((f) => ({ ...f, oldEntityId: e.target.value, newEntityId: '' }))}>
                <option value="">Sélectionner…</option>
                {(oldList.data || []).filter((x) => !x.deleted_at).map((x) => (
                  <option key={x.id} value={x.id}>{step === 'vehicle' ? `${x.vehicle_identifier} — ${x.registration}` : `${x.matricule} — ${x.first_name} ${x.last_name}`}</option>
                ))}
              </select>
            </Field>
            <Field label="Motif du remplacement (obligatoire)">
              <textarea className="input" rows={2} placeholder="Accidenté, démission, licenciement, vendu…"
                value={form.motif} onChange={(e) => setForm((f) => ({ ...f, motif: e.target.value }))} />
            </Field>
            <Field label={`${step === 'vehicle' ? 'Véhicule remplaçant' : 'Chauffeur remplaçant'} (doit exister)`}>
              <select className="input" value={form.newEntityId}
                onChange={(e) => setForm((f) => ({ ...f, newEntityId: e.target.value, reuse: true }))}>
                <option value="">Sélectionner…</option>
                {(oldList.data || []).filter((x) => !x.deleted_at && x.id !== Number(form.oldEntityId)).map((x) => (
                  <option key={x.id} value={x.id}>{step === 'vehicle' ? `${x.vehicle_identifier} — ${x.registration}` : `${x.matricule} — ${x.first_name} ${x.last_name}`}</option>
                ))}
              </select>
            </Field>
            <Field label="Attribution du numéro">
              <label className="check"><input type="checkbox" checked={form.reuse} onChange={(e) => setForm((f) => ({ ...f, reuse: e.target.checked }))} /> Réutiliser le numéro de l'ancien titulaire</label>
              {!form.reuse && (
                <input className="input" style={{ marginTop: 8 }} placeholder="Nouveau numéro (ex: V007 / CH007)"
                  value={form.newIdentifier} onChange={(e) => setForm((f) => ({ ...f, newIdentifier: e.target.value }))} />
              )}
            </Field>
            {error && <div className="card-alert error" style={{ marginTop: 12 }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button className="btn secondary" onClick={close}>Annuler</button>
              <button className="btn primary" disabled={!form.oldEntityId || !form.motif || !form.newEntityId || (!form.reuse && !form.newIdentifier)}
                onClick={() => setStep2('confirm')}>Continuer →</button>
            </div>
          </div>
        )
      ) : (
        <div className="card-alert success">
          <strong>✅ Remplacement effectué</strong>
          <p style={{ margin: '8px 0' }}>
            {step === 'vehicle' ? 'Véhicule' : 'Chauffeur'} : ancien numéro <b>{result.old_identifier || result.old_matricule}</b>
            {' → '}nouveau numéro <b>{result.new_identifier || result.new_matricule}</b>.
          </p>
          <p className="muted" style={{ fontSize: 12 }}>L'historique de l'ancien titulaire est conservé.</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="btn primary" onClick={close}>Terminer</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
