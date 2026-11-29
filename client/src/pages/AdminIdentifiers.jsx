import { useState } from 'react';
import { Card, Badge, Table, Field, Modal, useAsync, Status } from '../components/ui';
import { api } from '../api';
import { useAuth } from '../App';

const TYPE_LABELS = { vehicle: 'Véhicule', driver: 'Chauffeur', unit: 'Unité' };
const TYPE_ICONS = { vehicle: '🚚', driver: '👤', unit: '🏢' };

export default function AdminIdentifiers() {
  const { user } = useAuth();
  const isAdmin = user?.role_code === 'administrateur' || user?.role_code === 'direction';
  const [filter, setFilter] = useState('');
  const [showDispo, setShowDispo] = useState(false);

  const { data, loading, reload } = useAsync(async () => {
    const r = await api('GET', '/admin/identifiants');
    return r.identifiants || [];
  }, []);

  const rows = (data || []).filter((i) => !filter || i.identifier.toLowerCase().includes(filter.toLowerCase()) || i.type.includes(filter.toLowerCase()));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Card title="🆔 Gestion centralisée des identifiants" actions={
        <button className="btn primary sm" onClick={() => setShowDispo(true)}>Identifiants disponibles</button>
      }>
        <div className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
          Liste exhaustive des identifiants émis (V001, CH001, UN1…). Un identifiant est soit <b>actif</b> (attribué
          à un titulaire), soit <b>disponible</b> (libéré après remplacement). Un même identifiant n'est jamais
          attribué simultanément à deux actifs.
        </div>
        <Field label="Recherche">
          <input className="input" placeholder="Rechercher identifiant…" value={filter}
            onChange={(e) => setFilter(e.target.value)} />
        </Field>
        <div style={{ marginTop: 12 }}>
          <Table
            rowKey={(r) => r.id}
            columns={[
              { key: 'type', label: 'Type', render: (r) => `${TYPE_ICONS[r.type] || ''} ${TYPE_LABELS[r.type] || r.type}` },
              { key: 'identifier', label: 'Identifiant', render: (r) => <b>{r.identifier}</b> },
              { key: 'status', label: 'Statut', render: (r) => <Badge status={r.status === 'actif' ? 'valide' : r.status === 'disponible' ? 'en_attente' : 'supprime'}>{r.status === 'actif' ? 'Actif' : 'Disponible'}</Badge> },
              { key: 'entity_label', label: 'Titulaire', render: (r) => r.entity_label || r.entity_id || '—' },
              { key: 'released_at', label: 'Libéré le', render: (r) => r.released_at ? new Date(r.released_at + 'Z').toLocaleString('fr-FR') : '—' },
            ]}
            rows={rows}
            empty="Aucun identifiant"
          />
        </div>
      </Card>
      <DisponiblesModal open={showDispo} onClose={() => setShowDispo(false)} onReload={reload} />
    </div>
  );
}

function DisponiblesModal({ open, onClose, onReload }) {
  const { data, loading } = useAsync(async () => {
    const r = await api('GET', '/admin/identifiants/disponibles');
    return r.disponibles || [];
  }, [open]);

  if (!open) return null;
  return (
    <Modal title="🔓 Identifiants disponibles — réattribution" onClose={onClose}>
      {loading ? <p>Chargement…</p> : (data || []).length === 0 ? (
        <p className="muted">Aucun identifiant disponible. Les numéros sont libérés après remplacement.</p>
      ) : (
        <Table
          rowKey={(r) => r.id}
          columns={[
            { key: 'type', label: 'Type', render: (r) => `${TYPE_ICONS[r.type]} ${TYPE_LABELS[r.type]}` },
            { key: 'identifier', label: 'Identifiant', render: (r) => <b>{r.identifier}</b> },
            { key: 'entity_label', label: 'Dernier titulaire', render: (r) => r.entity_label || '—' },
            { key: 'released_at', label: 'Libéré', render: (r) => r.released_at ? new Date(r.released_at + 'Z').toLocaleString('fr-FR') : '—' },
          ]}
          rows={data}
        />
      )}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button className="btn secondary" onClick={onClose}>Fermer</button>
        <button className="btn secondary" onClick={onReload}>Rafraîchir</button>
      </div>
    </Modal>
  );
}
