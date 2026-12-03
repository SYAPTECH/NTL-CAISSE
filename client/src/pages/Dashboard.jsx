import React, { useState } from 'react';
import { api, fmtMoney } from '../api.js';
import { Card, useAsync, Badge, SelectSearch } from '../components/ui.jsx';
import { useAuth } from '../App.jsx';
import { useRefresh } from '../useRefresh.js';
import BarChart, { HBar } from '../components/Chart.jsx';

const COLORS = ['#0f2e4c', '#2f6fb0', '#3a9d6e', '#c98a2b', '#9b59b6', '#16a085', '#e67e22', '#34495e'];

export default function Dashboard() {
  const { user } = useAuth();
  const isPdg = user.role_code === 'pdg';
  const [range, setRange] = useState(29); // jours

  const dash = useAsync(() => api('GET', '/dashboard'), []);
  const cashiers = useAsync(() => api('GET', '/dashboard/cashiers'), []);
  const units = useAsync(() => api('GET', '/dashboard/units'), []);
  const vehicles = useAsync(() => api('GET', '/dashboard/vehicles'), []);
  const evolution = useAsync(() => api('GET', `/dashboard/evolution?days=${range}`), [range]);

  useRefresh(() => Promise.all([dash.reload(true), cashiers.reload(true), units.reload(true), vehicles.reload(true), evolution.reload(true)]));

  const f = dash.data?.financiers;
  const o = dash.data?.operatoires;

  const evRows = evolution.data?.rows || [];
  const barData = evRows.map((r, i) => ({ label: r.date.slice(5), value: r.valide, color: COLORS[i % COLORS.length] }));

  const cashierBars = (cashiers.data || []).slice(0, 12).map((c, i) => ({ label: c.full_name, value: c.valide, color: COLORS[i % COLORS.length] }));
  const unitBars = (units.data || []).map((u, i) => ({ label: u.name, value: u.valide, color: COLORS[i % COLORS.length] }));
  const vehicleBars = (vehicles.data || []).slice(0, 10).map((v, i) => ({ label: `${v.registration}`, value: v.valide, color: COLORS[i % COLORS.length] }));

  // KPI financiers
  const kpis = [
    { label: 'Recettes attendues', value: fmtMoney(f?.recettes_attendues) },
    { label: 'Recettes enregistrées', value: fmtMoney(f?.recettes_enregistrees) },
    { label: 'Recettes validées', value: fmtMoney(f?.recettes_validees), green: true },
    { label: 'En attente validation', value: fmtMoney(f?.recettes_en_attente), amber: true },
    { label: 'Total espèces', value: fmtMoney(f?.total_especes) },
    { label: 'Total Wave', value: fmtMoney(f?.total_wave) },
    { label: 'Total Orange Money', value: fmtMoney(f?.total_orange) },
    { label: 'Reste à collecter', value: fmtMoney(f?.reste_a_collecter) },
  ];

  return (
    <div>
      {(dash.error || cashiers.error || units.error || vehicles.error || evolution.error) && <div className="alert warn">Actualisation impossible : les données affichées peuvent ne pas être à jour.</div>}
      <Card title={`Tableau de bord — ${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        actions={
          <div className="flex">
            <label className="muted" style={{ fontSize: 13 }}>Période :</label>
            <SelectSearch value={range} onChange={(v) => setRange(Number(v))}
              placeholder="Période"
              options={[
                { value: 7, label: '7 jours' },
                { value: 14, label: '14 jours' },
                { value: 29, label: '29 jours' },
                { value: 59, label: '59 jours' },
              ]} />
          </div>
        }>
        {isPdg && <div className="pdg-banner" style={{ marginBottom: 12 }}>🔒 Supervision actualisée régulièrement — vue lecture seule.</div>}
        <div className="grid cols-4">
          {kpis.map((k) => (
            <div key={k.label} className={'kpi ' + (k.green ? 'green' : k.amber ? 'amber' : '')}>
              <div className="label">{k.label}</div>
              <div className="value">{k.value}</div>
            </div>
          ))}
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

      <Card title="Évolution des recettes validées" className="mb">
        <BarChart data={barData} money={false} />
        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
          Barre = recettes validées par jour (FCFA). Survolez pour les détails.
        </div>
      </Card>

      <div className="grid cols-2">
        <Card title="Comparaison des caissiers">
          {cashiers.loading ? <div className="empty">Chargement…</div> :
            <>
              <HBar data={cashierBars} money={false} unit=" FCFA" />
              <div className="table-wrap mt"><table>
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
            </>
          }
        </Card>

        <Card title="Comparaison des unités">
          {units.loading ? <div className="empty">Chargement…</div> : (
            <>
              <HBar data={unitBars} money={false} unit=" FCFA" />
              <div className="table-wrap mt"><table>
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
            </>
          )}
        </Card>
      </div>

      <Card title="Comparaison des véhicules" className="mt">
        {vehicles.loading ? <div className="empty">Chargement…</div> : (
          <>
            <HBar data={vehicleBars} money={false} unit=" FCFA" />
            <div className="table-wrap mt"><table>
              <thead><tr><th>Véhicule</th><th>Marque / modèle</th><th>Chauffeur</th><th className="text-right">Validé</th><th className="text-center">Taux</th><th>Statut</th></tr></thead>
              <tbody>
                {(vehicles.data || []).map((v) => (
                  <tr key={v.id}>
                    <td>{v.registration}</td>
                    <td>{v.brand} {v.model}</td>
                    <td>{v.driver_last_name ? `${v.driver_last_name} ${v.driver_first_name}` : '—'}</td>
                    <td className="text-right">{fmtMoney(v.valide)}</td>
                    <td className="text-center">{v.taux != null ? v.taux + '%' : '—'}</td>
                    <td><Badge status={v.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </>
        )}
      </Card>
    </div>
  );
}
