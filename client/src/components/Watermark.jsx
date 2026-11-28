import React from 'react';

/**
 * Filigrane discret du logo officiel NTL, affiché en arrière-plan des interfaces
 * (web, tablette, mobile). Opacité très faible, ne gêne pas la lecture des
 * données. Appliqué via un overlay de plein écran positionné fixed.
 */
export default function Watermark() {
  return (
    <div className="ntl-watermark" aria-hidden="true">
      <div className="ntl-watermark-img" />
    </div>
  );
}
