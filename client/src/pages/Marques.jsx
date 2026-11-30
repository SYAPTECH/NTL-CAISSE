import React, { useState } from 'react';
import { api } from '../api.js';
import { Card, Table, Modal, Field } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function Marques() {
  const { user } = useAuth();
  const canEdit = ['administrateur', 'direction', 'responsable_unite'].includes(user.role_code);
  const isAdmin = user.role_code === 'administrateur';
  const [marques, setMarques] = useState([]);
  const [modeles, setModeles] = useState([]);
  const [msg, setMsg] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: '' });

  const load = () => {
    api('GET', '/marques/marques').then((d) => setMarques(d.marques || [])).catch((e) => setMsg(e.message));
    api('GET', '/marques/modeles').then((d) => setModeles(d.modeles || [])).catch((e) => setMsg(e.message));
  };

  React.useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!form.name.trim()) { setMsg('Le nom est obligatoire'); return; }
    try {
      const path = modal === 'marque' ? '/marques/marques' : '/marques/modeles';
      await api('POST', path, { name: form.name.trim() });
      setMsg('Enregistré');
      setModal(null);
      setForm({ name: '' });
      load();
    } catch (e) { setMsg(e.message); }
  };

  const remove = async (kind, id) => {
    if (!confirm('Supprimer ?')) return;
    try {
      await api('DELETE', `/marques/${kind}/${id}`);
      setMsg('Supprimé');
      load();
    } catch (e) { setMsg(e.message); }
  };

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <p className="muted">Marques et modèles personnalisés pour l'option « Autre » lors de la création d'un véhicule. Ils sont persistés en base et réutilisables.</p>

      <div className="grid cols-2">
        <Card title="Marques personnalisées" actions={canEdit && <button className="btn sm" onClick={() => setModal('marque')}>Ajouter</button>}>
          <Table rows={marques} columns={[
            { key: 'name', label: 'Marque' },
            isAdmin ? { key: 'id', label: '', render: (r) => <button className="btn sm danger" onClick={() => remove('marques', r.id)}>Sup</button> } : null,
          ].filter(Boolean)} empty="Aucune marque personnalisée" />
        </Card>
        <Card title="Modèles personnalisés" actions={canEdit && <button className="btn sm" onClick={() => setModal('modele')}>Ajouter</button>}>
          <Table rows={modeles} columns={[
            { key: 'name', label: 'Modèle' },
            isAdmin ? { key: 'id', label: '', render: (r) => <button className="btn sm danger" onClick={() => remove('modeles', r.id)}>Sup</button> } : null,
          ].filter(Boolean)} empty="Aucun modèle personnalisé" />
        </Card>
      </div>

      {modal && (
        <Modal title={modal === 'marque' ? 'Nouvelle marque' : 'Nouveau modèle'} onClose={() => setModal(null)}>
          <Field label="Nom">
            <input value={form.name} onChange={(e) => setForm({ name: e.target.value })} />
          </Field>
          <div className="flex mt">
            <button className="btn" onClick={submit}>Enregistrer</button>
            <button className="btn ghost" onClick={() => setModal(null)}>Annuler</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
