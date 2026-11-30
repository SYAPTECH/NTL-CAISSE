import React, { useState } from 'react';
import { api, fmtMoney, fmtDateTime } from '../api.js';
import { Card, Table, Badge, Modal, Field } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function Exceptions() {
  const { user } = useAuth();
  const canCreate = ['responsable_unite', 'administrateur', 'direction', 'financier'].includes(user.role_code);
  const canCancel = ['administrateur', 'direction', 'financier'].includes(user.role_code);
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ driverId: '', vehicleId: '', replacementCashierId: '', reason: '' });

  const load = () => {
    api('GET', '/exceptions').then((d) => setRows(d.autorisations || [])).catch((e) => setMsg(e.message));
  };

  React.useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!form.driverId || !form.replacementCashierId || !form.reason) {
      setMsg('Chauffeur, caissier de remplacement et motif obligatoires');
      return;
    }
    try {
      await api('POST', '/exceptions', {
        driverId: Number(form.driverId),
        vehicleId: form.vehicleId ? Number(form.vehicleId) : null,
        replacementCashierId: Number(form.replacementCashierId),
        reason: form.reason,
      });
      setMsg('Autorisation exceptionnelle créée');
      setModal(null);
      setForm({ driverId: '', vehicleId: '', replacementCashierId: '', reason: '' });
      load();
    } catch (e) { setMsg(e.message); }
  };

  const cancel = async (id) => {
    if (!confirm('Annuler cette autorisation ?')) return;
    try {
      await api('POST', `/exceptions/${id}/annuler`);
      setMsg('Autorisation annulée');
      load();
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Autorisations de versement exceptionnel" actions={
        canCreate && <button className="btn" onClick={() => setModal('form')}>Nouvelle autorisation</button>
      }>
        <p className="muted">Permet à un caissier d'une autre unité d'encaisser pour un chauffeur/véhicule d'une unité différente. Autorisation du responsable d'origine requise, motif obligatoire, traçabilité complète, anti-doubles encaissements (une autorisation = un versement).</p>

        <Table rows={rows} columns={[
          { key: 'driver', label: 'Chauffeur', render: (r) => `${r.driver_last_name} ${r.driver_first_name} (${r.driver_matricule})` },
          { key: 'origin_unit_name', label: 'Unité d'origine' },
          { key: 'replacement_cashier_name', label: 'Caissier de remplacement' },
          { key: 'replacement_unit_name', label: 'Unité remplaçante' },
          { key: 'reason', label: 'Motif' },
          { key: 'status', label: 'Statut', render: (r) => <Badge status={r.status === 'active' ? 'green' : r.status === 'utilisee' ? 'blue' : 'grey'}>{r.status}</Badge> },
          { key: 'authorized_at', label: 'Date' },
          canCancel ? { key: 'id', label: '', render: (r) => r.status === 'active' ? <button className="btn sm danger" onClick={() => cancel(r.id)}>Annuler</button> : null } : null,
        ].filter(Boolean)} empty="Aucune autorisation" />
      </Card>

      {modal === 'form' && (
        <Modal title="Nouvelle autorisation exceptionnelle" onClose={() => setModal(null)}>
          <Field label="Chauffeur (ID)">
            <input type="number" value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })} />
          </Field>
          <Field label="Véhicule (ID, optionnel)">
            <input type="number" value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} />
          </Field>
          <Field label="Caissier de remplacement (ID)">
            <input type="number" value={form.replacementCashierId} onChange={(e) => setForm({ ...form, replacementCashierId: e.target.value })} />
          </Field>
          <Field label="Motif">
            <textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
          <div className="flex mt">
            <button className="btn" onClick={submit}>Créer</button>
            <button className="btn ghost" onClick={() => setModal(null)}>Annuler</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
