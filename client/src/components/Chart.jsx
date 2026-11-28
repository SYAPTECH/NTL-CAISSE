import React, { useState } from 'react';

// Graphique à barres interactif : tooltip au survol, hover actif, légende.
export default function BarChart({ title, data, money = true, height = 220 }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));

  return (
    <div className="chart-card">
      {title && <div className="chart-title">{title}</div>}
      <div className="bar-chart" style={{ height }}>
        {data.map((d, i) => {
          const pct = ((Number(d.value) || 0) / max) * 100;
          const isHover = hover === i;
          return (
            <div
              key={d.label + i}
              className="bar-col"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <div className="bar-track" style={{ height: '100%' }}>
                <div
                  className={'bar ' + (d.color || 'navy') + (isHover ? ' active' : '')}
                  style={{ height: `${pct}%` }}
                />
              </div>
              {isHover && (
                <div className="bar-tooltip">
                  <b>{d.label}</b><br />{money ? d.value : d.value}
                </div>
              )}
              <div className="bar-label" title={d.label}>{d.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Comparaison horizontale (barres horizontales) pour comparer caisses/chauffeurs etc.
export function HBar({ title, data, money = true, unit = '' }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  return (
    <div className="chart-card">
      {title && <div className="chart-title">{title}</div>}
      <div className="hbar-list">
        {data.map((d, i) => (
          <div
            key={d.label + i}
            className="hbar-row"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="hbar-label" title={d.label}>{d.label}</div>
            <div className="hbar-track">
              <div className={'hbar ' + (d.color || 'navy')} style={{ width: `${((Number(d.value) || 0) / max) * 100}%` }} />
              {hover === i && <span className="hbar-value">{money ? d.value : `${d.value}${unit}`}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
