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
    archivee: ['gray', 'ARCHIVÉE'],
  };
  const [color, label] = map[status] || ['gray', (status || '—').toUpperCase()];
  return <span className={'badge ' + color}>{label}</span>;
}

export function Modal({ title, onClose, children, footer }) {
  // La fenêtre reste ouverte au clic extérieur : elle ne se ferme qu'à
  // la validation ou à l'annulation volontaire (bouton × ou bouton annuler).
  return (
    <div className="modal-backdrop">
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
  const version = React.useRef(0);
  const load = React.useCallback(async (silent = false) => {
    const current = ++version.current;
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      if (current === version.current) setState({ loading: false, data, error: null });
    } catch (e) {
      if (current === version.current) setState(s => ({ loading: false, data: silent ? s.data : null, error: e }));
    }
  }, deps || []);
  React.useEffect(() => { load(); return () => { version.current++; }; }, [load]);
  return { ...state, reload: load, setState };
}

export function Status({ ok, children }) {
  if (ok) return <span className="badge green">✓ {children}</span>;
  return <span className="badge red">✗ {children}</span>;
}

// Champ de saisie avec recherche + suggestions automatiques.
// Permet de taper directement (matricule, nom,immatriculation, marque) tout en
// gardant une liste déroulante de suggestions. L'utilisateur sélectionne un
// élément de la liste (ou appuie sur Entrée/Échap pour conserver la saisie).
// Liste déroulante recherchable : recherche en tapant + sélection dans la liste.
// allowFree=true conserve la saisie libre (pour les valeurs autorisées librement).
export function SelectSearch({ value, onChange, options, placeholder, renderLabel, allowFree = false }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const boxRef = React.useRef(null);

  const labelOf = (o) => (renderLabel ? renderLabel(o) : (o.label ?? (o.value ?? o)));
  const valOf = (o) => (o.value !== undefined ? o.value : (o.id !== undefined ? o.id : o));

  const filtered = options.filter((o) => {
    if (!q.trim()) return true;
    return String(labelOf(o)).toLowerCase().includes(q.trim().toLowerCase());
  }).slice(0, 60);

  React.useEffect(() => {
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Libellé de la valeur sélectionnée.
  const selectedLabel = React.useMemo(() => {
    if (value === '' || value === null || value === undefined) return '';
    const found = options.find((o) => String(valOf(o)) === String(value));
    return found ? labelOf(found) : String(value);
  }, [value, options, renderLabel]);

  const pick = (o) => {
    onChange(valOf(o));
    setQ('');
    setOpen(false);
    setHi(0);
  };

  const onKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { setOpen(true); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && filtered[hi]) pick(filtered[hi]);
      else { setOpen(false); }
    } else if (e.key === 'Escape') { setOpen(false); }
  };

  return (
    <div className="autocomplete" ref={boxRef}>
      <input
        value={q !== '' ? q : selectedLabel}
        placeholder={placeholder}
        onChange={(e) => {
          setQ(e.target.value); setOpen(true); setHi(0);
          if (allowFree) onChange(e.target.value);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {open && filtered.length > 0 && (
        <ul className="ac-list">
          {filtered.map((o, i) => (
            <li key={valOf(o)} className={'ac-item ' + (i === hi ? 'sel' : '')}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}>
              {labelOf(o)}
            </li>
          ))}
        </ul>
      )}
      {open && filtered.length === 0 && allowFree && (
        <ul className="ac-list">
          <li className="ac-item muted">Aucune correspondance — saisie libre conservée</li>
        </ul>
      )}
    </div>
  );
}

export function Autocomplete({ value, onChange, onSelect, options, placeholder, renderLabel }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const boxRef = React.useRef(null);

  // Libellé de la valeur actuellement sélectionnée (id) — affichage lisible.
  const selectedLabel = React.useMemo(() => {
    if (value === '' || value === null || value === undefined) return '';
    const found = options.find((o) => String(o.id ?? o.value) === String(value));
    return found ? (renderLabel ? renderLabel(found) : (found.label || found)) : '';
  }, [value, options, renderLabel]);

  const filtered = options.filter((o) => {
    if (!q.trim()) return true;
    const hay = renderLabel ? renderLabel(o) : (o.label || o);
    return String(hay).toLowerCase().includes(q.trim().toLowerCase());
  }).slice(0, 50);

  React.useEffect(() => {
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const pick = (o) => {
    onSelect ? onSelect(o) : onChange(o.value !== undefined ? o.value : o);
    setQ('');
    setOpen(false);
    setHi(0);
  };

  const onKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { setOpen(true); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && filtered[hi]) pick(filtered[hi]);
      else { setOpen(false); }
    } else if (e.key === 'Escape') { setOpen(false); }
  };

  return (
    <div className="autocomplete" ref={boxRef}>
      <input
        value={q !== '' ? q : selectedLabel}
        placeholder={placeholder}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); onChange && onChange(e.target.value); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {open && filtered.length > 0 && (
        <ul className="ac-list">
          {filtered.map((o, i) => (
            <li
              key={o.id ?? i}
              className={'ac-item ' + (i === hi ? 'sel' : '')}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
            >
              {renderLabel ? renderLabel(o) : (o.label || o)}
            </li>
          ))}
        </ul>
      )}
      {open && filtered.length === 0 && q.trim() && (
        <ul className="ac-list">
          <li className="ac-item muted">Aucune correspondance — saisie libre conservée</li>
        </ul>
      )}
    </div>
  );
}
