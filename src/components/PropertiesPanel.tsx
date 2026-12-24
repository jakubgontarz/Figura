/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Select } from './Select.tsx';
import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Link2, Link2Off } from 'lucide-react';
import { LengthField, UnitLabel } from './Units.tsx';
import { ScrubField } from './ScrubField.tsx';

/** Opis zaznaczonego obiektu wektorowego przekazywany z widoku płótna do panelu (współrzędne w pikselach dokumentu). */
/** Dodatkowe wymiary kształtu zależne od jego rodzaju (wartości z ustawień figur). */
export interface ShapeExtras {
  shapeKind: string;
  cornerRadius: number;
  starPoints: number;
  starInnerRatio: number;
  polygonSides: number;
  arrowHeadWidth: number;
  arrowShaftThickness: number;
}

export type PropsDescriptor =
  | { kind: 'guide'; guides: { id: string; axis: 'h' | 'v'; pos: number }[]; selected: string | null }
  | { kind: 'box'; label: string; cx: number; cy: number; w: number; h: number; angle: number; shape?: ShapeExtras }
  | { kind: 'line'; p0: { x: number; y: number }; p1: { x: number; y: number } }
  | { kind: 'path'; box: { cx: number; cy: number; w: number; h: number; angle: number } | null; nodes: { x: number; y: number; hin: { x: number; y: number } | null; hout: { x: number; y: number } | null }[]; selected: number }
  | null;

export interface PropsApi {
  selectGuide: (id: string) => void;
  setGuidePos: (id: string, pos: number) => void;
  removeGuide: (id: string) => void;
  setShapeSetting: (patch: Partial<Omit<ShapeExtras, 'shapeKind'>>) => void;
  setBox: (next: { cx: number; cy: number; w: number; h: number; angle: number }) => void;
  setLinePoint: (index: 0 | 1, x: number, y: number) => void;
  selectNode: (index: number) => void;
  setNodePoint: (index: number, part: 'anchor' | 'hin' | 'hout', x: number, y: number) => void;
}

const BIG = 1e6;

const Row: React.FC<{ label: string; children: React.ReactNode; labelWidth?: number }> = ({ label, children, labelWidth = 34 }) => (
  <div className="flex items-center gap-1.5">
    <span style={{ width: labelWidth }} className="text-[10.5px] text-[color:var(--h-aaaaaa,#aaaaaa)] shrink-0">{label}</span>
    {children}
  </div>
);

const XY: React.FC<{ x: number; y: number; onChange: (x: number, y: number) => void; xl?: string; yl?: string }> = ({ x, y, onChange, xl = 'X', yl = 'Y' }) => (
  <div className="flex flex-col gap-1">
    <Row label={xl} labelWidth={14}>
      <LengthField valuePx={x} minPx={-BIG} maxPx={BIG} integerPx={false} onCommitPx={(v) => onChange(v, y)} />
      <UnitLabel />
    </Row>
    <Row label={yl} labelWidth={14}>
      <LengthField valuePx={y} minPx={-BIG} maxPx={BIG} integerPx={false} onCommitPx={(v) => onChange(x, v)} />
      <UnitLabel />
    </Row>
  </div>
);

const rot = (x: number, y: number, a: number) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });

const SliderRow: React.FC<{ label: string; title: string; value: number; min: number; max: number; onChange: (v: number) => void }> = ({ label, title, value, min, max, onChange }) => (
  <div className="flex items-center gap-1.5">
    <span className="w-[44px] text-[10.5px] text-[color:var(--h-aaaaaa,#aaaaaa)] shrink-0">{label}</span>
    <ScrubField value={Math.round(value * 100)} min={min} max={max} suffix="%" width={92} title={title} onChange={(v) => onChange(v / 100)} />
  </div>
);

/** Wymiary zależne od rodzaju kształtu: promień narożnika, ramiona i ostrość gwiazdy, boki wielokąta, grot i trzon strzałki. */
const ShapeExtrasEditor: React.FC<{ shape: ShapeExtras; api: PropsApi }> = ({ shape, api }) => {
  const k = shape.shapeKind;
  if (k === 'round-rect') {
    return (
      <Row label="Promień">
        <LengthField valuePx={shape.cornerRadius} minPx={0} maxPx={2000} integerPx={false} title="Promień zaokrąglenia narożników" onCommitPx={(v) => api.setShapeSetting({ cornerRadius: v })} />
        <UnitLabel />
      </Row>
    );
  }
  if (k === 'star') {
    return (
      <div className="flex flex-col gap-1.5" data-testid="props-shape-star">
        <Row label="Ramiona">
          <ScrubField value={shape.starPoints} min={3} max={32} width={92} onChange={(v) => api.setShapeSetting({ starPoints: v })} />
        </Row>
        <SliderRow label="Ostrość" title="Ostrość ramion gwiazdy" value={1 - shape.starInnerRatio} min={10} max={90} onChange={(v) => api.setShapeSetting({ starInnerRatio: 1 - v })} />
      </div>
    );
  }
  if (k === 'polygon') {
    return (
      <Row label="Boki">
        <ScrubField value={shape.polygonSides} min={3} max={16} width={92} onChange={(v) => api.setShapeSetting({ polygonSides: v })} />
      </Row>
    );
  }
  if (k === 'arrow') {
    return (
      <div className="flex flex-col gap-1.5" data-testid="props-shape-arrow">
        <SliderRow label="Grot" title="Szerokość grotu strzałki" value={shape.arrowHeadWidth} min={15} max={85} onChange={(v) => api.setShapeSetting({ arrowHeadWidth: v })} />
        <SliderRow label="Trzon" title="Grubość trzonu strzałki" value={shape.arrowShaftThickness} min={10} max={85} onChange={(v) => api.setShapeSetting({ arrowShaftThickness: v })} />
      </div>
    );
  }
  return null;
};

const BoxEditor: React.FC<{ label: string; box: { cx: number; cy: number; w: number; h: number; angle: number; shape?: ShapeExtras }; api: PropsApi }> = ({ label, box, api }) => {
  // punkt odniesienia: -1/0/1 w poziomie i w pionie (środek ramki = 0,0)
  const [anchor, setAnchor] = useState<{ ax: number; ay: number }>({ ax: 0, ay: 0 });
  const [lock, setLock] = useState(false);
    const { cx, cy, w, h, angle } = box;
    const a = { x: (anchor.ax * w) / 2, y: (anchor.ay * h) / 2 };
    const ra = rot(a.x, a.y, angle);
    const P = { x: cx + ra.x, y: cy + ra.y };
    const apply = (nw: number, nh: number, nang: number, Pn: { x: number; y: number }) => {
      nw = nw === w ? w : Math.max(1, nw);
      nh = nh === h ? h : Math.max(1, nh);
      const an = rot((anchor.ax * nw) / 2, (anchor.ay * nh) / 2, nang);
      api.setBox({ cx: Pn.x - an.x, cy: Pn.y - an.y, w: nw, h: nh, angle: nang });
    };
    const deg = (angle * 180) / Math.PI;
    return (
      <div className="flex flex-col gap-2.5 text-xs" data-testid="props-box">
        <div className="text-[11px] text-[color:var(--h-cccccc,#cccccc)] font-semibold">{label}</div>
        <div className="flex gap-2 items-start">
          <div title="Punkt odniesienia ramki" style={{ gridTemplateColumns: 'repeat(3, 14px)' }} className="grid shrink-0 gap-[3px] p-1 bg-[color:var(--h-252525,#252525)] border border-[color:var(--h-444444,#444444)] rounded">
            {[-1, 0, 1].map((ay) =>
              [-1, 0, 1].map((ax) => (
                <button
                  key={`${ax}${ay}`}
                  type="button"
                  data-anchor={`${ax},${ay}`}
                  onClick={() => setAnchor({ ax, ay })}
                  className={`w-3.5 h-3.5 border cursor-pointer ${anchor.ax === ax && anchor.ay === ay ? 'bg-[color:var(--h-007acc,#007acc)] border-[#4db2ff]' : 'bg-[color:var(--h-1a1a1a,#1a1a1a)] border-[color:var(--h-555555,#555555)] hover:bg-[color:var(--h-333333,#333333)]'}`}
                />
              ))
            )}
          </div>
          <XY x={P.x} y={P.y} onChange={(x, y) => apply(w, h, angle, { x, y })} />
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1">
            <Row label="H">
              <LengthField valuePx={w} minPx={1} maxPx={BIG} integerPx={false} title="Wymiar poziomy (H)" onCommitPx={(v) => apply(v, lock ? (v * h) / w : h, angle, P)} />
              <UnitLabel />
            </Row>
            <Row label="V">
              <LengthField valuePx={h} minPx={1} maxPx={BIG} integerPx={false} title="Wymiar pionowy (V)" onCommitPx={(v) => apply(lock ? (v * w) / h : w, v, angle, P)} />
              <UnitLabel />
            </Row>
          </div>
          <button
            type="button"
            onClick={() => setLock((l) => !l)}
            title={lock ? 'Proporcje zablokowane' : 'Zablokuj proporcje'}
            data-testid="props-lock"
            className={`h-7 w-7 flex items-center justify-center rounded border cursor-pointer ${lock ? 'bg-[color:var(--h-094771,#094771)] border-[color:var(--h-007acc,#007acc)] text-white' : 'bg-[color:var(--h-252525,#252525)] border-[color:var(--h-444444,#444444)] text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)]'}`}
          >
            {lock ? <Link2 size={14} /> : <Link2Off size={14} />}
          </button>
        </div>
        <Row label="Kąt">
          <ScrubField
            value={Math.round(deg * 100) / 100}
            min={-100000}
            max={100000}
            step={0.01}
            openEnded
            speed={0.5}
            wheelStep={1}
            width={62}
            title="Kąt obrotu (stopnie)"
            testId="props-angle"
            onChange={(v) => apply(w, h, (v * Math.PI) / 180, P)}
          />
          <span className="text-[10px] text-[color:var(--h-888888,#888888)]">°</span>
        </Row>
        {box.shape && <ShapeExtrasEditor shape={box.shape} api={api} />}
      </div>
    );
};

const PathEditor: React.FC<{ desc: Extract<PropsDescriptor, { kind: 'path' }>; api: PropsApi }> = ({ desc, api }) => {
  // -1 = cały kształt, 0.. = numer punktu
  const [target, setTarget] = useState<number>(-1);
  const [lastSel, setLastSel] = useState(desc.selected);
  // kliknięcie punktu na płótnie przełącza listę na ten punkt
  if (desc.selected !== lastSel) {
    setLastSel(desc.selected);
    setTarget(desc.selected);
  }
  const count = desc.nodes.length;
  const t = desc.box ? Math.min(target, count - 1) : Math.max(0, Math.min(target, count - 1));
  const go = (i: number) => {
    const v = Math.max(desc.box ? -1 : 0, Math.min(count - 1, i));
    setTarget(v);
    if (v >= 0) api.selectNode(v);
  };
  const n = t >= 0 ? desc.nodes[t] : null;
  const btn = 'h-5 px-1.5 flex items-center bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] cursor-pointer disabled:opacity-40';
  return (
    <div className="flex flex-col gap-2.5 text-xs" data-testid="props-path">
      <div className="flex items-center gap-1">
        <button type="button" className={btn} disabled={t <= (desc.box ? -1 : 0)} onClick={() => go(t - 1)} title="Poprzedni" data-testid="node-prev"><ChevronLeft size={14} /></button>
        <Select
          value={t}
          onChange={(e) => go(parseInt(e.target.value, 10))}
          data-testid="path-select"
          title="Kształt krzywej lub jej punkt"
          className="h-5 flex-1 min-w-0 bg-[color:var(--h-222222,#222222)] border border-[color:var(--h-444444,#444444)] rounded px-1 text-[11px] text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer"
        >
          {desc.box && <option value={-1}>Kształt</option>}
          {desc.nodes.map((_, i) => (
            <option key={i} value={i}>{`Punkt ${i + 1}`}</option>
          ))}
        </Select>
        <button type="button" className={btn} disabled={t >= count - 1} onClick={() => go(t + 1)} title="Następny" data-testid="node-next"><ChevronRight size={14} /></button>
      </div>
      {t < 0 && desc.box && <BoxEditor label="Krzywa" box={desc.box} api={api} />}
      {n && (
        <>
          <div>
            <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mb-1">Punkt węzła</div>
            <XY x={n.x} y={n.y} onChange={(x, y) => api.setNodePoint(t, 'anchor', x, y)} />
          </div>
          {n.hin && (
            <div>
              <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mb-1">Uchwyt przed punktem</div>
              <XY x={n.hin.x} y={n.hin.y} onChange={(x, y) => api.setNodePoint(t, 'hin', x, y)} />
            </div>
          )}
          {n.hout && (
            <div>
              <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mb-1">Uchwyt po punkcie</div>
              <XY x={n.hout.x} y={n.hout.y} onChange={(x, y) => api.setNodePoint(t, 'hout', x, y)} />
            </div>
          )}
        </>
      )}
    </div>
  );
};

const GuideEditor: React.FC<{ desc: Extract<PropsDescriptor, { kind: 'guide' }>; api: PropsApi }> = ({ desc, api }) => {
  const idx = desc.guides.findIndex((g) => g.id === desc.selected);
  const sel = idx >= 0 ? desc.guides[idx] : null;
  const name = (g: { axis: 'h' | 'v' }, i: number) => `${g.axis === 'v' ? 'Pionowa' : 'Pozioma'} ${i + 1}`;
  return (
    <div className="flex flex-col gap-2.5 text-xs" data-testid="props-guide">
      <div className="text-[11px] text-[color:var(--h-cccccc,#cccccc)] font-semibold">Prowadnice obrazu</div>
      <div className="flex items-center gap-1">
        <button type="button" data-testid="guide-prev" title="Poprzednia prowadnica" disabled={idx <= 0} onClick={() => api.selectGuide(desc.guides[idx - 1].id)} className="h-5 px-1.5 flex items-center bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] cursor-pointer disabled:opacity-40"><ChevronLeft size={14} /></button>
      <Select
        data-testid="guide-select"
        value={sel?.id ?? ''}
        onChange={(e) => api.selectGuide(e.target.value)}
        className="h-5 flex-1 min-w-0 bg-[color:var(--h-222222,#222222)] border border-[color:var(--h-444444,#444444)] rounded px-1 text-[11px] text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer"
      >
        {!sel && <option value="">(wybierz prowadnicę)</option>}
        {desc.guides.map((g, i) => (
          <option key={g.id} value={g.id}>{name(g, i)}</option>
        ))}
      </Select>
        <button type="button" data-testid="guide-next" title="Następna prowadnica" disabled={idx >= desc.guides.length - 1} onClick={() => api.selectGuide(desc.guides[idx + 1].id)} className="h-5 px-1.5 flex items-center bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] cursor-pointer disabled:opacity-40"><ChevronRight size={14} /></button>
      </div>
      {sel && (
        <>
          <Row label={sel.axis === 'v' ? 'X' : 'Y'}>
            <LengthField valuePx={sel.pos} minPx={-BIG} maxPx={BIG} integerPx={false} onCommitPx={(v) => api.setGuidePos(sel.id, v)} />
            <UnitLabel />
          </Row>
          <button
            type="button"
            data-testid="guide-delete"
            onClick={() => api.removeGuide(sel.id)}
            className="h-5 px-2 self-start text-[11px] bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] hover:text-[color:var(--t-white,#fff)] cursor-pointer"
          >
            Usuń prowadnicę
          </button>
        </>
      )}
    </div>
  );
};

export const PropertiesPanel: React.FC<{ desc: PropsDescriptor; api: PropsApi | null }> = ({ desc, api }) => {
  if (!desc || !api) {
    return <div className="text-[11px] text-[color:var(--h-888888,#888888)] px-1 py-3">Zaznacz pojedynczy obiekt wektorowy narzędziem Manipulacja, aby edytować jego właściwości.</div>;
  }

  if (desc.kind === 'guide') return <GuideEditor desc={desc} api={api} />;

  if (desc.kind === 'box') {
    return <BoxEditor label={desc.label} box={desc} api={api} />;
  }

  if (desc.kind === 'line') {
    return (
      <div className="flex flex-col gap-3 text-xs" data-testid="props-line">
        <div className="text-[11px] text-[color:var(--h-cccccc,#cccccc)] font-semibold">Linia prosta</div>
        <div>
          <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mb-1">Początek</div>
          <XY x={desc.p0.x} y={desc.p0.y} onChange={(x, y) => api.setLinePoint(0, x, y)} />
        </div>
        <div>
          <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mb-1">Koniec</div>
          <XY x={desc.p1.x} y={desc.p1.y} onChange={(x, y) => api.setLinePoint(1, x, y)} />
        </div>
      </div>
    );
  }

  return <PathEditor desc={desc} api={api} />;
};
