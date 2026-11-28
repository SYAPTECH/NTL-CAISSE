import React, { useState, useEffect } from 'react';
import { api, apiDownload, fmtDateTime } from '../api.js';
import { Card, Field, Table, Badge, SelectSearch } from '../components/ui.jsx';

const emptyFilters = { date: '', dateFrom: '', dateTo: '', driverId: '', vehicleId: '', cashierId: '', unitId: '', method: '', status: '' };

export default function BulkDocs() {
  const [filters, setFilters] = useState(emptyFilters);
  const [format, setFormat] = useState('xlsx');
  const [jobs, setJobs] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [units, setUnits] = useState([]);
  const [caissiers, setCaissiers] = useState([]);
  const [msg, setMsg] = useState('');
  const [running, setRunning] = useState(false);

  useEffect(() => {
    Promise.all([api('GET', '/drivers'), api('GET', '/vehicles'), api('GET', '/units')])
      .then(([d, v, u]) => { setDrivers(d); setVehicles(v); setUnits(u); }).catch(() => {});
    api('GET', '/users?role=caissier').then((r) => setCaissiers(r)).catch(() => {});
    loadJobs();
  }, []);

  const loadJobs = async () => {
    try { setJobs(await api('GET', '/documents/jobs')); } catch (e) { /* ignore */ }
  };

  const launch = async () => {
    setRunning(true); setMsg('');
    try {
      const payload = { format, filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')) };
      const r = await api('POST', '/documents/batch', payload);
      setMsg(`Génération lancée — ${r.total} document(s) à produire. Suivi en cours.`);
      loadJobs();
      // Rafraîchit le suivi jusqu'à la fin.
      const poll = setInterval(loadJobs, 1500);
      setTimeout(() => clearInterval(poll), 60000);
    } catch (e) { setMsg(e.message); }
    setRunning(false);
  };

  const download = (job) => apiDownload(`/documents/jobs/${job.id}/download`, job.file_name);

  return (
    <div>
      {msg && <div className="card" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>{msg}</div>}
      <Card title="Génération massive de documents" actions={<button className="btn" onClick={launch} disabled={running}>{running ? 'Lancement…' : '⚙️ Lancer la génération'}</button>}>
        <p className="muted">Génère un très grand nombre de reçus de versement (Excel, PDF ou ZIP) en arrière-plan, sans bloquer l'application. Les filtres permettent de cibler une période, un chauffeur, un véhicule, un caissier, une unité ou un mode de paiement.</p>
        <div className="grid cols-2">
          <Field label="Format de sortie">
            <SelectSearch value={format} onChange={(v) => setFormat(v)}
              options={[
                { value: 'xlsx', label: 'Excel (.xlsx)' },
                { value: 'pdf', label: 'PDF (.pdf)' },
                { value: 'zip', label: 'ZIP (Excel + PDF)' },
              ]} />
          </Field>
        </div>
        <div className="row">
          <Field label="Date exacte"><input type="date" value={filters.date} onChange={(e) => setFilters({ ...filters, date: e.target.value })} /></Field>
          <Field label="Du"><input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} /></Field>
          <Field label="Au"><input type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} /></Field>
        </div>
        <div className="row">
          <Field label="Chauffeur"><SelectSearch value={filters.driverId} onChange={(v) => setFilters({ ...filters, driverId: v })}
            placeholder="Rechercher un chauffeur"
            options={[{ value: '', label: '—' }, ...drivers.map((d) => ({ value: d.id, label: `${d.matricule} — ${d.last_name} ${d.first_name}` }))]} /></Field>
          <Field label="Véhicule"><SelectSearch value={filters.vehicleId} onChange={(v) => setFilters({ ...filters, vehicleId: v })}
            placeholder="Rechercher un véhicule"
            options={[{ value: '', label: '—' }, ...vehicles.map((v) => ({ value: v.id, label: `${v.registration} — ${v.brand} ${v.model}` }))]} /></Field>
        </div>
        <div className="row">
          <Field label="Caissier"><SelectSearch value={filters.cashierId} onChange={(v) => setFilters({ ...filters, cashierId: v })}
            placeholder="Rechercher un caissier"
            options={[{ value: '', label: '—' }, ...caissiers.map((c) => ({ value: c.id, label: c.full_name }))]} /></Field>
          <Field label="Unité"><SelectSearch value={filters.unitId} onChange={(v) => setFilters({ ...filters, unitId: v })}
            placeholder="Rechercher une unité"
            options={[{ value: '', label: '—' }, ...units.map((u) => ({ value: u.id, label: u.name }))]} /></Field>
        </div>
        <div className="row">
          <Field label="Mode de paiement"><SelectSearch value={filters.method} onChange={(v) => setFilters({ ...filters, method: v })}
            placeholder="Tous les modes"
            options={[
              { value: '', label: 'Tous les modes' },
              { value: 'especes', label: 'Espèces' },
              { value: 'wave', label: 'Wave' },
              { value: 'orange_money', label: 'Orange Money' },
              { value: 'autre_mobile', label: 'Autre Mobile Money' },
            ]} /></Field>
          <Field label="Statut"><SelectSearch value={filters.status} onChange={(v) => setFilters({ ...filters, status: v })}
            placeholder="Tous les statuts"
            options={[
              { value: '', label: 'Tous les statuts' },
              { value: 'enregistre', label: 'Enregistrés' },
              { value: 'valide', label: 'Validés' },
              { value: 'en_attente_validation', label: 'En attente' },
              { value: 'rejete', label: 'Rejetés' },
            ]} /></Field>
        </div>
      </Card>

      <Card title="Suivi des générations" className="mt">
        <Table rows={jobs} columns={[
          { key: 'created_at', label: 'Date', render: (j) => fmtDateTime(j.created_at) },
          { key: 'format', label: 'Format', render: (j) => <span className="k">{j.format.toUpperCase()}</span> },
          { key: 'total', label: 'Total' },
          { key: 'processed', label: 'Traités' },
          { key: 'status', label: 'Statut', render: (j) => <Badge status={j.status === 'termine' ? 'actif' : j.status === 'echoue' ? 'rejete' : 'attente'} /> },
          { key: 'actions', label: '', render: (j) => (j.status === 'termine' ? <button className="btn secondary sm" onClick={() => download(j)}>⬇️ Télécharger</button> : <span className="muted">{j.status === 'en_cours' ? 'En cours…' : ''}</span>) },
        ]} />
      </Card>
    </div>
  );
}
