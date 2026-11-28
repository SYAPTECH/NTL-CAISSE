import React, { useState } from 'react';
import { api } from '../api.js';
import { Card, useAsync } from '../components/ui.jsx';

const LABELS = {
  company_name: "Nom de l'entreprise",
  developer_name: 'Developer / Éditeur',
  currency: 'Devise',
  country: 'Pays',
  city: 'Ville',
  address: 'Adresse',
  daily_report_hour: 'Heure du rapport quotidien',
  global_daily_target: 'Recette journalière globale (FCFA)',
};

export default function Settings() {
  const data = useAsync(() => api('GET', '/settings'), []);
  const [msg, setMsg] = useState('');

  const update = async (key, value) => {
    try {
      await api('PUT', `/settings/${key}`, { value });
      setMsg(`« ${LABELS[key] || key} » enregistré`);
      data.reload();
    } catch (e) { setMsg(e.message); }
  };

  const s = data.data || {};
  const entries = Object.entries(s);

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Paramètres de l'entreprise">
        <p className="muted">Valeurs utilisées sur les reçus, les rapports PDF et les exports. Tout changement est tracé dans le journal d'audit.</p>
        <div className="grid cols-2">
          {entries.map(([key, value]) => (
            <label className="field" key={key}>
              <span>{LABELS[key] || key}</span>
              <input
                defaultValue={value}
                onBlur={(e) => { if (e.target.value !== value) update(key, e.target.value); }}
              />
            </label>
          ))}
        </div>
        {entries.length === 0 && <div className="empty">Aucun paramètre</div>}
      </Card>
    </div>
  );
}
