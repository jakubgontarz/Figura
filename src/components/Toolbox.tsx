/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Paintbrush,
  Eraser,
  Blend,
  Palette,
  Stamp,
  Waves,
  Bandage,
  Pipette,
  SquareDashed,
  Lasso,
  Wand2,
  Sparkles,
  SquareDashedMousePointer,
  SquareMousePointer,
  PaintBucket,
  Rainbow,
  Shapes,
  Minus,
  Spline,
  Hand,
  ZoomIn,
  Type,
  MousePointer2,
  PenLine,
  ImagePlus,
  Ruler,
} from 'lucide-react';
import { ShapeKind, ToolType } from '../core/types.ts';
import { toolKeyLabel } from '../core/ToolKeys.ts';
import { useSettings } from '../core/Settings.ts';

interface ToolboxProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  activeShapeType?: ShapeKind;
  /** Aktywna warstwa jest wektorowa: pasek narzędzi pokazuje tylko narzędzia obiektów wektorowych. */
  vectorMode?: boolean;
}

interface ToolDefinition {
  id: ToolType;
  name: string;
  shortcut: string;
  icon: React.ReactNode;
}

export const Toolbox: React.FC<ToolboxProps> = ({
  activeTool,
  onSelectTool,
  vectorMode = false,
}) => {
  useSettings(); // podpowiedzi odświeżają się po zmianie skrótów
  const tools: ToolDefinition[] = [
    {
      id: 'transform-content',
      name: 'Przekształć zawartość',
      shortcut: 'Ctrl+T',
      icon: <SquareMousePointer size={16} strokeWidth={2.2} />,
    },
    {
      id: 'select-rect',
      name: 'Zaznaczenie kształtem',
      shortcut: 'S',
      icon: <SquareDashed size={16} strokeWidth={2.2} />,
    },
    {
      id: 'select-lasso',
      name: 'Zaznaczanie odręczne',
      shortcut: 'L',
      icon: <Lasso size={16} strokeWidth={2.2} />,
    },
    {
      id: 'magic-wand',
      name: 'Magiczna różdżka',
      shortcut: 'W',
      icon: <Wand2 size={16} strokeWidth={2.2} />,
    },
    {
      id: 'ai-select',
      name: 'Zaznaczenie AI',
      shortcut: 'Shift+W',
      icon: <Sparkles size={16} strokeWidth={2.2} />,
    },
    {
      id: 'transform-selection',
      name: 'Przekształć zaznaczenie',
      shortcut: 'T',
      icon: <SquareDashedMousePointer size={16} strokeWidth={2.2} />,
    },
    {
      id: 'brush',
      name: 'Pędzel',
      shortcut: 'B',
      icon: <Paintbrush size={16} strokeWidth={2.2} />,
    },
    {
      id: 'eraser',
      name: 'Gumka',
      shortcut: 'E',
      icon: <Eraser size={16} strokeWidth={2.2} />,
    },
    {
      id: 'correction-brush',
      name: 'Pędzel korekcyjny',
      shortcut: 'J',
      icon: <Blend size={16} strokeWidth={2.2} />,
    },
    {
      id: 'color-replace',
      name: 'Zmiana koloru',
      shortcut: 'R',
      icon: <Palette size={16} strokeWidth={2.2} />,
    },
    {
      id: 'stamp',
      name: 'Pieczątka (Klonowanie)',
      shortcut: 'C',
      icon: <Stamp size={16} strokeWidth={2.2} />,
    },
    {
      id: 'deform',
      name: 'Deformacja',
      shortcut: 'D',
      icon: <Waves size={16} strokeWidth={2.2} />,
    },
    {
      id: 'patch',
      name: 'Łatka (inpainting)',
      shortcut: 'I',
      icon: <Bandage size={16} strokeWidth={2.2} />,
    },
    {
      id: 'bucket',
      name: 'Wypełnienie',
      shortcut: 'F',
      icon: <PaintBucket size={16} strokeWidth={2.2} />,
    },
    {
      id: 'gradient',
      name: 'Gradient',
      shortcut: 'G',
      icon: <Rainbow size={16} strokeWidth={2.2} />,
    },
    {
      id: 'pipette',
      name: 'Pipeta',
      shortcut: 'K',
      icon: <Pipette size={16} strokeWidth={2.2} />,
    },
    {
      id: 'shapes',
      name: 'Kształty',
      shortcut: 'O',
      icon: <Shapes size={16} strokeWidth={2.2} />,
    },
    {
      id: 'line',
      name: 'Linia prosta',
      shortcut: 'U',
      icon: <Minus size={16} strokeWidth={2.5} className="rotate-45" />,
    },
    {
      id: 'bezier',
      name: 'Krzywa',
      shortcut: 'P',
      icon: <Spline size={16} strokeWidth={2.2} />,
    },
    {
      id: 'text',
      name: 'Tekst',
      shortcut: 'Y',
      icon: <Type size={16} strokeWidth={2.2} />,
    },
    {
      id: 'guides',
      name: 'Prowadnice (pionowe i poziome, dla całego obrazu)',
      shortcut: 'klik = wstaw',
      icon: <Ruler size={16} strokeWidth={2.2} />,
    },
    {
      id: 'pan',
      name: 'Nawigacja',
      shortcut: 'H',
      icon: <Hand size={16} strokeWidth={2.2} />,
    },
    {
      id: 'zoom',
      name: 'Lupa',
      shortcut: 'Z',
      icon: <ZoomIn size={16} strokeWidth={2.2} />,
    },
  ];

  if (vectorMode) {
    const byId = (id: ToolType) => tools.find((t) => t.id === id)!;
    const vtools: (ToolDefinition | { placeholder: string; icon: React.ReactNode })[] = [
      { id: 'vector-select', name: 'Manipulacja (edycja obiektów wektorowych)', shortcut: 'V', icon: <MousePointer2 size={16} strokeWidth={2.2} /> },
      byId('select-rect'),
      byId('select-lasso'),
      byId('magic-wand'),
      byId('ai-select'),
      byId('transform-selection'),
      { id: 'pen', name: 'Pisak (swobodna krzywa wektorowa)', shortcut: 'N', icon: <PenLine size={16} strokeWidth={2.2} /> },
      byId('shapes'),
      byId('line'),
      byId('bezier'),
      byId('text'),
      { id: 'smart-object', name: 'Obiekt inteligentny (osobny dokument w zakładce)', shortcut: 'dwuklik = edycja', icon: <ImagePlus size={16} strokeWidth={2.2} /> },
      byId('guides'),
      byId('pipette'),
      byId('pan'),
      byId('zoom'),
    ];
    return (
      <div className="w-12 bg-[color:var(--h-252526,#252526)] border-r border-[color:var(--h-1a1a1a,#1a1a1a)] p-1.5 flex flex-col items-center gap-1 z-10 select-none shadow-md flex-shrink-0">
        {vtools.map((tool, i) => {
          if ('placeholder' in tool) {
            return (
              <button
                key={`ph${i}`}
                type="button"
                disabled
                title={tool.placeholder}
                className="w-9 h-9 rounded flex items-center justify-center text-[color:var(--h-666666,#666666)] border border-transparent opacity-50 cursor-not-allowed"
              >
                {tool.icon}
              </button>
            );
          }
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              title={`${tool.name} (${toolKeyLabel(tool.id) ?? tool.shortcut})`}
              className={`w-9 h-9 rounded flex items-center justify-center transition-all cursor-pointer ${
                isActive
                  ? 'bg-[color:var(--h-094771,#094771)] border border-[color:var(--h-007acc,#007acc)] text-white shadow'
                  : 'text-[color:var(--h-bbbbbb,#bbbbbb)] hover:bg-[color:var(--h-333333,#333333)] hover:text-[color:var(--t-white,#fff)] border border-transparent'
              }`}
            >
              {tool.icon}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="w-12 bg-[color:var(--h-252526,#252526)] border-r border-[color:var(--h-1a1a1a,#1a1a1a)] p-1.5 flex flex-col items-center gap-1 z-10 select-none shadow-md flex-shrink-0">
      {tools.map((tool) => {
        const isActive = activeTool === tool.id;
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => onSelectTool(tool.id)}
            title={`${tool.name} (${toolKeyLabel(tool.id) ?? tool.shortcut})`}
            className={`w-9 h-9 rounded flex items-center justify-center transition-all cursor-pointer ${
              isActive
                ? 'bg-[color:var(--h-094771,#094771)] border border-[color:var(--h-007acc,#007acc)] text-white shadow'
                : 'text-[color:var(--h-bbbbbb,#bbbbbb)] hover:bg-[color:var(--h-333333,#333333)] hover:text-[color:var(--t-white,#fff)] border border-transparent'
            }`}
          >
            {tool.icon}
          </button>
        );
      })}
    </div>
  );
};
