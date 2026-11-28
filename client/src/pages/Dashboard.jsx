import React from 'react';
import { api, fmtMoney } from '../api.js';
import { Card, useAsync, Badge } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const dash = useAsync(() => api('GET', '/dashboard'), []);
  const cashiers = useAsync(() => api('GET', '/dashboard/cashiers'), []);
  const units = useAsync(() => api('GET', '/dashboard/units'), []);
  const evolution = useAsync(() => api('GET', '/dashboard/evolution?days=29'), []);

  const f = dash.data?.financiers;
  const o = dash.data?.operatoires;

  return (
    <div>
      <Card title={`Tableau de bord — ${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}>
        <div className="grid cols-4">
          <div className="kpi"><div className="label">Recettes attendues</div><div className="value">{fmtMoney(f?.recettes_attendues)}</div></div>
          <div className="kpi"><div className="label">Recettes enregistrées</div><div className="value">{fmtMoney(f?.recettes_enregistrees)}</div></div>
          <div className="kpi green"><div className="label">Recettes validées</div><div className="value">{fmtMoney(f?.recettes_validees)}</div></div>
          <div className="kpi amber"><div className="label">En attente validation</div><div className="value">{fmtMoney(f?.recettes_en_attente)}</div></div>
        </div>
        <div className="grid cols-4 mt">
          <div className="kpi"><div className="label">Total espèces</div><div className="value">{fmtMoney(f?.total_especes)}</div></div>
          <div className="kpi"><div className="label">Total Wave</div><div className="value">{fmtMoney(f?.total_wave)}</div></div>
          <div className="kpi"><div className="label">Total Orange Money</div><div className="value">{fmtMoney(f?.total_orange)}</div></div>
          <div className="kpi"><div className="label">Reste à collecter</div><div className="value">{fmtMoney(f?.reste_a_collecter)}</div></div>
        </div>
        <div className="grid cols-4 mt">
          <div className="kpi"><div className="label">Chauffeurs actifs</div><div className="value">{o?.chauffeurs_actifs}</div></div>
          <div className="kpi"><div className="label">Véhicules actifs</div><div className="value">{o?.vehicules_actifs}</div></div>
          <div className="kpi"><div className="label">Chauffeurs à jour</div><div className="value">{o?.chauffeurs_a_jour}</div></div>
          <div className="kpi red"><div className="label">Chauffeurs en retard</div><div className="value">{o?.chauffeurs_retard}</div></div>
        </div>
        <div className="grid cols-4 mt">
          <div className="kpi"><div className="label">Versements du jour</div><div className="value">{o?.versements_jour}</div></div>
          <div className="kpi"><div className="label">Véhicules immobilisés</div><div className="value">{o?.vehicules_immobilises}</div></div>
          <div className="kpi"><div className="label">Demandes de repos</div><div className="value">{o?.demandes_repos}</div></div>
          <div className="kpi red"><div className="label">Caisses non clôturées</div><div className="value">{o?.caisses_ouvertes}</div></div>
        </div>
      </Card>

      <div className="grid cols-2">
        <Card title="Classement des caissiers">
          {cashiers.loading ? <div className="empty">Chargement…</div> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Caissier</th><th className="text-right">Validé</th><th className="text-right">En cours</th><th className="text-center">Nb</th></tr></thead>
              <tbody>
                {(cashiers.data || []).map((c) => (
                  <tr key={c.id}>
                    <td>{c.full_name}</td>
                    <td className="text-right">{fmtMoney(c.valide)}</td>
                    <td className="text-right">{fmtMoney(c.en_cours)}</td>
                    <td className="text-center">{c.nb_versements}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>

        <Card title="Comparaison des unités">
          {units.loading ? <div className="empty">Chargement…</div> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Unité</th><th className="text-center">Chauffeurs</th><th className="text-center">Véhicules</th><th className="text-right">Validé</th><th className="text-center">Taux</th></tr></thead>
              <tbody>
                {(units.data || []).map((u) => (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td className="text-center">{u.chauffeurs}</td>
                    <td className="text-center">{u.vehicules}</td>
                    <td className="text-right">{fmtMoney(u.valide)}</td>
                    <td className="text-center">{u.taux != null ? u.taux + '%' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>
      </div>

      <Card title="Évolution des recettes — 30 derniers jours">
        {evolution.loading ? <div className="empty">Chargement…</div> : (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 140, padding: '8px 4px 0' }}>
            {(evolution.data?.rows || []).map((r) => {
              const max = Math.max(1, ...(evolution.data?.rows || []).map((x) => x.valide));
              return (
                <div key={r.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                  <div style={{ width: '100%', maxWidth: 28, background: 'var(--navy)', borderRadius: '4px 4px 0 0', height: `${(r.valide / max) * 100}%`, minHeight: 2 }} title={`${r.date} : ${fmtMoney(r.valide)}`} />
                  <div style={{ fontSize: 8, color: 'var(--text-muted)', marginTop: 4 }}>{r.date.slice(5)}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
