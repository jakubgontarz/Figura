/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Obrót i odbicie widoku (jak w Photoshopie: widok, nie dokument).
 *
 * Cały widok (płótna, nakładki) żyje w „scenie” (stage): osiowo wyrównanym prostokącie o środku w środku widoku. Scena jest
 * obracana/odbijana przez CSS (`transform: rotate(kąt) scaleX(±1)` wokół środka), więc cały dotychczasowy kod rysujący i
 * licząc współrzędne w układzie sceny działa bez zmian. Jedyne, co trzeba przeliczać, to wskaźnik myszy (ekran → scena)
 * i punkty wychodzące na zwykły DOM (scena → ekran). Przy kącie 0 i bez odbicia scena = widok i wszystko jest tożsame.
 *
 * Kolejność przekształceń: ekran = Obrót(kąt) · Odbicie · scena. Kąt dodatni = zgodnie z ruchem wskazówek zegara.
 */

export interface ViewRot {
  /** stopnie, zgodnie z ruchem wskazówek zegara; dowolna wartość (normalizowana do −180..180) */
  angle: number;
  /** odbicie poziome widoku (lustro) */
  flip: boolean;
}

export const IDENTITY_ROT: ViewRot = { angle: 0, flip: false };

export function normAngle(a: number): number {
  let r = ((a % 360) + 360) % 360;
  if (r > 180) r -= 360;
  // gładkie zaokrąglenie do 0,01°, żeby np. 359,999 nie zostawiało śladu obrotu
  r = Math.round(r * 100) / 100;
  return r === 0 ? 0 : r;
}

export function isIdentityRot(r: ViewRot | undefined | null): boolean {
  return !r || (!r.flip && normAngle(r.angle) === 0);
}

/** Rozmiar sceny: prostokąt osiowy opisany na widoku obróconym o −kąt (dla kąta 0 równy widokowi). */
export function stageSize(viewW: number, viewH: number, angle: number): { width: number; height: number } {
  const a = (normAngle(angle) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  if (s < 1e-9) return { width: viewW, height: viewH };
  if (c < 1e-9) return { width: viewH, height: viewW };
  return { width: Math.ceil(viewW * c + viewH * s - 1e-6), height: Math.ceil(viewW * s + viewH * c - 1e-6) };
}

/** Wektor ekranowy (px) → wektor w układzie sceny: Odbicie · Obrót(−kąt). */
export function screenToStageVec(dx: number, dy: number, r: ViewRot): { x: number; y: number } {
  const a = (normAngle(r.angle) * Math.PI) / 180;
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  const x = dx * cs + dy * sn;
  const y = -dx * sn + dy * cs;
  return { x: r.flip ? -x : x, y };
}

/** Wektor w układzie sceny → wektor ekranowy: Obrót(kąt) · Odbicie. */
export function stageToScreenVec(dx: number, dy: number, r: ViewRot): { x: number; y: number } {
  const a = (normAngle(r.angle) * Math.PI) / 180;
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  const fx = r.flip ? -dx : dx;
  return { x: fx * cs - dy * sn, y: fx * sn + dy * cs };
}
