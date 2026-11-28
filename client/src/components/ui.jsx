import React, { useState } from 'react';

export function Card({ title, children, actions, className = '' }) {
  return (
    <div className={'card ' + className}>
      {title && (
        <div className="flex between">
          <h2>{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

export function Badge({ status }) {
  const map = {
    valide: ['green', 'VALIDÉ'],
    enregistre: ['blue', 'ENREGISTRÉ'],
    valide_caissier: ['blue', '1ÈRE VALIDATION'],
    en_attente_validation: ['amber', 'EN ATTENTE'],
    rejete: ['red', 'REJETÉ'],
    annule: ['gray', 'ANNULÉ'],
    hors_ligne: ['gray', 'HORS LIEU'],
    attendu: ['gray', 'ATTENDU'],
    encaisse: ['green', 'ENCAISSÉ'],
    partiel: ['amber', 'PARTIEL'],
    excedent: ['blue', 'EXCÉDENT'],
    retard: ['red', 'RETARD'],
    inactif: ['gray', 'INACTIF'],
    approuve: ['green', 'APPROUVÉ'],
    en_attente: ['amber', 'EN ATTENTE'],
    refuse: ['red', 'REFUSÉ'],
    cloturee: ['green', 'CLÔTURÉE'],
    ecarte: ['red', 'ÉCARTE'],
    regularise: ['amber', 'RÉGULARISÉ'],
    en_service: ['green', 'EN SERVICE'],
    immobilise: ['red', 'IMMOBILISÉ'],
    maintenance: ['amber', 'MAINTENANCE'],
    hors_service: ['gray', 'HORS SERVICE'],
    actif: ['green', 'ACTIF'],
    inactif_: ['gray', 'INACTIF'],
    suspendu: ['red', 'SUSPENDU'],
    nouvelle: ['red', 'NOUVELLE'],
    consultee: ['blue', 'CONSULTÉE'],
    traitee: ['green', 'TRAITÉE'],
  };
  const [color, label] = map[status] || ['gray', (status || '—').toUpperCase()];
  return <span className={'badge ' + color}>{label}</span>;
}

export function Modal({ title, onClose, children, footer }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>{title}</h3>
          <button className="close" onClick={onClose}>×</button>
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Table({ columns, rows, empty = 'Aucune donnée', rowKey }) {
  if (!rows || !rows.length) return <div className="empty">{empty}</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey ? rowKey(r, i) : i}>
              {columns.map((c) => <td key={c.key}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function useAsync(fn, deps) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = React.useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      setState({ loading: false, data, error: null });
    } catch (e) {
      setState({ loading: false, data: null, error: e });
    }
  }, deps || []);
  React.useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setState };
}

export function Status({ ok, children }) {
  if (ok) return <span className="badge green">✓ {children}</span>;
  return <span className="badge red">✗ {children}</span>;
}
