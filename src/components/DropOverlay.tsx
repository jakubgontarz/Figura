/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FileDown } from 'lucide-react';

/** Nakładka na całe okno, gdy użytkownik przeciąga pliki z dysku nad program. Nie przechwytuje myszy, więc upuszczenie trafia do okna. */
export const DropOverlay: React.FC = () => (
  <div className="fixed inset-0 z-[300] pointer-events-none flex items-center justify-center bg-[color:var(--h-1e1e1e,#1e1e1e)]/70" data-testid="drop-overlay">
    <div className="absolute inset-3 rounded border-2 border-dashed border-[color:var(--h-007acc,#007acc)]" />
    <div className="relative flex flex-col items-center gap-2 px-6 py-5 rounded border border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] text-center">
      <FileDown size={32} className="text-[color:var(--h-007acc,#007acc)]" />
      <div className="text-[14px] text-[color:var(--h-dddddd,#dddddd)]">Upuść pliki, aby je otworzyć</div>
      <div className="text-[11.5px] text-[color:var(--h-999999,#999999)] leading-snug">
        Pliki .ryc otworzą się w nowych zakładkach.
        <br />
        Przy obrazach (PNG, JPG, WebP, BMP, GIF) zapytam, co z nimi zrobić.
      </div>
    </div>
  </div>
);
