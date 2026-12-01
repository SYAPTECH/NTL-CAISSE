import { useState, useEffect, useRef } from 'react';
import { Card, Table, Field, useAsync, Status } from '../components/ui';
import { api } from '../api';
import { useAuth } from '../App';

export default function AdminAmounts() {
  const { user } = useAuth();
  const isAdmin = user?.role_code === 'administrateur' || user?.role_code === 'direction';
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const draftVersion = useRef(null);

  const { data: montant, reload: reloadMontant } = useAsync(async () => {
    const r = await api('GET', '/admin/montants');
    return r.montant || { id: 0, amount: 0, currency: 'FCFA', effective_at: null };
  }, []);

  useEffect(() => {
    const refresh = () => { if (navigator.onLine && document.visibilityState === 'visible') reloadMontant(); };
    window.addEventListener('online', refresh); window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => { window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); window.clearInterval(timer); };
  }, [reloadMontant]);

  const { data: histo, reload: reloadHisto } = useAsync(async () => {
    const r = await api('GET', '/admin/montants/historique');
    return r.historique || [];
  }, []);

  const save = async () => {
    setMsg(null);
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) { setMsg({ type: 'error', text: 'Montant invalide' }); return; }
    if (draftVersion.current === null) { setMsg({ type: 'error', text: 'Veuillez attendre la lecture du montant officiel.' }); return; }
    setBusy(true);
    try {
      const r = await api('PUT', '/admin/montants', { amount: amt, note, expectedVersion: draftVersion.current });
      setMsg({ type: 'success', text: `Montant modifié : ${r.oldAmount ?? '—'} FCFA → ${r.newAmount} FCFA. Appliqué à tous, dès maintenant.` });
      setAmount(''); setNote(''); draftVersion.current = null;
      reloadMontant(); reloadHisto();
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'Échec' });
      if (e.status === 409 || e.status === 428) { draftVersion.current = null; setAmount(''); reloadMontant(); }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Card title="💰 Montant de versement journalier — centralisé">
        <div className="muted" style={{ marginBottom: 16, fontSize: 13 }}>
          Montant officiel en FCFA, appliqué automatiquement à <b>tous</b> les chauffeurs et véhicules actifs.
          Modifiable par la Direction / l'Administrateur. L'historique des changements est conservé ; les
          versements déjà enregistrés ne sont jamais modifiés rétroactivement.
        </div>
        {montant && (
          <div className="stat-row">
            <div className="stat">
              <div className="stat-label">Montant actuel · version {montant.id}</div>
              <div className="stat-value">{montant.amount.toLocaleString('fr-FR')} <small>{montant.currency}</small></div>
            </div>
            <div className="stat">
              <div className="stat-label">En vigueur depuis</div>
              <div className="stat-value" style={{ fontSize: 18 }}>{montant.effective_at ? new Date(montant.effective_at + 'Z').toLocaleString('fr-FR') : '—'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Dernière modification</div>
              <div className="stat-value" style={{ fontSize: 18 }}>{montant.updated_by || '—'}</div>
            </div>
          </div>
        )}
        {isAdmin && (
          <div style={{ marginTop: 20, padding: 16, border: '1px dashed var(--border)', borderRadius: 10 }}>
            <h3 style={{ marginTop: 0, fontSize: 15 }}>Modifier le montant</h3>
            <Field label="Nouveau montant (FCFA)">
              <input className="input" type="number" min="1" step="100" placeholder="Ex: 35000"
                value={amount} onChange={(e) => { if (draftVersion.current === null && montant) draftVersion.current = montant.id; setAmount(e.target.value); }} />
            </Field>
            <Field label="Note (facultative)">
              <input className="input" placeholder="Raison du changement…"
                value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {msg && <div className="amount-message"><Status ok={msg.type === 'success'}>{msg.text}</Status></div>}
            <div style={{ marginTop: 12 }}>
              <button className="btn primary" disabled={busy || !amount} onClick={save}>
                {busy ? 'Enregistrement…' : 'Enregistrer le nouveau montant'}
              </button>
            </div>
          </div>
        )}
      </Card>

      <Card title="📜 Historique des modifications de montant">
        <Table
          rowKey={(r) => r.id}
          columns={[
            { key: 'old_amount', label: 'Ancien', render: (r) => r.old_amount != null ? `${r.old_amount.toLocaleString('fr-FR')} FCFA` : '—' },
            { key: 'new_amount', label: 'Nouveau', render: (r) => <b>{r.new_amount.toLocaleString('fr-FR')} FCFA</b> },
            { key: 'changed_at', label: 'Date', render: (r) => new Date(r.changed_at + 'Z').toLocaleString('fr-FR') },
            { key: 'changed_by', label: 'Auteur', render: (r) => r.changed_by || '—' },
            { key: 'note', label: 'Note', render: (r) => r.note || '—' },
          ]}
          rows={histo || []}
          empty="Aucun changement enregistré"
        />
      </Card>
    </div>
  );
}
