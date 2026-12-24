/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Główny komponent edytora Figura: zarządza zakładkami dokumentów, ustawieniami narzędzi, schowkiem i skrótami klawiszowymi
 * oraz składa interfejs z pasków, płótna i paneli bocznych.
 */

import { VectorObject, newVectorId, vectorObjectLabel } from './core/VectorObjects.ts';
import { ensureDiskImage, pickDiskImage, reconnectDiskImage, setDiskReadyHook, takeDiskPickError } from './core/DiskImages.ts';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Lock } from 'lucide-react';
import { registerSmartBitmap, setSmartReadyHook } from './core/SmartObjects.ts';
import { GraphicEngine } from './core/GraphicEngine.ts';
import {
  BrushSettings,
  ColorReplaceSettings,
  CorrectionBrushSettings,
  DeformSettings,
  PatchSettings,
  GradientSettings,
  LineAndCurveSettings,
  PipetteSettings,
  SKBlendMode,
  SKColor,
  ShapeGradient,
  SelectionSettings,
  StampSettings,
  ToolType,
  VectorShapeSettings,
  SmartObjectSettings,
  TextToolSettings,
} from './core/types.ts';
import { TitleBar } from './components/TitleBar.tsx';
import { MenuBar, MenuActionHandlers, type MenuEntry } from './components/MenuBar.tsx';
import { ToolOptionsBar } from './components/ToolOptionsBar.tsx';
import { Toolbox } from './components/Toolbox.tsx';
import { CanvasViewport } from './components/CanvasViewport.tsx';
import { PropertiesPanel, PropsDescriptor, PropsApi } from './components/PropertiesPanel.tsx';
import { ColorPanel } from './components/ColorPanel.tsx';
import { NavigatorPanel } from './components/NavigatorPanel.tsx';
import { LayersPanel } from './components/LayersPanel.tsx';
import { LayerPropsDialog } from './components/LayerPropsDialog.tsx';
import { buildLayersMenu, LayersMenuState, buildImageMenu, buildEditMenu, buildViewMenu, buildSelectionMenu, buildFileMenu } from './components/menus.ts';
import { PasteFitDialog } from './components/AskDialogs.tsx';
import { normAngle, stageSize } from './core/ViewXform.ts';
import { SelectionOffsetDialog } from './components/SelectionOffsetDialog.tsx';
import { SelectionSmoothDialog } from './components/SelectionSmoothDialog.tsx';
import { SelectionBorderDialog } from './components/SelectionBorderDialog.tsx';
import { SettingsDialog } from './components/SettingsDialog.tsx';
import { BrushDialog } from './components/BrushDialog.tsx';
import { GradientDialog } from './components/GradientDialog.tsx';
import { ObjectMenu, type ObjectMenuAction, type ObjectMenuCaps } from './components/ObjectMenu.tsx';
import { ArrayDialog } from './components/ArrayDialog.tsx';
import { OffsetDialog, type OffsetResult } from './components/OffsetDialog.tsx';
import {
  alignObjects, booleanOp, canJoin, canTextOnPath, textOnPath, releaseTextPath, reverseTextPath, circleCopies, closePaths, convertToCurves, distributeObjects, flipInPlace, gridCopies, isAreaObject,
  joinPaths, mirrorCopies, releaseCompound, splitAtIntersections, canOffsetObjects, offsetObjects, type CircleParams, type GridParams, type ToolPlan,
} from './core/VectorTools.ts';
import type { GradStop } from './core/Styles.ts';
import { DEFAULT_FILL_TEX_OPTS, type FillTexOpts } from './components/TexturePicker.tsx';
import type { TextureFill } from './core/Textures.ts';
import { BUILTIN_GRADIENTS, DEFAULT_FILL_GRADIENT_OPTS, type FillGradientOpts, loadCurrentGradient, loadUserGradients, saveCurrentGradient, sameStops } from './core/GradientPresets.ts';
import { BUILTIN_BRUSHES, loadCurrentBrush, loadUserBrushes, saveCurrentBrush, sameAsPreset } from './core/BrushPresets.ts';
import { ExportDialog } from './components/ExportDialog.tsx';
import { PrintDialog } from './components/PrintDialog.tsx';
import { DocPropsDialog } from './components/DocPropsDialog.tsx';
import { UnsavedDialog, UnsavedAnswer } from './components/AskDialogs.tsx';
import { MissingFileDialog, MissingAnswer } from './components/AskDialogs.tsx';
import { nodeCommands } from './core/ContextCommands.ts';
import { CommandSearch, SearchItem } from './components/CommandSearch.tsx';
import { appWindow, canWriteInPlace, FileRef, fsErrorKind, isTauri, openFiles, OpenedFile, pickFileNear, readRef, saveFile, readClipboardItems, canReadClipboard, fileAssoc, launchFiles, onOpenFilesRequest, appInstall, onUninstallRequest, type FileAssocStatus } from './platform/index.ts';
import { firstRunState } from './core/Persist.ts';
import { FirstRunDialog } from './components/FirstRunDialog.tsx';
import { parsePdn, pdnToProjectJson } from './core/PdnImport.ts';
import { importPsd } from './core/PsdImport.ts';
import { patchObject, type MultiPatch } from './core/MultiVector.ts';
import { UninstallDialog } from './components/UninstallDialog.tsx';
import { RecoveryDialog } from './components/RecoveryDialog.tsx';
import { recovery, recoverySupported, buildContainer, containerToProjectText, type RecoveryEntry } from './core/Recovery.ts';
import { DropOverlay } from './components/DropOverlay.tsx';
import { DropImagesDialog, type DropImagesAnswer } from './components/AskDialogs.tsx';
import { baseNameOf, collectDropItems, dragHasFiles, groupDropItems, type DropItem } from './core/DropFiles.ts';
import { dialogStack } from './core/dialogStack.ts';
import { persist } from './core/Persist.ts';
import { isFontAvailable, setFontsChangedHook } from './core/FontCatalog.ts';
import { clearTextCaches } from './core/TextEngine.ts';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { recents, queueRecentThumb, RecentItem } from './core/Recent.ts';
import { saveWindowStateNow } from './platform/windowState.ts';
import { encodeExport, ExportOptions, formatInfo, sniffDpi } from './core/Export.ts';
import { ImageResizeDialog } from './components/ImageResizeDialog.tsx';
import { CanvasSizeDialog } from './components/CanvasSizeDialog.tsx';
import { settings, useSettings, type Settings } from './core/Settings.ts';
import { symmetry, useSymmetry } from './core/Symmetry.ts';
import { toolForKey, TOOL_KEY_DEFS, toolKeyLabel, comboFromEvent, collectMenuCommands, withShortcutHints, commandKey, type MenuCommand } from './core/ToolKeys.ts';
import { HistoryPanel } from './components/HistoryPanel.tsx';
import { ChannelsPanel } from './components/ChannelsPanel.tsx';
import { UnitsContext } from './components/Units.tsx';
import type { LengthUnit } from './core/Units.ts';
import { StatusBar } from './components/StatusBar.tsx';
import { NewDocumentModal } from './components/NewDocumentModal.tsx';
import { favorites, favoritePx, useFavoriteFormats, type FavoriteFormat } from './core/FavoriteFormats.ts';
import { CorrectionDialog } from './components/CorrectionDialog.tsx';
import { StylesDialog } from './components/StylesDialog.tsx';
import { LayerStyles } from './core/Styles.ts';
import { Correction, CorrectionType, Histogram, isFilterType, correctionName } from './core/Corrections.ts';

interface LastEffect {
  type: CorrectionType;
  params: unknown;
}
import type { LayerTransformOp } from './core/VectorObjects.ts';
import type { Layer } from './core/Layer.ts';
import { fxView } from './core/Layer.ts';
import { toolHint } from './core/ToolHints.ts';
import { BrushAdjustFns, clampSize, clampPct, clampSpacing, pctToAlpha, alphaToPct, stepSize, supportsOpacity } from './core/brushAdjust.ts';

/** Narzędzia dostępne na warstwie wektorowej (reszta działa na pikselach). */
const VECTOR_LAYER_TOOLS = new Set<ToolType>(['select-rect', 'select-lasso', 'magic-wand', 'ai-select', 'transform-selection', 'vector-select', 'pen', 'smart-object', 'guides', 'shapes', 'line', 'bezier', 'text', 'pipette', 'pan', 'zoom']);
/** Narzędzia działające wyłącznie na warstwie wektorowej. */
const VECTOR_ONLY_TOOLS = new Set<ToolType>(['vector-select', 'pen']);

/** Zakładka dokumentu z własnym silnikiem graficznym. */
interface DocumentTab {
  id: string;
  title: string;
  engine: GraphicEngine;
  /** Zakładka obiektu inteligentnego: skąd pochodzi (zakładka nadrzędna, warstwa, obiekt) i zawartość wyjściowa. */
  smart?: { parentTabId: string; layerId: string; objectId: string; origFig: string | null };
  /** Plik .ryc, z którego dokument pochodzi albo w którym został zapisany (brak = jeszcze nie zapisany) */
  file?: FileRef | null;
  /** Stan historii i metadanych w chwili ostatniego zapisu (do wykrywania niezapisanych zmian) */
  savedMark?: object | null;
  savedMeta?: number;
  savedAt?: number | null;
  fileSize?: number | null;
}

/** Czy dokument ma zmiany od ostatniego zapisu. Zakładki obiektów inteligentnych nie mają własnego pliku, więc nigdy nie są „zmienione”. */
const tabDirty = (t: DocumentTab): boolean => !t.smart && (t.engine.historyMark() !== (t.savedMark ?? null) || t.engine.metaRevision !== (t.savedMeta ?? 0));

const FIG_FILTERS = [{ name: 'Projekt Figura (*.ryc)', extensions: ['ryc'] }];
const OPEN_FILTERS = [
  { name: 'Projekty i obrazy', extensions: ['ryc', 'pdn', 'psd', 'psb', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
  { name: 'Projekt Figura (*.ryc)', extensions: ['ryc'] },
  { name: 'Paint.NET (*.pdn)', extensions: ['pdn'] },
  { name: 'Photoshop (*.psd, *.psb)', extensions: ['psd', 'psb'] },
  { name: 'Obrazy', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
];
/** Nazwa pliku bez znaków niedozwolonych w systemie plików. */
const safeFileName = (n: string): string => n.replace(/[\\/:*?"<>|]/g, '_').trim() || 'bez-tytulu';

/** Powiększenie i przesunięcie widoku jednej zakładki. */
interface TabView {
  zoom: number;
  pan: { x: number; y: number };
  /** Obrót widoku (stopnie, zgodnie z ruchem wskazówek zegara) i odbicie poziome widoku */
  angle?: number;
  flip?: boolean;
}
const ZERO_PAN = { x: 0, y: 0 };

/** Początkowe powiększenie dużych dokumentów, żeby mieściły się w widoku. */
const initialZoomFor = (w: number, h: number): number => {
  const maxDim = Math.max(w, h);
  return maxDim > 1600 ? 0.3 : maxDim > 1000 ? 0.6 : 1.0;
};

/** Kolor akcentu zakładek obiektów inteligentnych. */
/** Czas powolnego zanikania komunikatu (ms). */
const TOAST_FADE_MS = 900;
/** Komunikat „trwa kompresja” wisi do ręcznego ukrycia (hideToast), więc czas jest praktycznie nieskończony. */
const BUSY_TOAST_MS = 10 * 60 * 1000;
/** Od tylu pikseli dokumentu zapis/eksport pokazuje komunikat o kompresji (mniejsze obrazy kodują się w ułamku sekundy). */
const BUSY_TOAST_MIN_PX = 1_000_000;
/** Od tylu bajtów pliku otwieranie/import pokazuje komunikat o wczytywaniu (rozmiar obrazu jest znany dopiero po zdekodowaniu). */
const BUSY_OPEN_MIN_BYTES = 1_000_000;
/** Daje przeglądarce namalować świeżo ustawiony komunikat, zanim zacznie się ciężka praca na głównym wątku. */
const nextPaint = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const SMART_TAB_COLOR = '#e0a43a';

/** Korzeń aplikacji: renderuje cały interfejs edytora i przechowuje jego stan. */
export default function App() {
  const [tabs, setTabs] = useState<DocumentTab[]>(() => {
    const st0 = settings.get();
    if (st0.startupMode === 'empty') return [];
    const doc1 = new GraphicEngine('obraz1.ryc', st0.newDocWidth, st0.newDocHeight);
    doc1.dpi = st0.newDocDpi;
    if (st0.newDocBackground === 'none') doc1.initDefaultLayers('none');
    return [{ id: 'tab_1', title: 'obraz1', engine: doc1, file: null, savedMark: doc1.historyMark(), savedMeta: doc1.metaRevision }];
  });

  const [activeTabId, setActiveTabIdRaw] = useState<string>(() => (settings.get().startupMode === 'empty' ? '' : 'tab_1'));
  /**
   * Ekran powitalny pokazany przy otwartych zakładkach (kliknięcie logo): dokumenty zostają otwarte, ale żaden nie jest aktywny.
   * Każde wybranie dokumentu (zakładka, nowy, otwarty plik) gasi ten tryb, bo przechodzi przez `setActiveTabId`.
   */
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const setActiveTabId = useCallback((id: string) => {
    setWelcomeOpen(false);
    setActiveTabIdRaw(id);
  }, []);
  /** Jednostka wymiarów i pól liczbowych (px / mm / cm / cal). Dokumenty obiektów inteligentnych są zawsze w pikselach. */
  const cfg = useSettings();
  /** Wartość ustawienia z funkcją aktualizującą jak w `useState` (zapamiętywane w ustawieniach programu). */
  const settingState = <K extends 'rulers' | 'grid' | 'guides' | 'snap'>(key: K) => (v: boolean | ((p: boolean) => boolean)) =>
    settings.set({ [key]: typeof v === 'function' ? v(settings.get()[key]) : v } as Partial<Settings>);
  const lengthUnit: LengthUnit = cfg.lengthUnit;
  const setLengthUnit = (u: LengthUnit) => settings.set({ lengthUnit: u });
  const tabsRef = useRef<DocumentTab[]>([]);
  tabsRef.current = tabs;
  // Zmiana domyślnego próbkowania w ustawieniach przestawia też bieżący wybór na pasku opcji
  useEffect(() => {
    setSelectionSettings((prev) => ({ ...prev, interpolation: cfg.defaultInterpolation }));
  }, [cfg.defaultInterpolation]);
  // Zmiana limitów historii działa od razu: nadmiarowe kroki otwartych dokumentów są usuwane
  useEffect(() => {
    for (const t of tabsRef.current) t.engine.trimHistory();
  }, [cfg.historyMB, cfg.historySteps]);
  const activeTabIdRef = useRef(settings.get().startupMode === 'empty' ? '' : 'tab_1');
  activeTabIdRef.current = activeTabId;
  /** Aktywna zakładka; po zamknięciu wszystkich zakładek jej nie ma (wtedy pokazywany jest pusty obszar roboczy). */
  const activeTab: DocumentTab | undefined = welcomeOpen ? undefined : tabs.find((t) => t.id === activeTabId) || tabs[0];
  /** Pusty, nigdy niepokazywany dokument: pozwala hookom działać, gdy nie ma otwartych zakładek. */
  const [idleEngine] = useState(() => new GraphicEngine('', 1, 1));
  const engine = activeTab ? activeTab.engine : idleEngine;
  const effectiveUnit: LengthUnit = activeTab?.smart ? 'px' : lengthUnit;

  const [engineRevision, setEngineRevision] = useState(0);
  const bumpEngineRevision = useCallback(() => {
    setEngineRevision((r) => r + 1);
  }, []);

  // Okno edycji korekcji: zmiany są stosowane na żywo na warstwie, a OK / Anuluj kończą sesję edycji
  const [correctionDlg, setCorrectionDlg] = useState<{
    engine: GraphicEngine;
    layer: Layer;
    correction: Correction;
    isNew: boolean;
    histogram: Histogram | null;
    token: number;
  } | null>(null);
  // Okno stylizacji warstwy: korzysta z tej samej sesji podglądu na żywo co korekcje
  const [stylesDlg, setStylesDlg] = useState<{
    engine: GraphicEngine;
    layer: Layer;
    initial: LayerStyles;
    isNew: boolean;
    token: number;
  } | null>(null);
  const liveRefreshRaf = useRef(0);
  // Suwak może generować zdarzenia częściej niż klatki animacji, więc odświeżenie płótna jest scalane do jednego na klatkę
  const scheduleLiveRefresh = useCallback(() => {
    if (liveRefreshRaf.current) return;
    liveRefreshRaf.current = requestAnimationFrame(() => {
      liveRefreshRaf.current = 0;
      setEngineRevision((r) => r + 1);
    });
  }, []);

  // ---- Powiadomienia ----
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Okno „Tryb mieszania…” / „Krycie…” z menu Warstwy i wspólna opcja „tylko aktywna warstwa” przy dodawaniu efektów
  const [imageDlg, setImageDlg] = useState<'resize' | 'canvas' | null>(null);
  const [selOffsetDlg, setSelOffsetDlg] = useState(false);
  const [selSmoothDlg, setSelSmoothDlg] = useState(false);
  const [selBorderDlg, setSelBorderDlg] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Ekran powitalny pierwszego uruchomienia (Tauri + Windows): pytanie o skojarzenie plików .ryc */
  const [firstRunOpen, setFirstRunOpen] = useState(() => firstRunState.pending() && fileAssoc.supported());
  const [searchOpen, setSearchOpen] = useState(false);
  const [layerPropsDlg, setLayerPropsDlg] = useState<{ kind: 'blend' | 'opacity'; layer: Layer; blend: SKBlendMode; opacity: number } | null>(null);
  const [corrOnlyActive, setCorrOnlyActive] = useState(true);

  const [toastFading, setToastFading] = useState(false);
  const [toastSeq, setToastSeq] = useState(0);
  const toastMsRef = useRef(2500);
  const showToast = useCallback((msg: string, ms = 2500) => {
    toastMsRef.current = ms;
    setToastFading(false);
    setToastMessage(msg);
    setToastSeq((n) => n + 1);
  }, []);
  /** Natychmiast ukrywa komunikat (np. po zakończeniu długiej operacji, której komunikat pokazano z `BUSY_TOAST_MS`). */
  const hideToast = useCallback(() => {
    setToastFading(false);
    setToastMessage(null);
  }, []);

  /**
   * Wykonuje `fn` z szarym komunikatem na czas pracy, o ile plik ma co najmniej `BUSY_OPEN_MIN_BYTES` bajtów. Komunikat jest
   * ukrywany przed zwróceniem wyniku lub wyjątku, więc komunikat o błędzie pokazany przez wołającego (w `catch`) nie jest przez to gaszony.
   */
  const withBusyToast = async <T,>(message: string, bytes: number, fn: () => Promise<T>): Promise<T> => {
    const heavy = bytes >= BUSY_OPEN_MIN_BYTES;
    if (heavy) {
      showToast(message, BUSY_TOAST_MS);
      await nextPaint();
    }
    try {
      return await fn();
    } finally {
      if (heavy) hideToast();
    }
  };

  // Komunikat trzyma się przez `ms`, potem powoli zanika (TOAST_FADE_MS) i dopiero wtedy znika z drzewa
  useEffect(() => {
    if (!toastMessage) return;
    const t1 = setTimeout(() => setToastFading(true), toastMsRef.current);
    const t2 = setTimeout(() => setToastMessage(null), toastMsRef.current + TOAST_FADE_MS);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [toastMessage, toastSeq]);

  // Ostatnio zatwierdzony filtr i ostatnia korekcja (typ + parametry) dla poleceń „Powtórz ostatni filtr / ostatnią korekcję”
  const [lastEffects, setLastEffects] = useState<{ filter: LastEffect | null; correction: LastEffect | null }>({ filter: null, correction: null });
  const rememberEffect = useCallback((type: CorrectionType, params: unknown) => {
    const rec: LastEffect = { type, params: JSON.parse(JSON.stringify(params)) };
    setLastEffects((p) => (isFilterType(type) ? { ...p, filter: rec } : { ...p, correction: rec }));
  }, []);

  const startCorrectionEdit = useCallback(
    (layerIndex: number, opts: { type?: CorrectionType; id?: string; onlyActive?: boolean }) => {
      const layer = engine.layers[layerIndex];
      if (!layer) return;
      if (engine.correctionsLocked(layer)) {
        showToast('Nie można dodać korekcji: warstwa jest zablokowana');
        return;
      }
      let target: Layer = layer;
      let correction: Correction | null = null;
      if (opts.type && !opts.id && (layer.isGroup || layer.isAdjustment || opts.onlyActive === false)) {
        // Zaznaczona grupa lub korekcja w stosie: nowa korekcja trafia do stosu i działa na warstwy pod nią
        const r = engine.beginNewAdjustmentEdit(opts.type, opts.onlyActive === false || layer.isAdjustment);
        if (r) {
          target = r.layer;
          correction = r.correction;
        }
      } else {
        correction = engine.beginCorrectionEdit(layer, opts);
      }
      if (!correction) return;
      setStylesDlg(null);
      const wantsHistogram = correction.type === 'levels' || correction.type === 'curves';
      setCorrectionDlg({
        engine,
        layer: target,
        correction,
        isNew: !opts.id,
        histogram: wantsHistogram
          ? target.isAdjustment
            ? engine.computeBackdropHistogram(target)
            : engine.computeLayerHistogram(target, correction.id)
          : null,
        token: Date.now(),
      });
      bumpEngineRevision();
    },
    [engine, showToast, bumpEngineRevision]
  );

  const finishCorrectionEdit = useCallback(
    (commit: boolean) => {
      const dlg = correctionDlg;
      if (!dlg) return;
      if (commit) {
        const c = dlg.layer.corrections.find((x) => x.id === dlg.correction.id);
        const ok = dlg.engine.commitCorrectionEdit();
        if (ok && c) rememberEffect(c.type, c.params);
      } else dlg.engine.cancelCorrectionEdit();
      setCorrectionDlg(null);
      bumpEngineRevision();
    },
    [correctionDlg, bumpEngineRevision, rememberEffect]
  );

  /** Dodaje ponownie ostatni filtr / ostatnią korekcję z tymi samymi parametrami, bez okna dialogowego. */
  const repeatEffect = useCallback(
    (kind: 'filter' | 'correction') => {
      const last = kind === 'filter' ? lastEffects.filter : lastEffects.correction;
      if (!last) {
        showToast(kind === 'filter' ? 'Nie użyto jeszcze żadnego filtru' : 'Nie użyto jeszcze żadnej korekcji');
        return;
      }
      if (correctionDlg) return;
      startCorrectionEdit(engine.activeLayerIndex, { type: last.type, onlyActive: corrOnlyActive });
      if (!engine.hasCorrectionSession) return;
      engine.updateCorrectionLive({ params: JSON.parse(JSON.stringify(last.params)) });
      engine.commitCorrectionEdit();
      setCorrectionDlg(null);
      bumpEngineRevision();
    },
    [lastEffects, correctionDlg, corrOnlyActive, engine, startCorrectionEdit, showToast, bumpEngineRevision]
  );

  const startStylesEdit = useCallback(
    (layerIndex: number) => {
      const layer = engine.layers[layerIndex];
      if (!layer) return;
      if (!engine.canHaveStyles(layer)) {
        showToast('Stylizacje działają tylko na zwykłych warstwach rastrowych');
        return;
      }
      if (engine.correctionsLocked(layer)) {
        showToast('Nie można dodać stylizacji: warstwa jest zablokowana');
        return;
      }
      const hadStyles = !!layer.styles;
      const st = engine.beginStylesEdit(layer);
      if (!st) return;
      setCorrectionDlg(null);
      setStylesDlg({ engine, layer, initial: JSON.parse(JSON.stringify(st)) as LayerStyles, isNew: !hadStyles, token: Date.now() });
      bumpEngineRevision();
    },
    [engine, showToast, bumpEngineRevision]
  );

  const finishStylesEdit = useCallback(
    (commit: boolean) => {
      const dlg = stylesDlg;
      if (!dlg) return;
      if (commit) dlg.engine.commitCorrectionEdit();
      else dlg.engine.cancelCorrectionEdit();
      setStylesDlg(null);
      bumpEngineRevision();
    },
    [stylesDlg, bumpEngineRevision]
  );

  // Sesja edycji zakończona z zewnątrz (cofnięcie, zmiana warstwy, inna operacja na warstwach) zamyka okno
  useEffect(() => {
    if (correctionDlg && (!correctionDlg.engine.hasCorrectionSession || correctionDlg.engine.stylesEditing)) setCorrectionDlg(null);
    if (stylesDlg && !stylesDlg.engine.stylesEditing) setStylesDlg(null);
  }, [correctionDlg, stylesDlg, engineRevision]);

  // Przełączenie na inny dokument zatwierdza edycję trwającą w dokumencie, w którym została rozpoczęta
  useEffect(() => {
    if (correctionDlg && correctionDlg.engine !== engine) {
      correctionDlg.engine.commitCorrectionEdit();
      setCorrectionDlg(null);
    }
  }, [engine, correctionDlg]);

  useEffect(() => {
    if (stylesDlg && stylesDlg.engine !== engine) {
      stylesDlg.engine.commitCorrectionEdit();
      setStylesDlg(null);
    }
  }, [engine, stylesDlg]);

  // ---- Kolory ----
  const [primaryColor, setPrimaryColor] = useState<SKColor>({ r: 255, g: 0, b: 0, a: 255 });
  const [secondaryColor, setSecondaryColor] = useState<SKColor>({ r: 255, g: 255, b: 255, a: 255 });

  // ---- Ustawienia pędzla ----
  // Bieżący pędzel (rozmiar, twardość, odstęp, końcówka, dynamika) wraca po ponownym uruchomieniu
  const savedBrush = useMemo(() => loadCurrentBrush(), []);
  const [brushSettings, setBrushSettings] = useState<BrushSettings>({
    size: 20,
    hardness: 90,
    antiAliasing: true,
    spacing: 15,
    blendMode: 'SrcOver',
    color: { r: 255, g: 0, b: 0, a: 255 },
    ...(savedBrush?.core ?? {}),
  });
  const [brushPresetId, setBrushPresetId] = useState<string>(savedBrush?.presetId ?? 'b-hard');
  const [brushDlgOpen, setBrushDlgOpen] = useState(false);
  useEffect(() => {
    saveCurrentBrush(brushSettings, brushPresetId);
  }, [brushSettings.size, brushSettings.hardness, brushSettings.spacing, brushSettings.antiAliasing, brushSettings.params, brushPresetId]);
  /** Podpis na pasku opcji: nazwa wybranego presetu (z gwiazdką, gdy ustawienia zostały zmienione). */
  const brushPresetLabel = useMemo(() => {
    const p = [...BUILTIN_BRUSHES, ...loadUserBrushes()].find((x) => x.id === brushPresetId);
    return p ? p.name + (sameAsPreset(brushSettings, p) ? '' : ' *') : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brushPresetId, brushSettings.size, brushSettings.hardness, brushSettings.spacing, brushSettings.antiAliasing, brushSettings.params, brushDlgOpen]);

  useEffect(() => {
    setBrushSettings((prev) => ({ ...prev, color: primaryColor }));
  }, [primaryColor]);

  // ---- Ustawienia pędzla korekcyjnego ----
  const [correctionBrushSettings, setCorrectionBrushSettings] = useState<CorrectionBrushSettings>({
    brushType: 'dodge-burn',
    size: 20,
    hardness: 90,
    antiAliasing: true,
    spacing: 15,
    invertAction: false,
  });

  const handleUpdateCorrectionBrushSettings = (newSettings: Partial<CorrectionBrushSettings>) => {
    setCorrectionBrushSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia pędzla podmiany koloru ----
  const [colorReplaceSettings, setColorReplaceSettings] = useState<ColorReplaceSettings>({
    size: 20,
    hardness: 90,
    antiAliasing: true,
    spacing: 15,
    tolerance: 30,
    mode: 'single',
  });

  // ---- Ustawienia Łatki (inpainting) ----
  const [patchSettings, setPatchSettings] = useState<PatchSettings>({ size: 30, hardness: 50, grow: 3, quality: 'normal' });
  const handleUpdatePatchSettings = (newSettings: Partial<PatchSettings>) => {
    setPatchSettings((prev) => ({ ...prev, ...newSettings }));
  };

  const handleUpdateColorReplaceSettings = (newSettings: Partial<ColorReplaceSettings>) => {
    setColorReplaceSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia pieczątki (klonowania) ----
  const [stampSettings, setStampSettings] = useState<StampSettings>({
    size: 30,
    hardness: 85,
    antiAliasing: true,
    spacing: 15,
    blendMode: 'SrcOver',
    sampleSource: 'image',
    sourceMode: 'relative',
  });
  const [stampBasePoint, setStampBasePoint] = useState<{ x: number; y: number } | null>(null);

  const handleUpdateStampSettings = (newSettings: Partial<StampSettings>) => {
    setStampSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia deformacji ----
  const [deformSettings, setDeformSettings] = useState<DeformSettings>({
    actionType: 'expand-shrink',
    size: 60,
    hardness: 50,
    antiAliasing: true,
    spacing: 15,
    invertAction: false,
  });

  const handleUpdateDeformSettings = (newSettings: Partial<DeformSettings>) => {
    setDeformSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia zaznaczania ----
  const [selectionSettings, setSelectionSettings] = useState<SelectionSettings>({
    mode: 'replace',
    constraint: 'normal',
    ratioW: 16,
    ratioH: 9,
    fixedW: 400,
    fixedH: 300,
    feather: 0,
    tolerance: 15,
    wandMode: 'contiguous',
    wandMetric: 'rgb',
    sampleSource: 'image',
    interpolation: settings.get().defaultInterpolation,
    lassoMode: 'freehand',
    magWidth: 10,
    magContrast: 30,
    magFreq: 50,
  });

  const handleUpdateSelectionSettings = (newSettings: Partial<SelectionSettings>) => {
    setSelectionSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia pipety ----
  const [pipetteSettings, setPipetteSettings] = useState<PipetteSettings>({
    sampleSource: 'image',
    sampleDiameter: 1,
    showLoupe: true,
  });

  const handleUpdatePipetteSettings = (newSettings: Partial<PipetteSettings>) => {
    setPipetteSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia gradientu ----
  // Wybrany gradient (własne punkty albo kolor główny → dodatkowy) wraca po ponownym uruchomieniu
  const savedGradient = useMemo(() => loadCurrentGradient(), []);
  const [gradientSettings, setGradientSettings] = useState<GradientSettings>({
    type: 'linear',
    repeat: 'none',
    reverse: false,
    blendMode: 'SrcOver',
    ...(savedGradient.stops ? { stops: savedGradient.stops } : {}),
  });
  const [gradientPresetId, setGradientPresetId] = useState<string>(savedGradient.presetId);
  const [gradientDlgOpen, setGradientDlgOpen] = useState(false);
  useEffect(() => {
    saveCurrentGradient(gradientSettings.stops, gradientPresetId);
  }, [gradientSettings.stops, gradientPresetId]);
  const gradientLabel = useMemo(() => {
    if (!gradientSettings.stops) return 'Kolory';
    const p = [...BUILTIN_GRADIENTS, ...loadUserGradients()].find((x) => x.id === gradientPresetId);
    return p ? p.name + (sameStops(gradientSettings.stops, p.stops) ? '' : ' *') : 'Własny';
  }, [gradientPresetId, gradientSettings.stops, gradientDlgOpen]);

  const handleUpdateGradientSettings = (newSettings: Partial<GradientSettings>) => {
    setGradientSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia figur wektorowych ----
  const [vectorShapeSettings, setVectorShapeSettings] = useState<VectorShapeSettings>({
    shapeKind: 'rect',
    fillMode: 'stroke-and-fill',
    strokeWidth: 4,
    strokeColor: { r: 255, g: 0, b: 0, a: 255 },
    fillColor: { r: 255, g: 255, b: 255, a: 255 },
    strokeCornerJoin: 'miter',
    strokeAlignment: 'center',
    antiAliasing: true,
    hardness: 100,
    blendMode: 'SrcOver',
    cornerRadius: 16,
    starPoints: 5,
    starInnerRatio: 0.45,
    polygonSides: 6,
    arrowHeadWidth: 0.45,
    arrowShaftThickness: 0.35,
  });

  const [smartSettings, setSmartSettings] = useState<SmartObjectSettings>({ width: 400, height: 300, blendMode: 'SrcOver' });
  const handleUpdateSmartSettings = useCallback((n: Partial<SmartObjectSettings>) => setSmartSettings((p) => ({ ...p, ...n })), []);
  const handleUpdateVectorShapeSettings = (newSettings: Partial<VectorShapeSettings>) => {
    setVectorShapeSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // ---- Ustawienia narzędzia tekstu ----
  const [textSettings, setTextSettings] = useState<TextToolSettings>({
    fontFamily: 'Arial',
    fontSize: 32,
    bold: false,
    italic: false,
    underline: false,
    script: 'normal',
    align: 'left',
    lineSpacing: 100,
    letterSpacing: 0,
    padding: 0,
    antiAliasing: true,
    fillMode: 'primary',
    strokeWidth: 0,
    strokeColor: { r: 255, g: 0, b: 0, a: 255 },
    fillColor: { r: 255, g: 255, b: 255, a: 255 },
    blendMode: 'SrcOver',
  });
  // Żądanie zmiany ustawień z paska opcji: edytor tekstu stosuje ją do zaznaczenia lub całego tekstu (id odróżnia kolejne żądania)
  const [textFormatRequest, setTextFormatRequest] = useState<{ id: number; patch: Partial<TextToolSettings> } | null>(null);
  const handleUpdateTextSettings = (patch: Partial<TextToolSettings>) => {
    setTextSettings((prev) => ({ ...prev, ...patch }));
    setTextFormatRequest((prev) => ({ id: (prev?.id ?? 0) + 1, patch }));
  };
  // Synchronizuje pasek opcji ze stylem w miejscu kursora, bez ponownego stosowania go do tekstu
  const handleSyncTextSettings = useCallback((patch: Partial<TextToolSettings>) => {
    setTextSettings((prev) => ({ ...prev, ...patch }));
  }, []);
  const [textFocusTrigger, setTextFocusTrigger] = useState(0);

  // ---- Ustawienia linii i krzywych Beziera ----
  const [lineAndCurveSettings, setLineAndCurveSettings] = useState<LineAndCurveSettings>({
    strokeWidth: 4,
    strokeColor: { r: 255, g: 0, b: 0, a: 255 },
    dashStyle: 'solid',
    startMarker: 'none',
    endMarker: 'none',
    markerSize: 1.0,
    antiAliasing: true,
    hardness: 100,
    blendMode: 'SrcOver',
    lineCap: 'round',
    cornerJoin: 'round',
    fillMode: 'none',
    fillColor: { r: 255, g: 255, b: 255, a: 255 },
    strokeAlignment: 'center',
  });

  const handleUpdateLineAndCurveSettings = (newSettings: Partial<LineAndCurveSettings>) => {
    setLineAndCurveSettings((prev) => ({ ...prev, ...newSettings }));
  };

  // Gradient wypełnienia figur i zamkniętych krzywych: rodzaj, kąt, odwrócenie (punkty = aktualnie wybrany gradient)
  const [fillGradOpts, setFillGradOpts] = useState<FillGradientOpts>(DEFAULT_FILL_GRADIENT_OPTS);
  const fillGradient = useMemo<ShapeGradient>(() => {
    const hex = (c: SKColor) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const stops: GradStop[] = gradientSettings.stops
      ? gradientSettings.stops.map((s) => ({ ...s }))
      : [
          { pos: 0, color: hex(primaryColor), alpha: Math.round((primaryColor.a / 255) * 100) },
          { pos: 100, color: hex(secondaryColor), alpha: Math.round((secondaryColor.a / 255) * 100) },
        ];
    return { ...fillGradOpts, stops };
  }, [fillGradOpts, gradientSettings.stops, primaryColor, secondaryColor]);

  // Wypełnienie teksturą (figury, zamknięte krzywe, wiadro): wzór, skala, kąt; kolory wzoru = kolor główny na dodatkowym
  const [fillTexOpts, setFillTexOpts] = useState<FillTexOpts>(DEFAULT_FILL_TEX_OPTS);
  const fillTexture = useMemo<TextureFill>(() => {
    const css = (c: SKColor) => `rgba(${c.r},${c.g},${c.b},${+(c.a / 255).toFixed(3)})`;
    return { id: fillTexOpts.id, scale: fillTexOpts.scale, angle: fillTexOpts.angle, fg: fillTexOpts.fg ?? css(primaryColor), bg: fillTexOpts.bg ? fillTexOpts.bgc ?? css(secondaryColor) : '' };
  }, [fillTexOpts, primaryColor, secondaryColor]);

  // Obrys i wypełnienie narzędzi wektorowych oraz tekstu podążają za kolorem głównym i dodatkowym
  /** Zmiana ustawień kilku zaznaczonych obiektów wektorowych naraz (ustawiana niżej, po definicji zaznaczenia). */
  const applyMultiRef = useRef<(p: MultiPatch, description: string, key: string) => boolean>(() => false);
  const colorsMountedRef = useRef(false);
  useEffect(() => {
    setVectorShapeSettings((prev) => ({ ...prev, strokeColor: primaryColor, fillColor: secondaryColor }));
    setLineAndCurveSettings((prev) => ({ ...prev, strokeColor: primaryColor, fillColor: secondaryColor }));
    setTextSettings((prev) => ({ ...prev, strokeColor: primaryColor, fillColor: secondaryColor }));
    // zaznaczonych kilka obiektów: kolor wpływa na wszystkie, tak jak na pojedynczy otwarty obiekt
    if (colorsMountedRef.current) applyMultiRef.current({ strokeColor: primaryColor, fillColor: secondaryColor }, 'Zmiana koloru obiektów', 'multi-color');
    colorsMountedRef.current = true;
  }, [primaryColor, secondaryColor]);

  // Gradient i tekstura z paska opcji trafiają do ustawień narzędzi (osobno od kolorów, żeby otwarcie obiektu
  // z własnym gradientem / teksturą nie nadpisywało jego kolorów obrysu i wypełnienia)
  useEffect(() => {
    setVectorShapeSettings((prev) => ({ ...prev, fillGradient, fillTexture }));
    setLineAndCurveSettings((prev) => ({ ...prev, fillGradient, fillTexture }));
  }, [fillGradient, fillTexture]);

  // Zmiana koloru głównego / dodatkowego przez użytkownika wraca do kolorów wzoru z tych kolorów
  useEffect(() => {
    setFillTexOpts((o) => (o.fg !== undefined || o.bgc !== undefined ? { ...o, fg: undefined, bgc: undefined } : o));
  }, [primaryColor, secondaryColor]);

  /**
   * Po otwarciu obiektu wektorowego (kliknięcie w niego) pasek opcji pokazuje jego gradient i teksturę, a nie ostatnio
   * wybrane: rodzaj, kąt, odwrócenie i punkty gradientu oraz wzór, skalę, kąt, tło i kolory tekstury.
   */
  const adoptObjectFill = (s: { fillGradient?: ShapeGradient; fillTexture?: TextureFill }) => {
    const g = s.fillGradient;
    if (g && g.stops?.length >= 2) {
      const stops = g.stops.map((x) => ({ ...x }));
      setFillGradOpts({ type: g.type, angle: g.angle, reverse: g.reverse });
      setGradientSettings((prev) => ({ ...prev, stops }));
      const preset = [...BUILTIN_GRADIENTS, ...loadUserGradients()].find((x) => sameStops(stops, x.stops));
      setGradientPresetId(preset ? preset.id : '');
    }
    const t = s.fillTexture;
    if (t) setFillTexOpts((o) => ({ ...o, id: t.id, scale: t.scale, angle: t.angle, bg: !!t.bg, fg: t.fg, bgc: t.bg || undefined }));
  };
  const handleObjectVectorShapeSettings = (n: Partial<VectorShapeSettings>) => {
    handleUpdateVectorShapeSettings(n);
    adoptObjectFill(n);
  };
  const handleObjectLineAndCurveSettings = (n: Partial<LineAndCurveSettings>) => {
    handleUpdateLineAndCurveSettings(n);
    adoptObjectFill(n);
  };

  // ---- Sesja wektorowa (linia, krzywa, figura) ----
  const [isLiveVectorSessionActive, setIsLiveVectorSessionActive] = useState(false);
  const [liveVectorCommitTrigger, setLiveVectorCommitTrigger] = useState(0);
  const [liveVectorCancelTrigger, setLiveVectorCancelTrigger] = useState(0);
  const [penCloseToggleTrigger, setPenCloseToggleTrigger] = useState(0);
  const [penInfo, setPenInfo] = useState({ active: false, closed: false, count: 0 });

  // ---- Narzędzia ----
  const [activeTool, setActiveToolRaw] = useState<ToolType>('brush');
  const [guideAxis, setGuideAxis] = useState<'h' | 'v'>('v');
  const snapEnabled = cfg.snap;
  const setSnapEnabled = settingState('snap');
  const guidesVisible = cfg.guides;
  const setGuidesVisible = settingState('guides');
  /** Siatka pikseli (przy dużym powiększeniu) i linijki na krawędziach obszaru rysowania */
  const gridVisible = cfg.grid;
  const setGridVisible = settingState('grid');
  const rulersVisible = cfg.rulers;
  const setRulersVisible = settingState('rulers');
  /** „Pokazuj efekty”: wyłączone ukrywa na płótnie korekcje, filtry i stylizacje (dane warstw bez zmian, eksport zawsze z efektami). Nie jest zapamiętywane. */
  const [effectsVisible, setEffectsVisibleState] = useState(true);
  const setEffectsVisible = (v: boolean | ((p: boolean) => boolean)) => {
    const next = typeof v === 'function' ? v(!fxView.hidden) : v;
    fxView.hidden = !next;
    setEffectsVisibleState(next);
    for (const t of tabsRef.current) t.engine.refreshEffectsView();
    bumpEngineRevision();
  };
  const [rightTab, setRightTab] = useState<'color' | 'props' | 'nav'>('color');
  // Wysokość górnego panelu po prawej (Kolor / Właściwości / Nawigator): stała, zapamiętywana; zawartość przewija się suwakiem
  const RIGHT_TOP_KEY = 'figura.rightTopH.v1';
  const RIGHT_TOP_DEFAULT = 400;
  const [rightTopH, setRightTopH] = useState<number>(() => {
    const v = Number(persist.get(RIGHT_TOP_KEY));
    return Number.isFinite(v) && v >= 100 ? v : RIGHT_TOP_DEFAULT;
  });
  const rightColRef = useRef<HTMLDivElement>(null);
  // Tab w głównym oknie chowa / przywraca panele po prawej, pasek narzędzi i pasek opcji narzędzia (stan elementów zostaje)
  const [uiHidden, setUiHidden] = useState(false);
  const startRightSplit = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = rightTopH;
    let last = startH;
    const clamp = (h: number) => {
      const total = rightColRef.current?.clientHeight ?? 800;
      return Math.round(Math.max(100, Math.min(total - 140, h)));
    };
    const move = (ev: PointerEvent) => {
      last = clamp(startH + ev.clientY - startY);
      setRightTopH(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      persist.set(RIGHT_TOP_KEY, String(last));
    };
    document.body.style.cursor = 'row-resize';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // Rozmiar obszaru płótna na ekranie (dla ramki widoku w Nawigatorze)
  const [viewSize, setViewSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [bottomTab, setBottomTab] = useState<'layers' | 'channels' | 'history'>('layers');
  const [propsState, setPropsState] = useState<{ desc: PropsDescriptor; api: PropsApi | null }>({ desc: null, api: null });
  const handlePropertiesChange = useCallback((desc: PropsDescriptor, api: PropsApi) => setPropsState({ desc, api }), []);
  // Rodzaj otwartej sesji edycji obiektu wektorowego z narzędzia Manipulacja (decyduje o opcjach narzędzia)
  const [vectorEditKind, setVectorEditKind] = useState<'line' | 'bezier' | 'shapes' | 'text' | 'smart-object' | null>(null);
  const activeIsVector = !!engine.getActiveLayer()?.vectorTarget;
  // Żądanie otwarcia obiektu wektorowego do edycji (kliknięcie wiersza w panelu warstw); n odróżnia kolejne żądania
  const [vectorEditRequest, setVectorEditRequest] = useState<{ n: number; layerIndex: number; id: string } | null>(null);
  /** Wklejony obiekt do otwarcia na płótnie jak świeżo narysowany. */
  const [vectorPasteRequest, setVectorPasteRequest] = useState<{ n: number; object: VectorObject } | null>(null);
  /** Wybiera narzędzie z uwzględnieniem rodzaju aktywnej warstwy (wektorowa ma własny zestaw narzędzi); niedozwolone narzędzie jest odrzucane z powiadomieniem. */
  const setActiveTool = useCallback(
    (tool: ToolType) => {
      const vec = !!engine.getActiveLayer()?.vectorTarget;
      if (vec && !VECTOR_LAYER_TOOLS.has(tool)) {
        showToast('Warstwa wektorowa: dostępne są tylko narzędzia obiektów wektorowych');
        return;
      }
      if (!vec && VECTOR_ONLY_TOOLS.has(tool)) {
        showToast('To narzędzie działa tylko na warstwie wektorowej');
        return;
      }
      setActiveToolRaw(tool);
    },
    [engine, showToast]
  );
  // Narzędzie spoza zestawu aktywnej warstwy (wektorowej lub rastrowej) jest zastępowane domyślnym
  useEffect(() => {
    if (activeIsVector && !VECTOR_LAYER_TOOLS.has(activeTool)) setActiveToolRaw('vector-select');
    else if (!activeIsVector && VECTOR_ONLY_TOOLS.has(activeTool)) setActiveToolRaw('brush');
  }, [activeIsVector, activeTool]);
  // Przełączenie na zakładkę z aktywną warstwą rastrową przy narzędziu obiektu inteligentnego zmienia je na pędzel.
  // Po powrocie do zakładki, z której narzędzie zostało w ten sposób zabrane (np. po wstawieniu obiektu otwiera się jego zakładka),
  // wraca narzędzie obiektu inteligentnego. Efekt następuje po efekcie powyżej, więc jego ustawienie narzędzia ma pierwszeństwo.
  const prevTabRef = useRef(activeTabId);
  const smartToolLeftRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const prev = prevTabRef.current;
    prevTabRef.current = activeTabId;
    if (prev === activeTabId) return;
    if (activeTool === 'smart-object' && !activeIsVector) {
      smartToolLeftRef.current.add(prev);
      setActiveToolRaw('brush');
    } else if (smartToolLeftRef.current.delete(activeTabId) && activeIsVector && (activeTool === 'brush' || activeTool === 'vector-select')) {
      setActiveToolRaw('smart-object');
    }
    // Tylko przy zmianie zakładki
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId]);

  // Zaznaczenie obiektów wektorowych istnieje tylko przy narzędziu Manipulacja
  useEffect(() => {
    if (activeTool !== 'vector-select' && engine.vec.getSelection()) {
      engine.vec.clearSelection();
      bumpEngineRevision();
    }
  }, [activeTool, engine, bumpEngineRevision]);

  // ---- Widok (powiększenie i przesunięcie) ----
  // Każda zakładka ma własne powiększenie i przesunięcie: zmiana widoku w jednym dokumencie nie rusza pozostałych
  const [views, setViews] = useState<Record<string, TabView>>((): Record<string, TabView> => (settings.get().startupMode === 'empty' ? {} : { tab_1: { zoom: 1, pan: ZERO_PAN } }));
  const activeView = views[activeTabId];
  const zoom = activeView?.zoom ?? 1;
  const panOffset = activeView?.pan ?? ZERO_PAN;
  const viewAngle = activeView?.angle ?? 0;
  const viewFlip = !!activeView?.flip;
  const setZoom = useCallback((z: number | ((prev: number) => number)) => {
    const id = activeTabIdRef.current;
    setViews((prev) => {
      const cur = prev[id] ?? { zoom: 1, pan: ZERO_PAN };
      const next = typeof z === 'function' ? z(cur.zoom) : z;
      return next === cur.zoom && prev[id] ? prev : { ...prev, [id]: { ...cur, zoom: next } };
    });
  }, []);
  const setPanOffset = useCallback((p: { x: number; y: number }) => {
    const id = activeTabIdRef.current;
    setViews((prev) => {
      const cur = prev[id] ?? { zoom: 1, pan: ZERO_PAN };
      return prev[id] && cur.pan.x === p.x && cur.pan.y === p.y ? prev : { ...prev, [id]: { ...cur, pan: p } };
    });
  }, []);
  /** Ustawia obrót widoku aktywnej zakładki (stopnie); wartość jest normalizowana do −180..180. */
  const setViewAngle = useCallback((a: number | ((prev: number) => number)) => {
    const id = activeTabIdRef.current;
    setViews((prev) => {
      const cur = prev[id] ?? { zoom: 1, pan: ZERO_PAN };
      const next = normAngle(typeof a === 'function' ? a(cur.angle ?? 0) : a);
      return next === (cur.angle ?? 0) && prev[id] ? prev : { ...prev, [id]: { ...cur, angle: next } };
    });
  }, []);
  const toggleViewFlip = useCallback(() => {
    const id = activeTabIdRef.current;
    setViews((prev) => {
      const cur = prev[id] ?? { zoom: 1, pan: ZERO_PAN };
      return { ...prev, [id]: { ...cur, flip: !cur.flip } };
    });
  }, []);
  const resetViewRotation = useCallback(() => {
    const id = activeTabIdRef.current;
    setViews((prev) => {
      const cur = prev[id];
      return cur && ((cur.angle ?? 0) !== 0 || cur.flip) ? { ...prev, [id]: { ...cur, angle: 0, flip: false } } : prev;
    });
  }, []);
  /** Ustawia widok konkretnej zakładki (także takiej, która dopiero staje się aktywna). */
  const setViewOf = useCallback((id: string, zoomValue: number) => {
    setViews((prev) => ({ ...prev, [id]: { ...prev[id], zoom: zoomValue, pan: ZERO_PAN } }));
  }, []);

  const ZOOM_MIN = 0.05;
  const ZOOM_MAX = 25;
  /** Ustawia powiększenie tak, by prostokąt dokumentu (x, y, w, h) mieścił się w widoku, i wyśrodkowuje go. */
  const fitRect = (x: number, y: number, w: number, h: number) => {
    const vw = viewSize.width;
    const vh = viewSize.height;
    if (vw <= 0 || vh <= 0 || w <= 0 || h <= 0) return;
    const margin = 24;
    // przy obróconym widoku prostokąt zajmuje w widoku obszar opisany na nim po obrocie
    const ar = (normAngle(viewAngle) * Math.PI) / 180;
    const rw = Math.abs(w * Math.cos(ar)) + Math.abs(h * Math.sin(ar));
    const rh = Math.abs(w * Math.sin(ar)) + Math.abs(h * Math.cos(ar));
    const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.min((vw - margin * 2) / rw, (vh - margin * 2) / rh)));
    const zr = Math.floor(z * 1000) / 1000;
    setZoom(zr);
    setPanOffset({ x: -(x + w / 2 - engine.width / 2) * zr, y: -(y + h / 2 - engine.height / 2) * zr });
  };
  const viewFitWindow = () => fitRect(0, 0, engine.width, engine.height);
  const viewFitSelection = () => {
    const b = engine.selectionManager.getSelectionBounds();
    if (b) fitRect(b.left, b.top, b.width, b.height);
  };
  const viewZoomIn = () => setZoom((z) => Math.min(ZOOM_MAX, Number((z * (1 + settings.get().zoomStep / 100)).toFixed(3))));
  const viewZoomOut = () => setZoom((z) => Math.max(ZOOM_MIN, Number((z / (1 + settings.get().zoomStep / 100)).toFixed(3))));
  const viewActualSize = () => {
    setZoom(1.0);
    setPanOffset(ZERO_PAN);
  };
  /** Najnowsze działania widoku dla obsługi klawiatury (efekt klawiszy nie zależy od rozmiaru widoku). */
  const viewActRef = useRef({ viewFitWindow, viewZoomIn, viewZoomOut, viewActualSize });
  viewActRef.current = { viewFitWindow, viewZoomIn, viewZoomOut, viewActualSize };

  const [isNewDocModalOpen, setIsNewDocModalOpen] = useState(false);

  const handleUpdateBrushSettings = (newSettings: Partial<BrushSettings>) => {
    setBrushSettings((prev) => ({ ...prev, ...newSettings }));
  };

  /** Szybka regulacja rozmiaru, twardości, odstępów i krycia aktywnego narzędzia pędzlowego (mysz i klawiatura). */
  const adjustBrushParams = useCallback((tool: ToolType, f: BrushAdjustFns) => {
    const apply = <T extends { size: number; hardness: number; spacing: number }>(s: T): T => ({
      ...s,
      ...(f.size ? { size: clampSize(f.size(s.size)) } : {}),
      ...(f.hardness ? { hardness: clampPct(f.hardness(s.hardness)) } : {}),
      ...(f.spacing ? { spacing: clampSpacing(f.spacing(s.spacing)) } : {}),
    });
    // krycie (w narzędziach: Intensywność, Krycie) to alfa koloru głównego, wspólna dla wszystkich narzędzi pędzlowych
    if (f.opacity && supportsOpacity(tool)) {
      const fo = f.opacity;
      setPrimaryColor((prev) => ({ ...prev, a: pctToAlpha(Math.max(1, fo(alphaToPct(prev.a)))) }));
    }
    if (tool === 'brush' || tool === 'eraser') {
      setBrushSettings(apply);
    } else if (tool === 'correction-brush') setCorrectionBrushSettings(apply);
    else if (tool === 'color-replace') setColorReplaceSettings(apply);
    else if (tool === 'stamp') setStampSettings(apply);
    else if (tool === 'deform') setDeformSettings(apply);
    else if (tool === 'patch') setPatchSettings((s) => ({ ...s, ...(f.size ? { size: clampSize(f.size(s.size)) } : {}), ...(f.hardness ? { hardness: clampPct(f.hardness(s.hardness)) } : {}) }));
  }, []);

  /** Składa dokument obiektu inteligentnego do jednej bitmapy i zapisuje go w obiekcie dokumentu nadrzędnego; nic nie robi, gdy zawartość się nie zmieniła. */
  const flushSmartTab = useCallback((tab: DocumentTab | undefined): void => {
    if (!tab?.smart) return;
    const parent = tabsRef.current.find((t) => t.id === tab.smart!.parentTabId);
    if (!parent) return;
    const fig = tab.engine.saveToFigFile(false);
    if (fig === tab.smart.origFig) return;
    const canvas = tab.engine.getCompositeFlatCanvas();
    const png = canvas.toDataURL('image/png');
    registerSmartBitmap(png, canvas);
    if (parent.engine.vec.updateSmartContent(tab.smart.layerId, tab.smart.objectId, fig, png)) {
      tab.smart.origFig = fig;
      parent.engine.metaRevision++;
      if (parent.id === activeTabIdRef.current) bumpEngineRevision();
    }
  }, [bumpEngineRevision]);

  /** Otwiera zawartość obiektu inteligentnego w osobnej zakładce tuż za zakładką nadrzędną albo przełącza na już otwartą. */
  const handleOpenSmartObject = useCallback((layerId: string, objectId: string) => {
    const cur = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    if (!cur) return;
    cur.engine.finishOpenSessions();
    // „Obraz z dysku” nie ma zakładki: dwuklik przywraca dostęp do pliku albo pozwala wskazać inny
    const dobj = cur.engine.vec.findDiskImage(layerId, objectId);
    if (dobj?.disk) {
      void reconnectDiskImage(dobj.disk).then((ref) => {
        if (ref && cur.engine.vec.relinkDiskImage(layerId, objectId, ref)) bumpEngineRevision();
      });
      return;
    }
    const existing = tabsRef.current.find((t) => t.smart && t.smart.parentTabId === cur.id && t.smart.objectId === objectId);
    if (existing) {
      setActiveTabId(existing.id);
      bumpEngineRevision();
      return;
    }
    const obj = cur.engine.vec.findSmart(layerId, objectId);
    if (!obj) return;
    void (async () => {
      const child = new GraphicEngine('Obiekt inteligentny.ryc', obj.docW, obj.docH);
      child.dpi = cur.engine.dpi;
      if (obj.fig) {
        const ok = await child.loadFromFigFile(obj.fig);
        if (!ok) child.initTransparentDocument();
      } else {
        child.initTransparentDocument();
      }
      const tab: DocumentTab = {
        id: `tab_${Date.now()}`,
        title: `Obiekt inteligentny`,
        engine: child,
        smart: { parentTabId: cur.id, layerId, objectId, origFig: child.saveToFigFile(false) },
      };
      setTabs((prev) => {
        const at = prev.findIndex((t) => t.id === cur.id);
        let ins = at + 1;
        while (ins < prev.length && prev[ins].smart?.parentTabId === cur.id) ins++;
        return [...prev.slice(0, ins), tab, ...prev.slice(ins)];
      });
      setViewOf(tab.id, initialZoomFor(child.width, child.height));
      setActiveTabId(tab.id);
      bumpEngineRevision();
    })();
  }, [bumpEngineRevision, setViewOf]);

  /** Zwraca tytuł zakładki; zakładka obiektu inteligentnego nosi nazwę obiektu z dokumentu nadrzędnego i zmienia się razem z nią. */
  const smartTabTitle = (t: DocumentTab): string => {
    if (!t.smart) return t.title;
    const parent = tabs.find((x) => x.id === t.smart!.parentTabId);
    const obj = parent ? parent.engine.vec.findSmart(t.smart.layerId, t.smart.objectId) : null;
    return obj ? vectorObjectLabel(obj) : t.title;
  };

  useEffect(() => {
    setDiskReadyHook((key) => {
      for (const t of tabsRef.current) t.engine.vec.refreshDiskImage(key);
      bumpEngineRevision();
    });
    return () => setDiskReadyHook(null);
  }, [bumpEngineRevision]);

  // ---- Czcionki systemowe ----
  // Czcionki, których brakowało w otwartym dokumencie (po nazwie): gdy użytkownik je zainstaluje, teksty odświeżają się same
  const missingFontsRef = useRef(new Map<GraphicEngine, Set<string>>());
  const reportMissingFonts = (eng: GraphicEngine, docName: string) => {
    const missing = eng.vec.usedFontFamilies().filter((f) => !isFontAvailable(f));
    if (missing.length === 0) return;
    missingFontsRef.current.set(eng, new Set(missing));
    const list = missing.length > 3 ? `${missing.slice(0, 3).join(', ')} i ${missing.length - 3} więcej` : missing.join(', ');
    showToast(`W „${docName}” użyto czcionek, których nie ma w tym komputerze: ${list}. Teksty mają czcionkę zastępczą, ale nazwy są zachowane w pliku, więc po zainstalowaniu czcionki wrócą do właściwego wyglądu.`, 9000);
  };
  useEffect(() => {
    // katalog czcionek wczytuje się dopiero przy pierwszym użyciu listy czcionek (pierwsze wejście w narzędzie Tekst), a nie przy starcie
    setFontsChangedHook(() => {
      clearTextCaches();
      const back: string[] = [];
      for (const t of tabsRef.current) {
        t.engine.vec.refreshFonts();
        const miss = missingFontsRef.current.get(t.engine);
        if (miss) {
          for (const f of [...miss]) {
            if (isFontAvailable(f)) {
              miss.delete(f);
              back.push(f);
            }
          }
          if (miss.size === 0) missingFontsRef.current.delete(t.engine);
        }
      }
      if (back.length) showToast(`Czcionka ${[...new Set(back)].join(', ')} jest już dostępna: teksty zostały odświeżone`, 5000);
      bumpEngineRevision();
    });
    return () => setFontsChangedHook(null);
  }, [bumpEngineRevision, showToast]);

  /** Ponownie wczytuje z dysku wszystkie obrazy z dysku użyte w bieżącym dokumencie (po zmianie plików w czasie pracy). */
  const refreshDiskImages = useCallback(() => {
    const seen = new Set<string>();
    for (const l of engine.layers) {
      for (const o of [...l.vectorObjects, ...l.maskObjects]) {
        if (o.kind === 'smart' && o.disk && !seen.has(o.disk.key)) {
          seen.add(o.disk.key);
          void ensureDiskImage(o.disk, true);
        }
      }
    }
    showToast(seen.size ? `Odświeżanie obrazów z dysku: ${seen.size}` : 'W dokumencie nie ma obrazów z dysku.');
  }, [engine, showToast]);

  /** „Obraz z dysku”: okno wyboru pliku, potem wstawienie obiektu jak świeżo narysowanego (z uchwytami, na wierzchu). */
  const insertDiskImage = useCallback(async () => {
    const act = engine.getActiveLayer();
    if (!act || !act.vectorTarget || act.locked || !act.ownVisible) {
      showToast('Obraz z dysku można wstawić tylko do widocznej, odblokowanej warstwy wektorowej.');
      return;
    }
    const ref = await pickDiskImage();
    if (!ref) {
      const why = takeDiskPickError();
      if (why) showToast(`Nie udało się wczytać obrazu: ${why}`);
      return;
    }
    if (engine.getActiveLayer() !== act) return;
    engine.finishOpenSessions();
    engine.vec.settle();
    engine.vec.clearSelection();
    const fit = Math.min(1, (engine.width * 0.6) / ref.w, (engine.height * 0.6) / ref.h);
    const obj: VectorObject = {
      id: newVectorId(), name: null, visible: true, kind: 'smart',
      center: { x: engine.width / 2, y: engine.height / 2 },
      width: Math.max(1, ref.w * fit), height: Math.max(1, ref.h * fit), angle: 0, flipX: false, flipY: false,
      docW: ref.w, docH: ref.h, fig: null, png: null, disk: ref, settings: { blendMode: smartSettings.blendMode },
    };
    setVectorPasteRequest((r) => ({ n: (r?.n ?? 0) + 1, object: obj }));
    setActiveToolRaw('smart-object');
    bumpEngineRevision();
  }, [engine, showToast, bumpEngineRevision, smartSettings.blendMode]);

  useEffect(() => {
    setSmartReadyHook(() => {
      for (const t of tabsRef.current) for (const l of t.engine.layers) if (l.isVector) t.engine.vec.rebuildAll(l);
      bumpEngineRevision();
    });
    return () => setSmartReadyHook(null);
  }, [bumpEngineRevision]);

  const handleSelectTab = (id: string) => {
    if (id !== activeTabId) {
      engine.finishOpenSessions();
      flushSmartTab(tabs.find((t) => t.id === activeTabId));
    }
    // Widok (powiększenie i przesunięcie) zostaje zapamiętany osobno dla każdej zakładki
    setActiveTabId(id);
    bumpEngineRevision();
  };

  /** Logo w pasku tytułu: wychodzi z edycji do ekranu powitalnego, nie zamykając żadnego dokumentu (zakładki zostają na pasku). */
  const goToWelcome = () => {
    if (!activeTab) return;
    engine.finishOpenSessions();
    flushSmartTab(activeTab);
    setWelcomeOpen(true);
    bumpEngineRevision();
  };

  /**
   * Zatwierdza wszystko, co jest w toku w aktywnej zakładce (rysowany obiekt, przekształcenie, gradient, wiadro),
   * zanim aktywna stanie się inna zakładka. Dzięki temu rozpoczęty obiekt zostaje w dokumencie, w którym go zaczęto.
   */
  const leaveActiveTab = () => {
    const cur = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    if (!cur) return;
    cur.engine.finishOpenSessions();
    flushSmartTab(cur);
  };

  const handleCloseTab = (id: string) => {
    const tabsNow = tabsRef.current;
    const closing = tabsNow.find((t) => t.id === id);
    if (!closing) return;
    closing?.engine.finishOpenSessions();
    flushSmartTab(closing);
    // Zamknięcie dokumentu zamyka też jego obiekty inteligentne (ich zawartość jest już zapisana w obiektach)
    const dropped = new Set<string>([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of tabsNow) if (t.smart && dropped.has(t.smart.parentTabId) && !dropped.has(t.id)) { dropped.add(t.id); grew = true; }
    }
    for (const t of tabsNow) if (dropped.has(t.id) && t.id !== id) flushSmartTab(t);
    const remaining = tabsNow.filter((t) => !dropped.has(t.id));
    dropBackups([...dropped]);
    setTabs(remaining);
    setViews((prev) => {
      const next = { ...prev };
      for (const d of dropped) delete next[d];
      return next;
    });
    if (dropped.has(activeTabIdRef.current)) {
      // Zamknięcie ostatniej zakładki zostawia pusty obszar roboczy (bez aktywnego dokumentu)
      const back = closing.smart && remaining.find((t) => t.id === closing.smart!.parentTabId);
      setActiveTabIdRaw((back ?? remaining[0])?.id ?? ''); // bez gaszenia ekranu powitalnego: zamknięcie zakładki z poziomu powitalnego go nie zamyka
    }
    bumpEngineRevision();
  };

  const handleCreateNewDocument = (title: string, width: number, height: number, dpi: number = 96) => {
    leaveActiveTab();
    const newDoc = new GraphicEngine(title, width, height);
    newDoc.dpi = dpi;
    const bgMode = settings.get().newDocBackground;
    if (bgMode !== 'white') newDoc.initDefaultLayers(bgMode === 'none' ? 'none' : { r: secondaryColor.r, g: secondaryColor.g, b: secondaryColor.b });
    const newTab: DocumentTab = {
      id: `tab_${Date.now()}`,
      title: title.replace(/\.(ryc|fig)$/, ''),
      engine: newDoc,
      file: null,
      savedMark: newDoc.historyMark(),
      savedMeta: newDoc.metaRevision,
    };
    setTabs((prev) => [...prev, newTab]);

    const maxDim = Math.max(width, height);
    setViewOf(newTab.id, maxDim >= 3000 ? 0.25 : maxDim >= 1800 ? 0.4 : maxDim >= 1200 ? 0.7 : 1.0);
    setActiveTabId(newTab.id);
    bumpEngineRevision();
  };

  /** Karta „Ulubione formaty” na ekranie powitalnym: od razu nowy dokument o zapamiętanym rozmiarze i dpi, z jednostką formatu jako bieżącą. */
  const handleCreateFromFavorite = (f: FavoriteFormat) => {
    const { w, h } = favoritePx(f);
    const err = GraphicEngine.checkDocSize(w, h);
    if (err) {
      showToast(`Nie można utworzyć dokumentu z tego formatu: ${err}`);
      return;
    }
    setLengthUnit(f.unit);
    handleCreateNewDocument(`obraz${tabs.length + 1}.ryc`, w, h, f.dpi);
  };

  // ---------------------------------------------------------------------------------------------
  // Plik: otwieranie, zapis, eksport, zamykanie. Te same reguły w przeglądarce i w Tauri, różnice kryje `platform`.
  // ---------------------------------------------------------------------------------------------
  const tabSeq = useRef(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [unsavedDlg, setUnsavedDlg] = useState<{ names: string[]; action: 'close' | 'exit'; resolve: (a: UnsavedAnswer) => void } | null>(null);
  const [recentList, setRecentList] = useState<RecentItem[]>(() => recents.list());
  const favoriteList = useFavoriteFormats();
  useEffect(() => recents.subscribe(() => setRecentList(recents.list())), []);
  /** Trwa pytanie o zapis albo zamykanie: kolejne próby zamknięcia są ignorowane. */
  const closingRef = useRef(false);
  /** Program się zamyka: `beforeunload` nie pyta już o niezapisane zmiany. */
  const exitingRef = useRef(false);

  const [missingRecent, setMissingRecent] = useState<RecentItem | null>(null);
  const handleOpenFilePicker = () => void handleOpen();

  /** Dodaje gotowy silnik jako nową zakładkę i ją uaktywnia. */
  const addDocumentTab = (eng: GraphicEngine, title: string, file: FileRef | null, extra?: { size?: number | null; savedAt?: number | null; dirty?: boolean }) => {
    leaveActiveTab();
    const tab: DocumentTab = {
      id: `tab_${Date.now()}_${tabSeq.current++}`,
      title,
      engine: eng,
      file,
      savedMark: eng.historyMark(),
      // dirty: dokument przywrócony z kopii zapasowej jest od razu „niezapisany”
      savedMeta: extra?.dirty ? -1 : eng.metaRevision,
      savedAt: extra?.savedAt ?? null,
      fileSize: extra?.size ?? null,
    };
    setTabs((prev) => [...prev, tab]);
    setViewOf(tab.id, initialZoomFor(eng.width, eng.height));
    setActiveTabId(tab.id);
    bumpEngineRevision();
    return tab;
  };

  /** Otwiera obraz rastrowy jako nowy dokument (jedna warstwa, rozmiar obrazu). */
  const openImageBytes = async (data: Uint8Array, baseName: string): Promise<boolean> => {
    const url = URL.createObjectURL(new Blob([data as BlobPart]));
    try {
      // duży plik: komunikat na czas dekodowania i budowy dokumentu (ukrywany przed ewentualnym komunikatem o błędzie)
      await withBusyToast('Wczytywanie obrazu… Zaczekaj, duży plik chwilę potrwa', data.length, async () => {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = () => rej(new Error('decode'));
          i.src = url;
        });
        const doc = new GraphicEngine(baseName, img.naturalWidth || img.width, img.naturalHeight || img.height);
        doc.initDefaultLayers('none');
        doc.importImage(img, baseName);
        // obraz jest jedyną warstwą: pusta „Warstwa 1” z inicjalizacji i historia importu są zbędne
        doc.layers.splice(0, 1);
        doc.activeLayerIndex = 0;
        doc.clearHistory();
        const dpi = sniffDpi(data);
        if (dpi && dpi > 1 && dpi < 5000) doc.dpi = dpi;
        addDocumentTab(doc, baseName, null, { size: data.length });
      });
      return true;
    } catch {
      showToast(`Nie udało się wczytać obrazu „${baseName}”`);
      return false;
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  /** Otwiera wczytany plik: .ryc jako dokument, obraz jako nowy dokument. */
  const openFileData = async (f: OpenedFile): Promise<boolean> => {
    const name = f.ref.name;
    const lower = name.toLowerCase();
    const base = name.replace(/\.[^/.]+$/, '');
    if (f.ref.path) {
      const existing = tabsRef.current.find((t) => t.file?.path === f.ref.path);
      if (existing) {
        leaveActiveTab();
        setActiveTabId(existing.id);
        bumpEngineRevision();
        return true;
      }
    }
    if (lower.endsWith('.ryc') || lower.endsWith('.json')) {
      const eng = new GraphicEngine(name, 800, 600);
      let ok = false;
      try {
        ok = await withBusyToast('Otwieranie pliku… Zaczekaj, duży plik chwilę potrwa', f.data.length, () => eng.loadFromFigFile(new TextDecoder().decode(f.data)));
      } catch {
        ok = false;
      }
      if (!ok) {
        showToast(`Nie udało się otworzyć „${name}” (plik uszkodzony lub w nieobsługiwanym formacie)`);
        return false;
      }
      addDocumentTab(eng, base, f.ref, { size: f.data.length, savedAt: f.modified ?? null });
      reportMissingFonts(eng, base);
      void recents.add(f.ref).then(() => queueRecentThumb(f.ref, eng));
      return true;
    }
    if (lower.endsWith('.pdn')) return openPdnBytes(f.data, base);
    if (lower.endsWith('.psd') || lower.endsWith('.psb')) return openPsdBytes(f.data, base, lower.endsWith('.psb') ? 'psb' : 'psd');
    return openImageBytes(f.data, base);
  };

  /** Import pliku Paint.NET: nowy dokument z warstwami (nazwa, widoczność, krycie, tryb mieszania). Nie wiąże go z plikiem .pdn, więc zapis pyta o miejsce i tworzy .ryc. */
  const openPdnBytes = async (data: Uint8Array, base: string): Promise<boolean> => {
    try {
      const unsupported = await withBusyToast('Importowanie pliku Paint.NET… Zaczekaj, duży plik chwilę potrwa', data.length, async () => {
        const doc = await parsePdn(data);
        const { json, unsupported } = pdnToProjectJson(doc, base);
        const eng = new GraphicEngine(`${base}.ryc`, doc.width, doc.height);
        if (!(await eng.loadFromFigFile(json))) throw new Error('nie udało się zbudować dokumentu');
        addDocumentTab(eng, base, null, { dirty: true });
        return unsupported;
      });
      if (unsupported.length) showToast(`Tryb mieszania bez odpowiednika w Figurze: ${unsupported.join(', ')}. Warstwy dostały tryb Normalny.`);
      return true;
    } catch (e: any) {
      showToast(`Nie udało się zaimportować „${base}.pdn”: ${e?.message ?? e}`);
      return false;
    }
  };

  /**
   * Import pliku Photoshopa (.psd, .psb): nowy dokument z warstwami, grupami, maskami, korekcjami, stylami i tekstem (patrz core/PsdImport.ts).
   * Podobnie jak przy Paint.NET dokument nie jest związany z plikiem źródłowym, więc zapis pyta o miejsce i tworzy .ryc.
   */
  const openPsdBytes = async (data: Uint8Array, base: string, ext: string): Promise<boolean> => {
    try {
      const notes = await withBusyToast('Importowanie pliku Photoshopa… Zaczekaj, duży plik chwilę potrwa', data.length, async () => {
        const res = await importPsd(data, base);
        const eng = new GraphicEngine(`${base}.ryc`, res.width, res.height);
        if (!(await eng.loadFromFigFile(res.json))) throw new Error('nie udało się zbudować dokumentu');
        addDocumentTab(eng, base, null, { dirty: true });
        reportMissingFonts(eng, base);
        return res.notes;
      });
      if (notes.length) showToast(`Import ${base}.${ext}: ${notes.slice(0, 4).join('; ')}${notes.length > 4 ? ` … (+${notes.length - 4})` : ''}`);
      return true;
    } catch (e: any) {
      showToast(`Nie udało się zaimportować „${base}.${ext}”: ${e?.message ?? e}`);
      return false;
    }
  };

  const handleImportPsd = async () => {
    try {
      const files = await openFiles([{ name: 'Photoshop (*.psd, *.psb)', extensions: ['psd', 'psb'] }], true);
      for (const f of files) await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się zaimportować pliku: ${e?.message ?? e}`);
    }
  };

  const handleImportPdn = async () => {
    try {
      const files = await openFiles([{ name: 'Paint.NET (*.pdn)', extensions: ['pdn'] }], true);
      for (const f of files) await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się zaimportować pliku: ${e?.message ?? e}`);
    }
  };

  const handleOpen = async () => {
    try {
      const files = await openFiles(OPEN_FILTERS, true);
      for (const f of files) await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się otworzyć pliku: ${e?.message ?? e}`);
    }
  };

  // Pliki, którymi uruchomiono program (podwójne kliknięcie .ryc w Eksploratorze), oraz pliki z kolejnych uruchomień
  // (wtyczka single-instance przysyła je do działającego okna). Ref: słuchacz ma zawsze świeże `openFileData`.
  // ---------------------------------------------------------------------------------------------
  // Kopia zapasowa (autozapis w tle) i przywracanie po awarii. Szczegóły: core/Recovery.ts, src-tauri/src/recovery.rs.
  // ---------------------------------------------------------------------------------------------
  /** Znacznik sesji w nazwach kopii: kopie z przerwanej sesji nie zlewają się z bieżącymi. */
  const backupSession = useRef(Date.now().toString(36));
  const backupId = (tabId: string) => `s${backupSession.current}_${tabId}`;
  /** Stan dokumentu (historia + metadane) w chwili ostatniej kopii: bez zmiany nic nie jest zapisywane. */
  const backupMarks = useRef(new Map<string, { mark: object | null; meta: number }>());
  const backupRunning = useRef(false);
  const pointerDownRef = useRef(false);
  const [recoveryEntries, setRecoveryEntries] = useState<RecoveryEntry[] | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  /** Usuwa kopie podanych zakładek (zapisane albo świadomie zamknięte dokumenty). */
  const dropBackups = (tabIds: string[]) => {
    const ids: string[] = [];
    for (const id of tabIds) {
      if (backupMarks.current.delete(id)) ids.push(backupId(id));
    }
    void recovery.remove(ids);
  };

  const runBackup = async () => {
    for (const t of tabsRef.current) {
      if (t.smart) continue;
      if (!tabDirty(t)) {
        // wrócił do zapisanego stanu (np. cofnięto zmiany): kopia nie jest już potrzebna
        if (backupMarks.current.has(t.id)) dropBackups([t.id]);
        continue;
      }
      const mark = t.engine.historyMark();
      const meta = t.engine.metaRevision;
      const last = backupMarks.current.get(t.id);
      if (last && last.mark === mark && last.meta === meta) continue;
      try {
        const container = await buildContainer(t.engine);
        await recovery.write(backupId(t.id), { title: t.title, path: t.file?.path ?? null, savedAt: Date.now(), width: t.engine.width, height: t.engine.height }, container);
        backupMarks.current.set(t.id, { mark, meta });
        // dokument zamknięto lub zapisano w trakcie kopiowania: ta kopia jest już zbędna
        if (!tabsRef.current.some((x) => x.id === t.id) || !tabDirty(t)) dropBackups([t.id]);
      } catch (e) {
        console.warn('Figura: nie udało się zapisać kopii zapasowej', e);
      }
    }
  };

  useEffect(() => {
    if (!recoverySupported() || !cfg.autosaveEnabled) return;
    const down = () => (pointerDownRef.current = true);
    const up = () => (pointerDownRef.current = false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    let retry: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (backupRunning.current) return;
      // w trakcie pociągnięcia pędzla nie obciążamy interfejsu: kopia poczeka chwilę
      if (pointerDownRef.current) {
        retry = setTimeout(() => void tick(), 1500);
        return;
      }
      backupRunning.current = true;
      try {
        await runBackup();
      } finally {
        backupRunning.current = false;
      }
    };
    const iv = setInterval(() => void tick(), cfg.autosaveSeconds * 1000);
    return () => {
      clearInterval(iv);
      if (retry) clearTimeout(retry);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.autosaveEnabled, cfg.autosaveSeconds]);

  /** „Przywróć wszystkie”: otwiera każdą kopię w nowej zakładce jako niezapisaną i kasuje kopie, które się udało wczytać. */
  const restoreBackups = async () => {
    if (!recoveryEntries || recoveryBusy) return;
    setRecoveryBusy(true);
    const done: string[] = [];
    let failed = 0;
    for (const e of recoveryEntries) {
      try {
        const eng = new GraphicEngine(e.title, e.width, e.height);
        const text = await containerToProjectText(await recovery.read(e.id));
        if (!(await eng.loadFromFigFile(text))) throw new Error('loadFromFigFile');
        addDocumentTab(eng, e.title, null, { dirty: true });
        reportMissingFonts(eng, e.title);
        done.push(e.id);
      } catch (err) {
        failed++;
        console.warn('Figura: nie udało się przywrócić kopii', e.id, err);
      }
    }
    if (done.length) {
      setTabs((prev) => prev.filter((t) => !(t.id === 'tab_1' && !t.file && prev.length > 1 && !tabDirty(t))));
      await recovery.remove(done);
    }
    if (failed) showToast(`Nie udało się przywrócić ${failed} z ${recoveryEntries.length} dokumentów (kopie zostały na dysku)`);
    setRecoveryEntries(null);
    setRecoveryBusy(false);
  };
  const discardBackups = async () => {
    await recovery.clear();
    setRecoveryEntries(null);
  };

  /** Do czasu sprawdzenia, czy program uruchomiono z plikiem, pokazujemy samo tło (bez pustego dokumentu i nieustawionego płótna). */
  const [launchPending, setLaunchPending] = useState(() => isTauri());
  const openFileDataRef = useRef(openFileData);
  openFileDataRef.current = openFileData;
  useEffect(() => {
    const open = async (files: OpenedFile[]) => {
      for (const f of files) await openFileDataRef.current(f);
    };
    void launchFiles()
      .then(async (files) => {
        if (!files.length) return;
        // Start z pliku: domyślny pusty dokument (lub pusty obszar roboczy) z ustawień startowych jest pomijany
        let opened = 0;
        for (const f of files) if (await openFileDataRef.current(f)) opened++;
        if (opened) setTabs((prev) => prev.filter((t) => !(t.id === 'tab_1' && !t.file && prev.length > 1 && !tabDirty(t))));
      })
      .finally(() => {
        setLaunchPending(false);
        // po awarii zostają kopie zapasowe: proponujemy ich przywrócenie
        void recovery.list().then((l) => {
          if (l.length) setRecoveryEntries(l);
        });
      });
    return onOpenFilesRequest((files) => void open(files));
  }, []);

  /** Okno odinstalowania; `exit`: program uruchomiono tylko po to (z `--uninstall`), więc anulowanie go zamyka. */
  const [uninstallDlg, setUninstallDlg] = useState<{ exit: boolean } | null>(null);
  // Lista zainstalowanych aplikacji Windows: przy pierwszym uruchomieniu wpis powstaje automatycznie (bez pytania), przy
  // kolejnych jest tylko po cichu poprawiany, gdy program przeniesiono / zaktualizowano. `--uninstall` otwiera okno odinstalowania.
  useEffect(() => {
    if (!fileAssoc.supported()) return;
    void (async () => {
      if (await appInstall.isUninstallLaunch()) {
        setUninstallDlg({ exit: true });
        return;
      }
      if (firstRunState.pending()) await appInstall.register().catch(() => {});
      else await appInstall.refresh();
    })();
    return onUninstallRequest(() => setUninstallDlg({ exit: false }));
  }, []);
  const cancelUninstall = () => {
    const exit = uninstallDlg?.exit;
    setUninstallDlg(null);
    if (exit) void appWindow.destroy();
  };

  const finishFirstRun = (status: FileAssocStatus | null) => {
    firstRunState.done();
    setFirstRunOpen(false);
    if (status?.associated) showToast(status.thumbnails ? 'Pliki .ryc są skojarzone z Figurą (miniaturki włączone)' : 'Pliki .ryc są skojarzone z Figurą');
  };

  const handleOpenRecent = async (item: RecentItem) => {
    try {
      const ref = await recents.resolve(item);
      let f: OpenedFile | null = null;
      try {
        f = ref ? await readRef(ref) : null;
      } catch (err: any) {
        if (!(isTauri() && item.path)) throw err;
        const kind = fsErrorKind(err);
        if (kind === 'forbidden') {
          // Ścieżka poza zakresem `fs` (w TAURI.md: stały `fs:scope` z `{ "path": "**" }` usuwa ten przypadek). Ostatnia deska
          // ratunku: okno wyboru, które dopisuje plik do zakresu na czas sesji.
          showToast(`Brak dostępu do „${item.name}”: dodaj stały zakres fs w capabilities (TAURI.md). Wskaż plik, aby go teraz otworzyć.`);
          f = await pickFileNear(item.path, OPEN_FILTERS);
          if (!f) return;
        } else if (kind === 'notfound') {
          setMissingRecent(item);
          return;
        } else throw err;
      }
      if (!f) {
        setMissingRecent(item);
        return;
      }
      await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się otworzyć pliku: ${e?.message ?? e}`);
    }
  };

  const answerMissing = async (a: MissingAnswer) => {
    const item = missingRecent;
    setMissingRecent(null);
    if (!item || a === 'cancel') return;
    if (a === 'remove') {
      recents.remove(item.id);
      return;
    }
    try {
      const f = isTauri() ? await pickFileNear(item.path ?? item.name, OPEN_FILTERS) : (await openFiles(OPEN_FILTERS, false))[0] ?? null;
      if (!f) return; // anulowano: nic nie robimy
      recents.remove(item.id);
      await openFileData(f);
    } catch (e: any) {
      showToast(`Nie udało się otworzyć pliku: ${e?.message ?? e}`);
    }
  };

  const handleNewFromClipboard = async () => {
    try {
      const items = await readClipboardItems();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await it.getType(type);
        await openImageBytes(new Uint8Array(await blob.arrayBuffer()), 'Schowek');
        return;
      }
      showToast('W schowku nie ma obrazu');
    } catch {
      showToast('Nie można odczytać schowka (brak zgody albo w schowku nie ma obrazu)');
    }
  };

  /** Zapisuje dokument jako .ryc. `forceAsk` = „Zapisz jako”. Zwraca false po anulowaniu albo błędzie. */
  const saveTab = async (tab: DocumentTab, forceAsk = false): Promise<boolean> => {
    if (tab.smart) {
      // Obiekt inteligentny nie ma własnego pliku: jego zawartość trafia do dokumentu nadrzędnego, który zapisujemy
      flushSmartTab(tab);
      const parent = tabsRef.current.find((t) => t.id === tab.smart!.parentTabId);
      return parent ? saveTab(parent, forceAsk) : true;
    }
    tab.engine.finishOpenSessions();
    for (const t of tabsRef.current) if (t.smart && t.smart.parentTabId === tab.id) flushSmartTab(t);
    try {
      // Okno „Zapisz jako” pokazuje się PRZED kodowaniem (saveFile woła dostawcę danych dopiero po wyborze miejsca), więc duży
      // obraz nie każe czekać na okno i nic się nie koduje, gdy użytkownik anuluje. Na czas kodowania duży dokument dostaje komunikat.
      const heavy = tab.engine.width * tab.engine.height >= BUSY_TOAST_MIN_PX;
      const enc: { bytes: Uint8Array | null; mark: object | null; meta: number } = { bytes: null, mark: null, meta: 0 };
      const ref = await saveFile(
        async () => {
          if (heavy) {
            showToast('Kompresowanie obrazu… Zaczekaj, zapis dużego obrazu chwilę potrwa', BUSY_TOAST_MS);
            await nextPaint();
          }
          // stan zapisywanego dokumentu zapamiętujemy tuż przed (długim) kodowaniem: zmiany zrobione w jego trakcie zostają „niezapisane”
          enc.mark = tab.engine.historyMark();
          enc.meta = tab.engine.metaRevision;
          enc.bytes = new TextEncoder().encode(await tab.engine.saveToFigFileAsync());
          return enc.bytes;
        },
        `${safeFileName(tab.title)}.ryc`,
        FIG_FILTERS,
        tab.file ?? null,
        forceAsk || !canWriteInPlace(tab.file)
      );
      if (heavy) hideToast();
      if (!ref || !enc.bytes) return false;
      const bytes = enc.bytes;
      const markAtSave = enc.mark;
      const metaAtSave = enc.meta;
      tab.file = ref;
      tab.title = ref.name.replace(/\.[^/.]+$/, '');
      tab.engine.title = ref.name;
      tab.savedMark = markAtSave;
      tab.savedMeta = metaAtSave;
      tab.savedAt = Date.now();
      tab.fileSize = bytes.length;
      dropBackups([tab.id]);
      void recents.add(ref).then(() => queueRecentThumb(ref, tab.engine));
      bumpEngineRevision();
      return true;
    } catch (e: any) {
      showToast(`Nie udało się zapisać pliku: ${e?.message ?? e}`);
      return false;
    }
  };

  const handleSave = () => {
    const t = tabsRef.current.find((x) => x.id === activeTabIdRef.current);
    if (t) void saveTab(t);
  };
  const handleSaveAs = () => {
    const t = tabsRef.current.find((x) => x.id === activeTabIdRef.current);
    if (t) void saveTab(t, true);
  };
  const handleSaveAll = async () => {
    for (const t of tabsRef.current.filter((x) => !x.smart)) {
      if (!tabDirty(t)) continue;
      if (!(await saveTab(t))) return;
    }
  };

  const askUnsaved = (names: string[], action: 'close' | 'exit') => new Promise<UnsavedAnswer>((resolve) => setUnsavedDlg({ names, action, resolve }));

  /**
   * Pyta o zapis zmian w podanych dokumentach i w razie zgody zapisuje je.
   * Zwraca true, gdy można je zamknąć (zapisane albo odrzucone), false po anulowaniu.
   */
  const resolveUnsaved = async (list: DocumentTab[], action: 'close' | 'exit'): Promise<boolean> => {
    for (const t of tabsRef.current) if (t.smart) flushSmartTab(t);
    const dirty = list.filter(tabDirty);
    if (!dirty.length) return true;
    const ans = await askUnsaved(dirty.map((t) => t.title), action);
    if (ans === 'cancel') return false;
    if (ans === 'discard') return true;
    for (const t of dirty) {
      if (!t.file) {
        // dokument bez pliku zapisze się przez okno „Zapisz jako”: pokaż go, żeby było wiadomo, o który chodzi
        leaveActiveTab();
        setActiveTabId(t.id);
        bumpEngineRevision();
      }
      if (!(await saveTab(t))) return false;
    }
    return true;
  };

  const requestCloseTab = async (id: string) => {
    if (closingRef.current) return;
    closingRef.current = true;
    try {
      const t = tabsRef.current.find((x) => x.id === id);
      if (!t) return;
      if (!t.smart && !(await resolveUnsaved([t], 'close'))) return;
      handleCloseTab(id);
    } finally {
      closingRef.current = false;
    }
  };

  const requestCloseAll = async (): Promise<boolean> => {
    if (closingRef.current) return false;
    closingRef.current = true;
    try {
      if (!(await resolveUnsaved(tabsRef.current.filter((t) => !t.smart), 'close'))) return false;
      for (const t of tabsRef.current) t.engine.finishOpenSessions();
      dropBackups(tabsRef.current.map((t) => t.id));
      setTabs([]);
      setViews({});
      setActiveTabId('');
      bumpEngineRevision();
      return true;
    } finally {
      closingRef.current = false;
    }
  };

  const requestExit = async () => {
    if (closingRef.current) return;
    closingRef.current = true;
    try {
      if (!(await resolveUnsaved(tabsRef.current.filter((t) => !t.smart), 'exit'))) return;
      exitingRef.current = true;
      // poprawne zamknięcie: kopie zapasowe nie są już potrzebne
      // kończymy trwającą kopię, żeby nie zostawiła pliku po poprawnym zamknięciu
      for (let i = 0; i < 50 && backupRunning.current; i++) await new Promise((r) => setTimeout(r, 100));
      // nie ruszamy kopii z przerwanej sesji, na których przywrócenie program jeszcze czeka
      if (recoveryEntries) dropBackups([...backupMarks.current.keys()]);
      else await recovery.clear();
      if (appWindow.isNative()) {
        await saveWindowStateNow();
        await appWindow.destroy();
      }
      else {
        window.close();
        // przeglądarka zwykle nie pozwala zamknąć karty, której nie otworzył skrypt
        setTimeout(() => {
          exitingRef.current = false;
          showToast('Przeglądarka nie pozwala programowi zamknąć tej karty. Zamknij ją ręcznie.');
        }, 300);
      }
    } finally {
      closingRef.current = false;
    }
  };

  /** Zapisuje plik wyeksportowany z okna „Eksportuj”. */
  const handleExportFile = async (opts: ExportOptions, fileName: string): Promise<boolean> => {
    const info = formatInfo(opts.format);
    // jak przy zapisie: najpierw okno wyboru pliku, kodowanie dopiero po jego zatwierdzeniu (z komunikatem dla dużych obrazów)
    const heavy = engine.width * engine.height >= BUSY_TOAST_MIN_PX;
    try {
      const ref = await saveFile(
        async () => {
          if (heavy) {
            showToast('Kompresowanie obrazu… Zaczekaj, eksport dużego obrazu chwilę potrwa', BUSY_TOAST_MS);
            await nextPaint();
          }
          return encodeExport(engine, opts);
        },
        fileName,
        [{ name: `${info.label} (*.${info.ext})`, extensions: [info.ext] }],
        null,
        true
      );
      if (ref) showToast(`Wyeksportowano: ${ref.name}`);
      else if (heavy) hideToast();
      return !!ref;
    } catch (e) {
      if (heavy) hideToast();
      throw e;
    }
  };

  const openFileDialog = (which: 'export' | 'print' | 'props') => {
    if (!activeTab) return;
    engine.finishOpenSessions();
    for (const t of tabsRef.current) if (t.smart) flushSmartTab(t);
    bumpEngineRevision();
    if (which === 'export') setExportOpen(true);
    else if (which === 'print') setPrintOpen(true);
    else setPropsOpen(true);
  };

  /** Najnowsze działania menu „Plik” dla obsługi klawiatury i zdarzeń okna. */
  const fileActRef = useRef<Record<string, () => void>>({});
  fileActRef.current = {
    newDoc: () => setIsNewDocModalOpen(true),
    open: handleOpenFilePicker,
    save: handleSave,
    saveAs: handleSaveAs,
    saveAll: () => void handleSaveAll(),
    exportAs: () => openFileDialog('export'),
    importPdn: () => void handleImportPdn(),
    importPsd: () => void handleImportPsd(),
    print: () => openFileDialog('print'),
    properties: () => openFileDialog('props'),
    close: () => void requestCloseTab(activeTabIdRef.current),
    closeAll: () => void requestCloseAll(),
    exit: () => void requestExit(),
  };

  // Tytuł okna: nazwa dokumentu, gwiazdka przy niezapisanych zmianach
  const docWindowTitle = activeTab ? `${tabDirty(activeTab) ? '* ' : ''}${activeTab.title} – Figura` : 'Figura';
  useEffect(() => {
    document.title = docWindowTitle;
  }, [docWindowTitle]);

  // Zamknięcie okna programu (krzyżyk, Alt+F4) i odświeżenie / zamknięcie karty: pytanie o niezapisane zmiany
  useEffect(() => appWindow.onCloseRequested(() => fileActRef.current.exit()), []);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (exitingRef.current) return;
      for (const t of tabsRef.current) if (t.smart) flushSmartTab(t);
      if (tabsRef.current.some(tabDirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [flushSmartTab]);

  /** Zwraca indeks aktywnej warstwy wektorowej i zaznaczone na niej obiekty (z otwartą edycją włącznie) albo null, gdy nic nie zaznaczono. */
  const vectorSelection = useCallback((): { idx: number; ids: string[] } | null => {
    const l = engine.getActiveLayer();
    if (!l || !l.vectorTarget) return null;
    const ids = engine.vec.selectedIds(l);
    return ids.length > 0 ? { idx: engine.layers.indexOf(l), ids } : null;
  }, [engine]);

  // Zaznaczono kilka obiektów wektorowych (narzędzie zaznaczania obiektów): pasek opcji pokazuje ich wspólne ustawienia
  const multiSel = useMemo(() => {
    if (activeTool !== 'vector-select') return null;
    const l = engine.getActiveLayer();
    if (!l || !l.vectorTarget) return null;
    const idx = engine.layers.indexOf(l);
    const sel = engine.vec.selectedObjects(idx);
    return sel && sel.ids.length >= 2 ? sel : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, activeTool, engineRevision]);
  const multiSelKey = multiSel ? multiSel.ids.join(',') : '';

  const applyMulti = useCallback(
    (patch: MultiPatch, description: string, key: string): boolean => {
      const vs = vectorSelection();
      if (!vs || vs.ids.length < 2) return false;
      const ok = engine.vec.updateObjectSettings(vs.idx, vs.ids, (o) => patchObject(o, patch), description, key);
      if (ok) bumpEngineRevision();
      return ok;
    },
    [engine, vectorSelection, bumpEngineRevision]
  );
  applyMultiRef.current = applyMulti;

  useEffect(() => {
    if (!multiSel) return;
    const withGrad = multiSel.objects.find((o) => (o.kind === 'shape' || o.kind === 'path') && (o.settings.fillMode === 'gradient' || o.settings.fillMode === 'texture'));
    if (withGrad && (withGrad.kind === 'shape' || withGrad.kind === 'path')) adoptObjectFill(withGrad.settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiSelKey]);
  /** Nowy gradient / tekstura z paska opcji trafia do zaznaczonych obiektów, które mają takie wypełnienie. */
  const applyMultiFill = (g?: ShapeGradient, t?: TextureFill) => {
    if (!multiSel) return;
    applyMulti({ fillGradient: g, fillTexture: t }, 'Zmiana wypełnienia obiektów', 'multi-fill');
  };
  /** Co skopiowano ostatnio w programie: obiekty wektorowe czy raster (decyduje, co wkleić na warstwę wektorową). */
  const lastCopyRef = useRef<'objects' | 'raster' | null>(null);

  const blobToCanvas = useCallback((blob: Blob): Promise<HTMLCanvasElement | null> => new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  }), []);

  /** Wkleja raster na warstwę wektorową jako obiekt inteligentny; gdy to niemożliwe, pokazuje powiadomienie. */
  /** Pytanie „wkleić bez zmian czy rozszerzyć płótno” dla obrazu większego od płótna (obraz nigdy nie jest zmniejszany). */
  const [pasteFitDlg, setPasteFitDlg] = useState<{ iw: number; ih: number; crops: boolean; resolve: (c: 'asis' | 'expand' | 'cancel') => void } | null>(null);
  const askPasteFit = useCallback(
    (iw: number, ih: number, crops: boolean): Promise<'asis' | 'expand' | 'cancel'> =>
      iw <= engine.width && ih <= engine.height ? Promise.resolve('asis') : new Promise((resolve) => setPasteFitDlg({ iw, ih, crops, resolve })),
    [engine]
  );
  /** Rozszerza płótno tak, by zmieścił się obraz `iw`×`ih` (dotychczasowa zawartość wyśrodkowana). */
  const expandCanvasForPaste = useCallback(
    (iw: number, ih: number): boolean => {
      const r = engine.resizeCanvas(Math.max(engine.width, iw), Math.max(engine.height, ih), 0.5, 0.5);
      if (!r.ok) {
        showToast(r.reason);
        return false;
      }
      return true;
    },
    [engine, showToast]
  );

  const pasteAsSmart = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas || !engine.pasteCanvasAsSmart(canvas)) {
      showToast('Nie można wkleić obrazu jako obiektu inteligentnego (warstwa zablokowana lub pusty obraz)');
      return;
    }
    setActiveToolRaw('vector-select');
    bumpEngineRevision();
  }, [engine, showToast, bumpEngineRevision]);

  /** Obraz spoza programu na warstwie wektorowej: przy większym od płótna najpierw pytanie, potem obiekt inteligentny. */
  const pasteExternalAsSmart = useCallback(
    async (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return pasteAsSmart(null);
      const choice = await askPasteFit(canvas.width, canvas.height, false);
      if (choice === 'cancel') return;
      if (choice === 'expand' && !expandCanvasForPaste(canvas.width, canvas.height)) return;
      pasteAsSmart(canvas);
    },
    [askPasteFit, expandCanvasForPaste, pasteAsSmart]
  );

  const handleConvertLayer = useCallback(() => {
    const r = engine.convertLayerKind(engine.activeLayerIndex);
    if (!r) showToast('Tej warstwy nie można przekształcić (grupa, warstwa korekcyjna, warstwa zablokowana albo maska już rastrowa)');
    else showToast(r === 'rasterized' ? 'Warstwa wektorowa (i jej maska) została zrasteryzowana' : r === 'mask-rasterized' ? 'Maska warstwy wektorowej jest teraz rastrowa' : 'Warstwa jest teraz wektorowa z jednym obiektem inteligentnym');
    bumpEngineRevision();
  }, [engine, showToast, bumpEngineRevision]);

  const handleCut = useCallback(() => {
    // obiekt rysowany lub edytowany na płótnie (jeszcze niezatwierdzony): kopia i usunięcie
    const pending = engine.pendingVectorObject();
    if (pending && engine.cutPendingObject(pending)) {
      lastCopyRef.current = 'objects';
      bumpEngineRevision();
      return;
    }
    if (engine.getActiveLayer()?.vectorTarget) {
      const vs = vectorSelection();
      // zaznaczenie pikseli (narzędzia zaznaczenia) bez zaznaczonego obiektu: wycinanie tylko kopiuje obraz rastrowy, niczego nie usuwa
      if (!vs && engine.selectionManager.hasActiveSelection) {
        if (engine.copy()) lastCopyRef.current = 'raster';
        return;
      }
      if (!vs) showToast('Zaznacz obiekty wektorowe, aby je wyciąć');
      else if (!engine.vec.cutObjects(vs.idx, vs.ids)) showToast('Nie można wyciąć: warstwa jest zablokowana');
      else lastCopyRef.current = 'objects';
      bumpEngineRevision();
      return;
    }
    {
      const why = engine.pixelEditBlockReason();
      if (why) {
        showToast(why);
        return;
      }
    }
    if (engine.cut()) {
      lastCopyRef.current = 'raster';
      bumpEngineRevision();
    }
  }, [engine, bumpEngineRevision, showToast, vectorSelection]);

  const handleCopy = useCallback(() => {
    // obiekt rysowany lub edytowany na płótnie (jeszcze niezatwierdzony) kopiujemy od razu, w jego bieżącym stanie
    const pending = engine.pendingVectorObject();
    if (pending && engine.copyPendingObject(pending)) {
      lastCopyRef.current = 'objects';
      return;
    }
    if (engine.getActiveLayer()?.vectorTarget) {
      const vs = vectorSelection();
      if (!vs && engine.selectionManager.hasActiveSelection) {
        // zaznaczenie pikseli bez zaznaczonego obiektu: kopiowany jest obraz rastrowy (piksele warstwy w zaznaczeniu)
        lastCopyRef.current = 'raster';
        engine.copy();
        return;
      }
      if (!vs) showToast('Zaznacz obiekty wektorowe, aby je skopiować');
      else if (engine.vec.copyObjects(vs.idx, vs.ids)) lastCopyRef.current = 'objects';
      return;
    }
    lastCopyRef.current = 'raster';
    engine.copy();
  }, [engine, vectorSelection, showToast]);

  /** „Kopiuj spłaszczone”: kopiuje widoczny, złożony obraz ze wszystkich warstw (w zaznaczeniu, jeśli jest). */
  const handleCopyMerged = useCallback(() => {
    lastCopyRef.current = 'raster';
    engine.copyMerged();
    showToast('Skopiowano spłaszczony obraz');
  }, [engine, showToast]);

  /** Wkleja obraz spoza aplikacji jako nową zawartość wyśrodkowaną na płótnie dokumentu. */
  const pasteExternalBlob = useCallback((file: File | Blob) => {
    const img = new Image();
    img.onload = async () => {
      const choice = await askPasteFit(img.width, img.height, true);
      if (choice === 'cancel') return;
      if (choice === 'expand' && !expandCanvasForPaste(img.width, img.height)) return;
      // Obraz w swoim rozmiarze (bez skalowania), wyśrodkowany na płótnie
      const dx = Math.round((engine.width - img.width) / 2);
      const dy = Math.round((engine.height - img.height) / 2);
      const oversize = img.width > engine.width || img.height > engine.height;
      const cvs = document.createElement('canvas');
      if (oversize) {
        // Większy od płótna: pełny obraz pływa w ramce i wystaje za płótno do zatwierdzenia
        cvs.width = img.width;
        cvs.height = img.height;
        cvs.getContext('2d')!.drawImage(img, 0, 0);
        if (!engine.pasteCanvasOverhang(cvs, dx, dy)) {
          showToast(engine.pixelEditBlockReason() || 'Nie można wkleić obrazu na tej warstwie');
          return;
        }
        setActiveTool('transform-content');
        bumpEngineRevision();
        return;
      }
      cvs.width = engine.width;
      cvs.height = engine.height;
      cvs.getContext('2d')!.drawImage(img, dx, dy);

      engine.pasteCanvas(cvs);
      setActiveTool('transform-content');
      bumpEngineRevision();
    };
    img.src = URL.createObjectURL(file);
  }, [engine, bumpEngineRevision, showToast, askPasteFit, expandCanvasForPaste]);

  /** Wkleja obraz: własny bufor aplikacji z dokładnymi pikselami i maską albo obraz zewnętrzny (na warstwie wektorowej jako obiekt inteligentny). */
  const pasteImageBlob = useCallback((file: File | Blob) => {
    if (engine.getActiveLayer()?.vectorTarget) {
      void blobToCanvas(file).then(pasteExternalAsSmart);
      return;
    }
    {
      const why = engine.pixelEditBlockReason();
      if (why) {
        showToast(why);
        return;
      }
    }
    // Własna kopia aplikacji: wklejany jest bufor wewnętrzny (dokładne piksele i maska), a nie obraz zdekodowany z PNG
    engine.isOwnClipboardBlob(file).then((own) => {
      if (own && engine.paste()) {
        setActiveTool('transform-content');
        bumpEngineRevision();
        return;
      }
      pasteExternalBlob(file);
    });
  }, [engine, bumpEngineRevision, showToast, pasteExternalBlob, blobToCanvas, pasteExternalAsSmart]);

  // ---------------------------------------------------------------------------------------------------------------
  // Przeciąganie plików z dysku na okno programu (cały ekran, nie tylko płótno)
  //  - .ryc: od razu w nowych zakładkach,
  //  - obrazy: dialog „do aktywnej warstwy / nowa warstwa / nowy dokument” (bez otwartego dokumentu: od razu nowy dokument).
  // W Tauri `dragDropEnabled` ma zostać `false` (TAURI.md), wtedy WebView2 podaje pliki zwykłym zdarzeniem `drop`.
  // ---------------------------------------------------------------------------------------------------------------
  const [dragActive, setDragActive] = useState(false);
  const [dropImages, setDropImages] = useState<DropItem[] | null>(null);

  const decodeImageFile = (file: File): Promise<HTMLImageElement> =>
    new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const i = new Image();
      i.onload = () => {
        URL.revokeObjectURL(url);
        res(i);
      };
      i.onerror = () => {
        URL.revokeObjectURL(url);
        rej(new Error('decode'));
      };
      i.src = url;
    });

  /** Obraz z dysku jako zawartość do przesunięcia na aktywnej warstwie (jak wklejenie; na warstwie wektorowej: obiekt inteligentny). */
  const pasteDroppedImage = (file: File) => {
    leaveActiveTab();
    if (engine.getActiveLayer()?.vectorTarget) {
      void blobToCanvas(file).then(pasteExternalAsSmart);
      return;
    }
    const why = engine.pixelEditBlockReason();
    if (why) {
      showToast(why);
      return;
    }
    pasteExternalBlob(file);
  };

  const openDropped = async (items: DropItem[]) => {
    const g = groupDropItems(items);
    for (const p of g.projects) {
      try {
        const data = new Uint8Array(await p.file.arrayBuffer());
        let handle: any = null;
        try {
          handle = p.handle ? await p.handle : null;
        } catch {
          handle = null;
        }
        const ref: FileRef = handle?.kind === 'file' ? { name: p.file.name, handle } : { name: p.file.name };
        await openFileData({ ref, data, modified: p.file.lastModified });
      } catch (e: any) {
        showToast(`Nie udało się otworzyć „${p.file.name}”: ${e?.message ?? e}`);
      }
    }
    if (g.images.length) {
      if (!activeTab) {
        // brak otwartego dokumentu: nie ma do czego dodawać, więc każdy obraz otwiera się jako dokument
        for (const im of g.images) await openImageBytes(new Uint8Array(await im.file.arrayBuffer()), baseNameOf(im.file.name));
      } else setDropImages(g.images);
    }
    if (g.other.length) {
      const names = g.other.map((o) => o.file.name);
      showToast(g.projects.length + g.images.length === 0 ? `Nieobsługiwany typ pliku: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}` : `Pominięto ${names.length} plik(ów) nieobsługiwanego typu`, 3500);
    }
  };

  const answerDropImages = async (a: DropImagesAnswer) => {
    const items = dropImages;
    setDropImages(null);
    if (!items || a === 'cancel') return;
    try {
      if (a === 'active') {
        pasteDroppedImage(items[0].file);
      } else if (a === 'doc') {
        for (const im of items) await openImageBytes(new Uint8Array(await im.file.arrayBuffer()), baseNameOf(im.file.name));
      } else {
        leaveActiveTab();
        let n = 0;
        for (const im of items) {
          try {
            engine.importImage(await decodeImageFile(im.file), baseNameOf(im.file.name), true);
            n++;
          } catch {
            showToast(`Nie udało się wczytać obrazu „${im.file.name}”`);
          }
        }
        if (n) {
          bumpEngineRevision();
          showToast(n === 1 ? 'Dodano nową warstwę' : `Dodano ${n} nowe warstwy`);
        }
      }
    } catch (e: any) {
      showToast(`Nie udało się dodać obrazu: ${e?.message ?? e}`);
    }
  };

  const openDroppedRef = useRef(openDropped);
  openDroppedRef.current = openDropped;
  useEffect(() => {
    let depth = 0;
    const blocked = () => dialogStack.top() !== null; // przy otwartym oknie dialogowym upuszczanie jest wyłączone
    const onEnter = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth++;
      if (!blocked()) setDragActive(true);
    };
    const onOver = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault(); // bez tego przeglądarka otworzyłaby plik w oknie zamiast go upuścić
      e.dataTransfer!.dropEffect = blocked() ? 'none' : 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth = 0;
      setDragActive(false);
      if (blocked()) return;
      const items = collectDropItems(e.dataTransfer!);
      if (items.length) void openDroppedRef.current(items);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  /** Wkleja ze schowka systemowego lub wewnętrznego bufora aplikacji; na warstwie wektorowej wkleja obiekty albo raster jako obiekt inteligentny. */
  /**
   * Wkleja jeden skopiowany obiekt jak świeżo narysowany: zatwierdza obiekt (lub obiekty) dotychczas edytowany, a wklejony
   * otwiera na płótnie z uchwytami, w narzędziu jego rodzaju, gotowy do przesuwania i edycji. Zwraca false, gdy to niemożliwe.
   */
  const pasteAsNewObject = useCallback((inPlace: boolean): boolean => {
    const act = engine.getActiveLayer();
    if (!act || engine.vec.clipboardCount !== 1) return false;
    if (act.vectorTarget ? act.locked || !act.ownVisible : !!engine.pixelEditBlockReason()) return false;
    // obiekt inteligentny istnieje tylko na warstwie wektorowej; na rastrowej wklejany jest jako obraz
    if (!act.vectorTarget && engine.vec.clipboardSingleKind === 'smart') return false;
    engine.finishOpenSessions();
    engine.vec.settle();
    engine.vec.clearSelection();
    const obj = engine.vec.takePasteCopy(inPlace);
    if (!obj) return false;
    const tool: ToolType = obj.kind === 'line' ? 'line' : obj.kind === 'path' || (obj.kind === 'text' && !!obj.path) ? 'bezier' : obj.kind === 'smart' ? 'smart-object' : obj.kind === 'text' ? 'text' : 'shapes';
    setVectorPasteRequest((r) => ({ n: (r?.n ?? 0) + 1, object: obj }));
    setActiveToolRaw(tool);
    bumpEngineRevision();
    return true;
  }, [engine, bumpEngineRevision]);

  const handlePaste = useCallback((inPlace?: boolean) => {
    if (lastCopyRef.current === 'objects' && engine.vec.hasClipboard && pasteAsNewObject(inPlace === true)) return;
    if (engine.getActiveLayer()?.vectorTarget) {
      const idx = engine.layers.indexOf(engine.getActiveLayer()!);
      const pasteObjs = () => {
        if (!engine.vec.hasClipboard) showToast('Schowek jest pusty: skopiuj obiekty (Ctrl+C) albo obraz');
        else if (engine.vec.pasteObjects(idx, inPlace === true).length === 0) showToast('Nie można wkleić: warstwa jest zablokowana');
        else setActiveToolRaw('vector-select');
        bumpEngineRevision();
      };
      // Ostatnio skopiowane obiekty wektorowe są wklejane jako obiekty
      if (lastCopyRef.current === 'objects' && engine.vec.hasClipboard) {
        pasteObjs();
        return;
      }
      // Raster (ze schowka systemowego lub wewnętrznego) trafia na warstwę wektorową jako obiekt inteligentny
      const fallback = () => {
        if (engine.clipboardCanvas) pasteAsSmart(engine.clipboardCanvas);
        else pasteObjs();
      };
      if (canReadClipboard()) {
        readClipboardItems()
          .then(async (items) => {
            for (const item of items) {
              const imageType = item.types.find((t) => t.startsWith('image/'));
              if (imageType) {
                const blob = await item.getType(imageType);
                if (lastCopyRef.current === 'raster' && engine.clipboardCanvas && (await engine.isOwnClipboardBlob(blob))) {
                  pasteAsSmart(engine.clipboardCanvas);
                } else {
                  void pasteExternalAsSmart(await blobToCanvas(blob));
                }
                return;
              }
            }
            fallback();
          })
          .catch(fallback);
      } else {
        fallback();
      }
      return;
    }
    {
      const why = engine.pixelEditBlockReason();
      if (why) {
        showToast(why);
        return;
      }
    }
    // Najpierw próba odczytu obrazu ze schowka systemowego (zrzuty ekranu, obrazy skopiowane z przeglądarki lub systemu)
    if (canReadClipboard()) {
      readClipboardItems()
        .then((items) => {
          let foundImage = false;
          for (const item of items) {
            const imageType = item.types.find((t) => t.startsWith('image/'));
            if (imageType) {
              foundImage = true;
              item.getType(imageType).then((blob) => {
                pasteImageBlob(blob);
              });
              break;
            }
          }
          // Brak obrazu w schowku systemowym: wklejany jest bufor wewnętrzny aplikacji
          if (!foundImage && engine.paste()) {
            setActiveTool('transform-content');
            bumpEngineRevision();
          }
        })
        .catch(() => {
          if (engine.paste()) {
            setActiveTool('transform-content');
            bumpEngineRevision();
          }
        });
    } else {
      if (engine.paste()) {
        setActiveTool('transform-content');
        bumpEngineRevision();
      }
    }
  }, [engine, pasteImageBlob, bumpEngineRevision, pasteAsSmart, pasteExternalAsSmart, blobToCanvas, showToast]);

  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (!tabsRef.current.length) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      const clipboardData = e.clipboardData;
      if (clipboardData) {
        // Elementy clipboardData.items: standardowe źródło zrzutów ekranu i obrazów z systemu, odczyt nie wymaga zgody użytkownika
        if (clipboardData.items && clipboardData.items.length > 0) {
          for (const item of Array.from(clipboardData.items)) {
            if (item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) {
                e.preventDefault();
                e.stopPropagation();
                pasteImageBlob(file);
                return;
              }
            }
          }
        }

        // Pliki z clipboardData.files
        if (clipboardData.files && clipboardData.files.length > 0) {
          for (const file of Array.from(clipboardData.files)) {
            if (file.type.startsWith('image/')) {
              e.preventDefault();
              e.stopPropagation();
              pasteImageBlob(file);
              return;
            }
          }
        }
      }

      // Brak obrazu w zdarzeniu schowka: wklejany jest bufor wewnętrzny aplikacji (również bez zgody użytkownika)
      if (engine.clipboardCanvas) {
        e.preventDefault();
        e.stopPropagation();
        if (engine.paste()) {
          setActiveTool('transform-content');
          bumpEngineRevision();
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [engine, pasteImageBlob, bumpEngineRevision]);

  const isLiveVectorSessionActiveRef = useRef(false);
  isLiveVectorSessionActiveRef.current = isLiveVectorSessionActive;
  /** Polecenia ze wszystkich menu (z aktualnym stanem), którym użytkownik może przypisać skrót. Odświeżane przy każdym renderze. */
  const menuCommandsRef = useRef<MenuCommand[]>([]);
  const liveCommandsRef = useRef<() => MenuCommand[]>(() => []);

  // ---- Skróty klawiszowe ----
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      // Edytor tekstu na płótnie sam obsługuje wszystkie skróty (Ctrl+Z, Ctrl+A, Ctrl+C/V/X itd.)
      if (activeEl?.dataset?.figuraTextEditor === '1') return;
      const fa = fileActRef.current;
      // Bez otwartych dokumentów działają tylko skróty Nowy, Otwórz i Wyjdź
      if (!tabsRef.current.length) {
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyQ') {
          e.preventDefault();
          fa.exit();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) {
          e.preventDefault();
          setIsNewDocModalOpen(true);
        } else if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
          e.preventDefault();
          handleOpenFilePicker();
        }
        return;
      }
      // Tab: ukrycie / pokazanie pasków i paneli, ale tylko w głównym oknie - przy otwartym oknie dodatkowym (efekt, import, nowy,
      // ustawienia, wyszukiwarka poleceń itd.) Tab działa jak zwykle (przeskakiwanie między polami)
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        const dialogOpen = !!document.querySelector('[role="dialog"], [data-testid="command-search"]');
        const inPopup = activeEl?.getAttribute('aria-expanded') === 'true' || !!activeEl?.closest('[role="listbox"], [role="menu"]');
        if (!dialogOpen && !inPopup) {
          e.preventDefault();
          if (activeEl && activeEl !== document.body) activeEl.blur();
          setUiHidden((h) => !h);
          return;
        }
      }
      const isTextEditing =
        activeEl?.tagName === 'TEXTAREA' ||
        (activeEl?.tagName === 'INPUT' &&
          (activeEl as HTMLInputElement).type === 'text' &&
          !(e.ctrlKey || e.metaKey));

      if (e.key === 'F5' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault(); // bez tego F5 przeładowałoby okno
        setBrushDlgOpen((o) => !o);
        return;
      }
      // Plik: kody klawiszy zamiast znaków, bo Ctrl+Alt to na polskiej klawiaturze AltGr (Ctrl+Alt+S wysyła „ś”)
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
        fa.properties();
        return;
      }
      // Skróty narzędzi i poleceń z menu ustawione przez użytkownika (Ctrl / Alt + klawisz); wbudowane niżej mają pierwszeństwo,
      // bo ich kombinacje są zarezerwowane i nie da się ich przypisać.
      const combo = comboFromEvent(e);
      // Ctrl/Alt+Backspace w polu tekstowym kasuje słowo, więc nie uruchamia skrótu (np. Wypełnij kolorem)
      const typingBackspace = combo?.endsWith('backspace') && (activeEl?.tagName === 'TEXTAREA' || (activeEl?.tagName === 'INPUT' && !(activeEl as HTMLInputElement).readOnly && ['text', 'search', 'number', 'password'].includes((activeEl as HTMLInputElement).type)) || !!activeEl?.isContentEditable);
      if (combo && !typingBackspace && (e.ctrlKey || e.metaKey || e.altKey)) {
        const t = toolForKey(combo, !!engine.getActiveLayer()?.vectorTarget);
        if (t) {
          e.preventDefault();
          setActiveTool(t);
          return;
        }
        const cmd = liveCommandsRef.current().find((c) => !c.builtin && commandKey(c.id) === combo);
        if (cmd) {
          e.preventDefault();
          if (!cmd.disabled) cmd.run();
          return;
        }
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyS') {
          e.preventDefault();
          if (e.altKey) fa.saveAll();
          else if (e.shiftKey) fa.saveAs();
          else fa.save();
          return;
        } else if (e.code === 'KeyW') {
          e.preventDefault();
          if (e.altKey || e.shiftKey) fa.closeAll();
          else fa.close();
          return;
        } else if (e.code === 'KeyP' && !e.altKey) {
          e.preventDefault();
          fa.print();
          return;
        } else if (e.code === 'KeyQ') {
          e.preventDefault();
          fa.exit();
          return;
        } else if (e.code === 'KeyE' && e.shiftKey) {
          e.preventDefault();
          fa.exportAs();
          return;
        }
        if (e.key === 'z' || e.key === 'Z') {
          e.preventDefault();
          if (activeEl?.tagName === 'SELECT' || (activeEl?.tagName === 'INPUT' && (activeEl as HTMLInputElement).type === 'range')) {
            activeEl.blur();
          }
          if (e.shiftKey) {
            engine.redo();
          } else {
            engine.undo();
          }
          bumpEngineRevision();
          return;
        } else if (e.key === 'y' || e.key === 'Y') {
          e.preventDefault();
          if (activeEl?.tagName === 'SELECT' || (activeEl?.tagName === 'INPUT' && (activeEl as HTMLInputElement).type === 'range')) {
            activeEl.blur();
          }
          engine.redo();
          bumpEngineRevision();
          return;
        } else if (e.key === 'a' || e.key === 'A') {
          e.preventDefault();
          engine.selectAll();
          bumpEngineRevision();
          return;
        } else if (e.key === 'd' || e.key === 'D') {
          e.preventDefault();
          engine.deselect();
          bumpEngineRevision();
          return;
        } else if (e.key === 'i' || e.key === 'I') {
          e.preventDefault();
          engine.invertSelection();
          bumpEngineRevision();
          return;
        } else if (e.key === 'x' || e.key === 'X') {
          e.preventDefault();
          handleCut();
          return;
        } else if (e.key === 'c' || e.key === 'C') {
          e.preventDefault();
          if (e.shiftKey) handleCopyMerged();
          else handleCopy();
          return;
        } else if (e.key === 'v' || e.key === 'V') {
          e.preventDefault();
          handlePaste(e.shiftKey);
          return;
        } else if (e.key === 'n' || e.key === 'N') {
          e.preventDefault();
          setIsNewDocModalOpen(true);
          return;
        } else if (e.key === 'o' || e.key === 'O') {
          e.preventDefault();
          handleOpenFilePicker();
          return;
        } else if (e.key === '0') {
          e.preventDefault();
          viewActRef.current.viewActualSize();
          return;
        } else if (e.key === '9') {
          e.preventDefault();
          viewActRef.current.viewFitWindow();
          return;
        } else if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          viewActRef.current.viewZoomIn();
          return;
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          viewActRef.current.viewZoomOut();
          return;
        }
      }

      if (isTextEditing) {
        return;
      }

      const key = e.key.toLowerCase();
      const plain = !(e.ctrlKey || e.metaKey || e.altKey);
      const keyTool = plain && combo ? toolForKey(combo, !!engine.getActiveLayer()?.vectorTarget) : null;
      const keyCmd = plain && combo && !keyTool ? liveCommandsRef.current().find((c) => !c.builtin && commandKey(c.id) === combo) : undefined;
      if (keyTool) setActiveTool(keyTool);
      else if (keyCmd) {
        e.preventDefault();
        if (!keyCmd.disabled) keyCmd.run();
      } else if (key === 'x') {
        setPrimaryColor(secondaryColor);
        setSecondaryColor(primaryColor);
      } else if (e.code === 'BracketLeft' || e.code === 'BracketRight' || e.key === '[' || e.key === ']' || e.key === '{' || e.key === '}') {
        // [ ] = rozmiar (proporcjonalnie), Shift + [ ] = twardość ±10; kod klawisza działa też na układach, gdzie nawiasy wymagają AltGr
        const dir: 1 | -1 = e.code === 'BracketRight' || e.key === ']' || e.key === '}' ? 1 : -1;
        if (e.altKey) return;
        if (e.shiftKey) adjustBrushParams(activeTool, { hardness: (v) => v + dir * 10 });
        else adjustBrushParams(activeTool, { size: (v) => stepSize(v, dir) });
      } else if (e.key === 'Delete' && !isLiveVectorSessionActiveRef.current && !engine.getActiveLayer()?.vectorTarget) {
        // Przy aktywnej sesji (np. krzywej) Delete należy do sesji (usuwa węzeł), a nie czyści warstwy
        engine.fillOrClearActive(null);
        bumpEngineRevision();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [engine, primaryColor, secondaryColor, activeTool, bumpEngineRevision, handleCut, handleCopy, handleCopyMerged, handlePaste, adjustBrushParams]);

  // ---- Operacje na warstwach: wspólne dla panelu warstw i menu „Warstwy” ----
  const flushPendingSessions = () => {
    if (engine.bucketSeedPoint) engine.commitPaintBucketSession();
    if (engine.gradientStartPoint) engine.commitGradientSession();
  };
  const opAddLayer = () => {
    flushPendingSessions();
    engine.addLayer();
    bumpEngineRevision();
  };
  const opAddVectorLayer = () => {
    flushPendingSessions();
    engine.addVectorLayer();
    setActiveToolRaw('vector-select');
    bumpEngineRevision();
  };
  const opAddGroup = () => {
    flushPendingSessions();
    engine.addGroup();
    bumpEngineRevision();
  };
  const opRemove = () => {
    const vs = vectorSelection();
    if (vs) {
      // Przy zaznaczonych obiektach wektorowych usuwane są one, a nie cała warstwa
      if (!engine.vec.deleteObjects(vs.idx, vs.ids)) showToast('Nie można usunąć obiektów: warstwa jest zablokowana');
      bumpEngineRevision();
      return;
    }
    flushPendingSessions();
    const act = engine.getActiveLayer();
    // Zaznaczona maska: usuwa tylko maskę. Zaznaczona warstwa: usuwa warstwę razem z ewentualną maską
    if (!engine.selectedCorrection && act?.hasMask && act.editMask) {
      engine.removeLayerMask(false);
      bumpEngineRevision();
      return;
    }
    if (!engine.selectedCorrection && act && engine.correctionsLocked(act) && (act.isGroup || act.isAdjustment || act.locked)) {
      showToast(act.isGroup ? 'Nie można usunąć zablokowanej grupy' : 'Nie można usunąć zablokowanej warstwy');
      return;
    }
    engine.removeActiveLayer();
    bumpEngineRevision();
  };
  // ---- Menu obiektów wektorowych (kliknięcie zaznaczonego obiektu): kolejność, odbicia, powielanie, operacje logiczne ----
  const [objMenu, setObjMenu] = useState<{ x: number; y: number; caps: ObjectMenuCaps } | null>(null);
  const [arrayDlg, setArrayDlg] = useState<'grid' | 'circle' | null>(null);
  const [offsetDlg, setOffsetDlg] = useState<{ allClosed: boolean; allOpen: boolean } | null>(null);
  /** Możliwości aktualnego zaznaczenia obiektów wektorowych (null = brak zaznaczenia); wspólne dla menu i poleceń ze skrótami. */
  const objectCaps = (): ObjectMenuCaps | null => {
    const vs = vectorSelection();
    const sel = vs ? engine.vec.selectedObjects(vs.idx) : null;
    if (!sel || sel.objects.length === 0) return null;
    const o = sel.objects;
    return {
        count: o.length,
        areas: o.filter(isAreaObject).length,
        canJoin: canJoin(o),
        canOffset: canOffsetObjects(o),
        canSplit: o.filter((p) => p.kind === 'line' || p.kind === 'path' || p.kind === 'shape').length >= 2,
        hasOpenPath: o.some((p) => (p.kind === 'path' && !p.closed && p.nodes.length > 2) || (p.kind === 'text' && !!p.path && !p.path.closed && p.path.nodes.length > 2)),
        hasShapes: o.some((p) => p.kind === 'shape'),
        hasHoles: o.some((p) => p.kind === 'path' && !!p.holes?.length),
        canTextOnPath: canTextOnPath(o),
        hasPathText: o.some((p) => p.kind === 'text' && !!p.path),
    };
  };
  const openObjectMenu = (x: number, y: number) => {
    const caps = objectCaps();
    if (caps) setObjMenu({ x, y, caps });
  };
  /** Wykonuje operację z `VectorTools` na zaznaczonych obiektach jako jedną akcję historii. */
  const runObjectTool = (make: (objs: VectorObject[]) => ToolPlan | null, description: string, notApplicable = 'Ta operacja nie ma zastosowania do zaznaczonych obiektów') => {
    const vs = vectorSelection();
    if (!vs) return;
    engine.vec.settle();
    const sel = engine.vec.selectedObjects(vs.idx);
    const plan = sel ? make(sel.objects) : null;
    if (!plan) {
      showToast(notApplicable);
      return;
    }
    const ids = engine.vec.applyPlan(vs.idx, sel!.ids, plan, description);
    if (ids.length === 0 && plan.add.length > 0) showToast('Nie można wykonać operacji: warstwa jest zablokowana');
    else if (ids.length === 0 && plan.remove.length > 0) showToast('Wynik operacji jest pusty: obiekty zniknęły');
    setActiveToolRaw('vector-select');
    bumpEngineRevision();
  };
  const handleObjectAction = (a: ObjectMenuAction) => {
    setObjMenu(null);
    const vs = vectorSelection();
    if (!vs) return;
    const page = { width: engine.width, height: engine.height };
    switch (a.type) {
      case 'order':
        engine.vec.arrangeObjects(vs.idx, vs.ids, a.mode);
        bumpEngineRevision();
        break;
      case 'flip':
        runObjectTool((o) => flipInPlace(o, a.axis), a.axis === 'x' ? 'Odbicie poziome obiektów' : 'Odbicie pionowe obiektów');
        break;
      case 'mirror':
        runObjectTool((o) => mirrorCopies(o, a.side), 'Kopia lustrzana obiektów');
        break;
      case 'array':
        engine.vec.settle();
        setArrayDlg(a.mode);
        break;
      case 'duplicate':
        opDuplicate();
        break;
      case 'offset': {
        engine.vec.settle();
        const sel = engine.vec.selectedObjects(vs.idx);
        const objs = (sel?.objects ?? []).filter((x) => x.kind === 'line' || x.kind === 'shape' || x.kind === 'path');
        if (objs.length === 0) {
          showToast('Zaznacz linię, krzywą lub kształt');
          break;
        }
        const isClosed = (x: VectorObject) => x.kind === 'shape' || (x.kind === 'path' && x.closed && x.nodes.length > 2);
        setOffsetDlg({ allClosed: objs.every(isClosed), allOpen: objs.every((x) => !isClosed(x)) });
        break;
      }
      case 'align':
        runObjectTool((o) => alignObjects(o, a.mode, page), 'Wyrównanie obiektów', 'Obiekty są już wyrównane');
        break;
      case 'distribute':
        runObjectTool((o) => distributeObjects(o, a.axis), 'Rozmieszczenie obiektów', 'Obiekty są już rozmieszczone równomiernie');
        break;
      case 'boolean':
        runObjectTool((o) => booleanOp(o, a.op), 'Operacja logiczna na kształtach', 'Zaznacz co najmniej dwa kształty lub krzywe zamknięte');
        break;
      case 'join':
        runObjectTool((o) => joinPaths(o), 'Łączenie krzywych', 'Zaznaczone krzywe nie stykają się końcami');
        break;
      case 'split':
        runObjectTool((o) => {
          const r = splitAtIntersections(o);
          return r && r.cuts > 0 ? r : null;
        }, 'Podział w miejscach przecięcia', 'Zaznaczone obiekty nie przecinają się');
        break;
      case 'close':
        runObjectTool((o) => closePaths(o), 'Zamknięcie krzywych', 'Brak krzywych otwartych do zamknięcia');
        break;
      case 'toCurve':
        runObjectTool((o) => convertToCurves(o), 'Zamiana kształtów na krzywe', 'Brak kształtów do zamiany');
        break;
      case 'release':
        runObjectTool((o) => releaseCompound(o), 'Rozdzielenie krzywej z otworami', 'Brak krzywych z otworami');
        break;
      case 'textOnPath':
        runObjectTool((o) => textOnPath(o), 'Tekst wzdłuż ścieżki', 'Zaznacz jeden tekst i jedną linię, krzywą lub kształt');
        break;
      case 'textReverse':
        runObjectTool((o) => reverseTextPath(o), 'Odwrócenie ścieżki tekstu', 'Brak tekstu ułożonego na ścieżce');
        break;
      case 'textOffPath':
        runObjectTool((o) => releaseTextPath(o), 'Zwolnienie tekstu ze ścieżki', 'Brak tekstu ułożonego na ścieżce');
        break;
      case 'delete':
        opRemove();
        break;
    }
  };
  const applyOffset = (r: OffsetResult) => {
    setOffsetDlg(null);
    runObjectTool((o) => offsetObjects(o, r.distance, r.side), 'Odsunięcie krzywej', 'Nie udało się utworzyć krzywej równoległej');
  };
  const applyArray = (mode: 'grid' | 'circle', grid: GridParams, circle: CircleParams) => {
    setArrayDlg(null);
    runObjectTool((o) => (mode === 'grid' ? gridCopies(o, grid) : circleCopies(o, circle)), mode === 'grid' ? 'Kopie w siatce' : 'Kopie na okręgu');
  };
  const opDuplicate = () => {
    const vs = vectorSelection();
    if (vs) {
      if (engine.vec.duplicateObjects(vs.idx, vs.ids).length === 0) showToast('Nie można zduplikować obiektów: warstwa jest zablokowana');
      else setActiveToolRaw('vector-select');
      bumpEngineRevision();
      return;
    }
    flushPendingSessions();
    engine.duplicateActiveLayer();
    bumpEngineRevision();
  };
  /** Przycisk panelu: „Zastosuj efekty” (gdy są efekty) albo scalenie z warstwą poniżej. */
  const opMergeDown = () => {
    if (engine.applyEffectsMode !== 'none') {
      if (!engine.applyEffects()) showToast('Nie można zastosować efektów: warstwa jest zablokowana albo pod korekcją leży warstwa wektorowa (jej piksele są wyliczane z obiektów)');
      bumpEngineRevision();
      return;
    }
    if (!engine.mergeLayerDown()) {
      showToast('Nie można scalić: warstwa jest zablokowana albo poniżej jest granica grupy lub korekcja');
      return;
    }
    bumpEngineRevision();
  };
  const opMoveUp = () => {
    const vs = vectorSelection();
    if (vs) {
      engine.vec.shiftObjects(vs.idx, vs.ids, 1);
      bumpEngineRevision();
      return;
    }
    engine.moveActiveLayerUp();
    bumpEngineRevision();
  };
  const opMoveDown = () => {
    const vs = vectorSelection();
    if (vs) {
      engine.vec.shiftObjects(vs.idx, vs.ids, -1);
      bumpEngineRevision();
      return;
    }
    engine.moveActiveLayerDown();
    bumpEngineRevision();
  };
  /** Menu „Spłaszcz w dół”: efekty i maska warstwy (oraz warstwy poniżej) są wpiekane w scalony obraz jednym krokiem historii. */
  const opFlattenDown = () => {
    flushPendingSessions();
    const act = engine.getActiveLayer();
    if (!act) return;
    if (act.isAdjustment) {
      if (!engine.applyEffects()) showToast('Nie można wpiec korekcji: jest zablokowana albo pod nią leży warstwa wektorowa');
    } else if (!engine.mergeLayerDown()) {
      showToast(act.isGroup ? 'Nie można spłaszczyć: grupa jest zablokowana' : 'Nie można spłaszczyć w dół: warstwa jest zablokowana albo poniżej jest granica grupy lub korekcja');
    }
    bumpEngineRevision();
  };
  const opFlattenAll = () => {
    flushPendingSessions();
    const hidden = engine.layers.filter((l) => !l.isGroup && !l.isAdjustment && !l.visible).length;
    if (hidden > 0 && !window.confirm(`Spłaszczenie usunie ukryte warstwy (${hidden}). Kontynuować?`)) return;
    const r = engine.flattenImage();
    if (!r.ok) showToast(r.reason);
    else if (r.dropped > 0) showToast(`Obraz spłaszczony; usunięto ukryte warstwy: ${r.dropped}`);
    bumpEngineRevision();
  };
  const opTransform = (op: LayerTransformOp) => {
    flushPendingSessions();
    const r = engine.transformLayerContent(engine.activeLayerIndex, op);
    if ('error' in r) showToast(r.error);
    else if (r.clipped) showToast('Część zawartości po obrocie wyszła poza obraz');
    bumpEngineRevision();
  };
  // ---- Menu „Obraz”: operacje na całym obrazie ----
  const opImageTransform = (op: LayerTransformOp) => {
    flushPendingSessions();
    engine.transformImage(op);
    bumpEngineRevision();
  };
  const opCropSelection = () => {
    flushPendingSessions();
    const r = engine.cropToSelection();
    if (!r.ok) showToast(r.reason);
    else showToast(`Przycięto do zaznaczenia: ${r.w} × ${r.h} px`);
    bumpEngineRevision();
  };
  const opCropTransparency = () => {
    flushPendingSessions();
    const r = engine.cropToTransparency();
    if (!r.ok) showToast(r.reason);
    else showToast(`Przycięto przezroczyste brzegi: ${r.w} × ${r.h} px`);
    bumpEngineRevision();
  };
  const opOpenImageDialog = (kind: 'resize' | 'canvas') => {
    flushPendingSessions();
    setImageDlg(kind);
  };
  const imageMenu = buildImageMenu(
    activeTab ? { hasSelection: engine.selectionManager.hasActiveSelection } : null,
    {
      cropToSelection: opCropSelection,
      cropToTransparency: opCropTransparency,
      openResize: () => opOpenImageDialog('resize'),
      openCanvasSize: () => opOpenImageDialog('canvas'),
      transform: opImageTransform,
      flatten: opFlattenAll,
    }
  );
  const viewMenu = buildViewMenu(
    activeTab
      ? {
          hasSelection: engine.selectionManager.hasActiveSelection,
          unit: effectiveUnit,
          unitsLocked: !!activeTab.smart,
          gridVisible,
          rulersVisible,
          guidesVisible,
          effectsVisible,
          viewFlipped: viewFlip,
          viewRotated: normAngle(viewAngle) !== 0 || viewFlip,
        }
      : null,
    {
      zoomIn: viewZoomIn,
      zoomOut: viewZoomOut,
      fitWindow: viewFitWindow,
      fitSelection: viewFitSelection,
      actualSize: viewActualSize,
      rotateView: (d) => setViewAngle((a) => a + d),
      flipView: toggleViewFlip,
      resetRotation: resetViewRotation,
      setUnit: setLengthUnit,
      toggleGrid: () => setGridVisible((v) => !v),
      toggleRulers: () => setRulersVisible((v) => !v),
      toggleGuides: () => setGuidesVisible((v) => !v),
      toggleEffects: () => setEffectsVisible((v) => !v),
    }
  );
  const openLayerProps = (kind: 'blend' | 'opacity') => {
    const l = engine.getActiveLayer();
    if (!l || l.isAdjustment) return;
    setLayerPropsDlg({ kind, layer: l, blend: l.blendMode || (l.isGroup ? 'PassThrough' : 'SrcOver'), opacity: l.opacity });
  };
  const opMaskTarget = () => {
    const l = engine.getActiveLayer();
    if (!l || !l.hasMask) return;
    if (engine.vec.editing || engine.vec.getSelection()) {
      engine.vec.settle();
      engine.vec.clearSelection();
    }
    engine.selectedCorrection = null;
    engine.setEditTarget(engine.activeLayerIndex, l.editMask ? 'pixels' : 'mask');
    bumpEngineRevision();
  };
  const menuAfter = (fn: () => unknown) => () => {
    fn();
    bumpEngineRevision();
  };
  const layersMenuActions = {
    addRaster: opAddLayer,
    addVector: opAddVectorLayer,
    addGroup: opAddGroup,
    remove: opRemove,
    duplicate: opDuplicate,
    flattenDown: opFlattenDown,
    flattenAll: opFlattenAll,
    toggleVisible: menuAfter(() => engine.toggleLayerVisibility(engine.activeLayerIndex)),
    toggleLock: menuAfter(() => engine.toggleLayerLock(engine.activeLayerIndex)),
    convert: handleConvertLayer,
    transform: opTransform,
    openBlend: () => openLayerProps('blend'),
    openOpacity: () => openLayerProps('opacity'),
    moveUp: opMoveUp,
    moveDown: opMoveDown,
    addRasterMask: menuAfter(() => engine.addLayerMask(false, true)),
    addVectorMask: menuAfter(() => engine.addLayerMask(false)),
    removeMask: menuAfter(() => engine.removeLayerMask(false)),
    maskFromSelection: menuAfter(() => engine.addLayerMask(true)),
    bakeMask: () => {
      if (!engine.removeLayerMask(true)) showToast('Nie można wypiec maski tej warstwy');
      bumpEngineRevision();
    },
    toggleEditTarget: opMaskTarget,
    toggleMaskView: menuAfter(() => {
      const l = engine.getActiveLayer();
      engine.setMaskView(l && engine.maskView === l ? null : engine.activeLayerIndex);
    }),
    toggleMaskLink: menuAfter(() => engine.toggleMaskLink(engine.activeLayerIndex)),
    toggleMaskEnabled: menuAfter(() => engine.toggleMaskEnabled(engine.activeLayerIndex)),
    rasterizeMask: () => {
      if (!engine.rasterizeLayerMask(engine.activeLayerIndex)) showToast('Nie można zrasteryzować maski: warstwa jest zablokowana albo maska jest już rastrowa');
      bumpEngineRevision();
    },
    addCorrection: (type: CorrectionType) => startCorrectionEdit(engine.activeLayerIndex, { type, onlyActive: corrOnlyActive }),
    addStyles: () => startStylesEdit(engine.activeLayerIndex),
    bakeEffects: () => {
      if (!engine.applyEffects()) showToast('Nie można wypiec efektów: warstwa jest zablokowana albo pod korekcją leży warstwa wektorowa');
      bumpEngineRevision();
    },
    setOnlyActive: setCorrOnlyActive,
    repeatEffect,
  };
  const activeForMenu = activeTab ? engine.getActiveLayer() : null;
  const layersMenu = buildLayersMenu(
    activeForMenu
      ? ({
          layer: activeForMenu,
          index: engine.activeLayerIndex,
          layerCount: engine.layers.length,
          plainLayerCount: engine.layers.filter((l) => !l.isGroup && !l.isAdjustment).length,
          hasSelection: engine.selectionManager.hasActiveSelection,
          maskViewOn: engine.maskView === activeForMenu,
          objectSelection: !!vectorSelection(),
          correctionSelected: !!engine.selectedCorrection,
          canEffects: true,
          canStyles: engine.canHaveStyles(activeForMenu),
          canBakeEffects: engine.applyEffectsMode !== 'none',
          onlyActive: corrOnlyActive,
          lastFilter: lastEffects.filter ? correctionName(lastEffects.filter.type) : null,
          lastCorrection: lastEffects.correction ? correctionName(lastEffects.correction.type) : null,
        } as LayersMenuState)
      : null,
    layersMenuActions
  );

  const fileMenu = buildFileMenu(
    { hasDoc: !!activeTab, dirtyCount: tabs.filter(tabDirty).length, activeDirty: !!activeTab && tabDirty(activeTab), recents: recentList, canExit: appWindow.isNative() },
    {
      newDoc: () => setIsNewDocModalOpen(true),
      newFromClipboard: () => void handleNewFromClipboard(),
      open: handleOpenFilePicker,
      openRecent: (r) => void handleOpenRecent(r),
      clearRecent: () => recents.clear(),
      save: handleSave,
      saveAs: handleSaveAs,
      saveAll: () => void handleSaveAll(),
      exportAs: () => openFileDialog('export'),
      importPdn: () => void handleImportPdn(),
      importPsd: () => void handleImportPsd(),
      print: () => openFileDialog('print'),
      properties: () => openFileDialog('props'),
      close: () => void requestCloseTab(activeTabIdRef.current),
      closeAll: () => void requestCloseAll(),
      exit: () => void requestExit(),
    }
  );

  const menuHandlers: MenuActionHandlers = {
    onUndo: () => {
      engine.undo();
      bumpEngineRevision();
    },
    onRedo: () => {
      engine.redo();
      bumpEngineRevision();
    },
    canUndo: engine.canUndo(),
    canRedo: engine.canRedo(),
    onClearLayer: () => {
      const why = engine.pixelEditBlockReason();
      if (why) {
        showToast(why);
        return;
      }
      engine.fillOrClearActive(null);
      bumpEngineRevision();
    },
    onFillLayer: () => {
      const why = engine.pixelEditBlockReason();
      if (why) {
        showToast(why);
        return;
      }
      engine.fillOrClearActive(primaryColor);
      bumpEngineRevision();
    },
    onCut: handleCut,
    onCopy: handleCopy,
    onPaste: () => handlePaste(),
    onSelectAll: () => {
      engine.selectAll();
      bumpEngineRevision();
    },
    onDeselect: () => {
      engine.deselect();
      bumpEngineRevision();
    },
    onInvertSelection: () => {
      engine.invertSelection();
      bumpEngineRevision();
    },
    onTransformSelection: () => {
      setActiveTool('transform-selection');
    },
    onOpenSettings: () => setSettingsOpen(true),
    onTransformContent: () => {
      setActiveTool('transform-content');
    },
  };

  const selectionMenu = buildSelectionMenu(
    activeTab
      ? { hasSelection: engine.selectionManager.hasActiveSelection, channels: engine.channels.alpha.map((c) => ({ id: c.id, name: c.name })) }
      : null,
    {
      selectAll: menuHandlers.onSelectAll,
      deselect: menuHandlers.onDeselect,
      invert: menuHandlers.onInvertSelection,
      openOffset: () => {
        flushPendingSessions();
        setSelOffsetDlg(true);
      },
      openSmooth: () => {
        flushPendingSessions();
        setSelSmoothDlg(true);
      },
      openBorder: () => {
        flushPendingSessions();
        setSelBorderDlg(true);
      },
      saveSelection: () => {
        flushPendingSessions();
        const id = engine.saveSelectionToChannel('replace', null);
        if (id) showToast(`Zapisano zaznaczenie jako „${engine.channels.find(id)?.name ?? 'kanał'}” (panel Kanały)`);
        bumpEngineRevision();
      },
      loadSelection: (id) => {
        flushPendingSessions();
        engine.loadChannelAsSelection(id, 'replace');
        bumpEngineRevision();
      },
    }
  );

  const fillSelectionWith = (color: SKColor) => {
    const why = engine.pixelEditBlockReason();
    if (why) {
      showToast(why);
      return;
    }
    engine.fillOrClearActive(color);
    bumpEngineRevision();
  };
  const symState = useSymmetry();
  const editMenu = buildEditMenu(
    activeTab
      ? { canUndo: engine.canUndo(), canRedo: engine.canRedo(), history: engine.historyEntries(), snap: snapEnabled, symmetry: symState }
      : null,
    {
      undo: () => {
        engine.undo();
        bumpEngineRevision();
      },
      redo: () => {
        engine.redo();
        bumpEngineRevision();
      },
      goToHistory: (i) => {
        engine.goToHistory(i);
        bumpEngineRevision();
      },
      cut: handleCut,
      copy: handleCopy,
      copyMerged: handleCopyMerged,
      paste: () => handlePaste(),
      pasteNewRaster: () => {
        opAddLayer();
        handlePaste();
      },
      pasteNewVector: () => {
        opAddVectorLayer();
        handlePaste();
      },
      clear: () => {
        const why = engine.pixelEditBlockReason();
        if (why) {
          showToast(why);
          return;
        }
        engine.fillOrClearActive(null);
        bumpEngineRevision();
      },
      fillPrimary: () => fillSelectionWith(primaryColor),
      fillSecondary: () => fillSelectionWith(secondaryColor),
      toggleSnap: () => setSnapEnabled((v) => !v),
      setSymmetry: (patch) => symmetry.set(patch),
      openSettings: () => setSettingsOpen(true),
      openBrush: () => setBrushDlgOpen(true),
      openGradient: () => setGradientDlgOpen(true),
    }
  );

  const menuGroups: [string, MenuEntry[]][] = [
    ['Plik', fileMenu],
    ['Edycja', editMenu],
    ['Zaznacz', selectionMenu],
    ['Widok', viewMenu],
    ['Obraz', imageMenu],
    ['Warstwy', layersMenu],
  ];
  const menuCommands: MenuCommand[] = [];
  for (const [g, m] of menuGroups) collectMenuCommands(g, m, [], menuCommands);
  menuCommandsRef.current = menuCommands.slice();
  /** Polecenia z menu prawego przycisku na obiektach (dostępne zgodnie z aktualnym zaznaczeniem) i na węźle krzywej. */
  const contextCommands = (): MenuCommand[] => {
    const caps = objectCaps();
    const G = 'Obiekty';
    const defs: [string, ObjectMenuAction, (c: ObjectMenuCaps) => boolean][] = [
      ['Kolejność › Na wierzch', { type: 'order', mode: 'front' }, () => true],
      ['Kolejność › O jedno wyżej', { type: 'order', mode: 'forward' }, () => true],
      ['Kolejność › O jedno niżej', { type: 'order', mode: 'backward' }, () => true],
      ['Kolejność › Na spód', { type: 'order', mode: 'back' }, () => true],
      ['Odbicie › Poziomo', { type: 'flip', axis: 'x' }, () => true],
      ['Odbicie › Pionowo', { type: 'flip', axis: 'y' }, () => true],
      ['Kopia lustrzana › Po lewej', { type: 'mirror', side: 'left' }, () => true],
      ['Kopia lustrzana › Po prawej', { type: 'mirror', side: 'right' }, () => true],
      ['Kopia lustrzana › Powyżej', { type: 'mirror', side: 'up' }, () => true],
      ['Kopia lustrzana › Poniżej', { type: 'mirror', side: 'down' }, () => true],
      ['Kopia lustrzana › Symetria w obu osiach', { type: 'mirror', side: 'all' }, () => true],
      ['Powielanie › Kopie w siatce', { type: 'array', mode: 'grid' }, () => true],
      ['Powielanie › Kopie na okręgu', { type: 'array', mode: 'circle' }, () => true],
      ['Powielanie › Duplikuj obiekty', { type: 'duplicate' }, () => true],
      ['Wyrównaj › Do lewej', { type: 'align', mode: 'left' }, () => true],
      ['Wyrównaj › Do środka w poziomie', { type: 'align', mode: 'hcenter' }, () => true],
      ['Wyrównaj › Do prawej', { type: 'align', mode: 'right' }, () => true],
      ['Wyrównaj › Do góry', { type: 'align', mode: 'top' }, () => true],
      ['Wyrównaj › Do środka w pionie', { type: 'align', mode: 'vcenter' }, () => true],
      ['Wyrównaj › Do dołu', { type: 'align', mode: 'bottom' }, () => true],
      ['Rozmieść › Równe odstępy w poziomie', { type: 'distribute', axis: 'x' }, (c) => c.count >= 3],
      ['Rozmieść › Równe odstępy w pionie', { type: 'distribute', axis: 'y' }, (c) => c.count >= 3],
      ['Kształty › Dodaj (suma)', { type: 'boolean', op: 'union' }, (c) => c.areas >= 2],
      ['Kształty › Wytnij dolnym z górnego', { type: 'boolean', op: 'minus-back' }, (c) => c.areas >= 2],
      ['Kształty › Wytnij górnym z dolnego', { type: 'boolean', op: 'minus-front' }, (c) => c.areas >= 2],
      ['Kształty › Część wspólna', { type: 'boolean', op: 'intersect' }, (c) => c.areas >= 2],
      ['Kształty › Wyklucz (bez części wspólnej)', { type: 'boolean', op: 'xor' }, (c) => c.areas >= 2],
      ['Krzywe › Odsuń…', { type: 'offset' }, (c) => c.canOffset],
      ['Krzywe › Połącz krzywe', { type: 'join' }, (c) => c.canJoin],
      ['Krzywe › Podziel w przecięciach', { type: 'split' }, (c) => c.canSplit],
      ['Krzywe › Zamknij krzywą', { type: 'close' }, (c) => c.hasOpenPath],
      ['Krzywe › Zamień na krzywą', { type: 'toCurve' }, (c) => c.hasShapes],
      ['Krzywe › Tekst wzdłuż ścieżki', { type: 'textOnPath' }, (c) => c.canTextOnPath],
      ['Krzywe › Odwróć strony tekstu na ścieżce', { type: 'textReverse' }, (c) => c.hasPathText],
      ['Krzywe › Zwolnij tekst ze ścieżki', { type: 'textOffPath' }, (c) => c.hasPathText],
      ['Krzywe › Rozdziel krzywą z otworami', { type: 'release' }, (c) => c.hasHoles],
      ['Usuń obiekt', { type: 'delete' }, () => true],
    ];
    const out: MenuCommand[] = defs.map(([name, action, ok]) => ({
      id: `${G}/${name}`,
      group: G,
      name,
      builtin: false,
      disabled: !caps || !ok(caps),
      run: () => {
        const c = objectCaps();
        if (c && ok(c)) handleObjectAction(action);
      },
    }));
    return [...out, ...nodeCommands()];
  };
  const contextCommandsRef = useRef(contextCommands);
  contextCommandsRef.current = contextCommands;
  /** Wszystkie polecenia ze skrótami (menu + menu kontekstowe) w aktualnym stanie. */
  liveCommandsRef.current = () => [...menuCommandsRef.current, ...contextCommandsRef.current()];
  menuCommands.push(...contextCommands());
  // Ctrl+F: zamiast paska wyszukiwania przeglądarki otwieramy wyszukiwarkę narzędzi i poleceń
  useEffect(() => {
    const onFind = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onFind, true);
    return () => window.removeEventListener('keydown', onFind, true);
  }, []);
  const searchEl = searchOpen ? (
    <CommandSearch
      onClose={() => setSearchOpen(false)}
      items={(() => {
        const hasDoc = tabs.length > 0;
        const vecLayer = !!engine.getActiveLayer()?.vectorTarget;
        const out: SearchItem[] = TOOL_KEY_DEFS.map((d) => ({
          id: 'tool:' + d.id,
          kind: 'tool',
          name: d.name,
          hint: toolKeyLabel(d.id) && toolKeyLabel(d.id) !== 'brak' ? toolKeyLabel(d.id)! : 'narzędzie',
          disabled: !hasDoc || (!!d.vector && !vecLayer),
          run: () => setActiveTool(d.id),
        }));
        for (const c of menuCommands) out.push({ id: 'cmd:' + c.id, kind: 'command', name: c.name, hint: c.group, disabled: c.disabled, run: c.run });
        return out;
      })()}
    />
  ) : null;
  // do menu wchodzą aktualne skróty użytkownika jako podpowiedź po prawej stronie
  const hFile = withShortcutHints('Plik', fileMenu);
  const hEdit = withShortcutHints('Edycja', editMenu);
  const hSel = withShortcutHints('Zaznacz', selectionMenu);
  const hView = withShortcutHints('Widok', viewMenu);
  const hImage = withShortcutHints('Obraz', imageMenu);
  const hLayers = withShortcutHints('Warstwy', layersMenu);

  if (launchPending) return <div className="h-screen w-screen bg-[color:var(--h-1e1e1e,#1e1e1e)]" />;

  const titleBarTabs = tabs.map((t) => ({ id: t.id, title: smartTabTitle(t), accent: t.smart ? SMART_TAB_COLOR : undefined, hint: t.smart ? 'Obiekt inteligentny: po zamknięciu lub powrocie do głównej zakładki zawartość jest składana do bitmapy' : undefined, dirty: tabDirty(t) }));

  if (!activeTab) {
    // Wszystkie zakładki zamknięte (albo ekran powitalny wywołany logo, zakładki wtedy zostają na pasku): tylko Nowy i Otwórz mają sens, reszta menu jest wyłączona
    const idleHandlers = Object.fromEntries(
      Object.entries(menuHandlers).map(([k, v]) => [k, typeof v === 'function' && k !== 'onOpenSettings' ? () => {} : v])
    ) as unknown as MenuActionHandlers;
    idleHandlers.canUndo = false;
    idleHandlers.canRedo = false;
    return (
      <UnitsContext.Provider value={{ unit: lengthUnit, dpi: engine.dpi }}>
        <div className="flex flex-col h-screen w-screen overflow-hidden bg-[color:var(--h-1e1e1e,#1e1e1e)] text-[color:var(--h-dddddd,#dddddd)] font-sans">
          <TitleBar tabs={titleBarTabs} activeTabId="" onSelectTab={handleSelectTab} onCloseTab={requestCloseTab} onNewTab={() => setIsNewDocModalOpen(true)} onCloseWindow={() => void requestExit()} />
          <MenuBar handlers={idleHandlers} fileMenu={hFile} editMenu={hEdit} layersMenu={hLayers} imageMenu={hImage} viewMenu={hView} selectionMenu={hSel} />
          <WelcomeScreen
            favorites={favoriteList}
            onCreateFavorite={handleCreateFromFavorite}
            onRemoveFavorite={(f) => favorites.remove(f.id)}
            recents={recentList}
            onNew={() => setIsNewDocModalOpen(true)}
            onOpen={handleOpenFilePicker}
            onOpenRecent={(r) => void handleOpenRecent(r)}
            onRemoveRecent={(r) => recents.remove(r.id)}
            onClearRecent={() => recents.clear()}
          />
          <NewDocumentModal
            isOpen={isNewDocModalOpen}
            onClose={() => setIsNewDocModalOpen(false)}
            onCreate={handleCreateNewDocument}
            defaultTitle={`obraz${tabs.length + 1}.ryc`}
            defaultUnit={lengthUnit}
          />
          {dragActive && <DropOverlay />}
          {firstRunOpen && <FirstRunDialog onClose={finishFirstRun} />}
          {uninstallDlg && <UninstallDialog onCancel={cancelUninstall} />}
          {recoveryEntries && !launchPending && <RecoveryDialog entries={recoveryEntries} busy={recoveryBusy} onRestore={() => void restoreBackups()} onDiscard={() => void discardBackups()} />}
          {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} historyBytes={null} commands={menuCommands} onUninstall={fileAssoc.supported() ? () => { setSettingsOpen(false); setUninstallDlg({ exit: false }); } : undefined} />}
          {searchEl}
          {missingRecent && <MissingFileDialog name={missingRecent.name} path={missingRecent.path} onAnswer={(a) => void answerMissing(a)} />}

          {unsavedDlg && (
            <UnsavedDialog
              names={unsavedDlg.names}
              action={unsavedDlg.action}
              onAnswer={(a) => {
                const r = unsavedDlg.resolve;
                setUnsavedDlg(null);
                r(a);
              }}
            />
          )}
        </div>
      </UnitsContext.Provider>
    );
  }

  return (
    <UnitsContext.Provider value={{ unit: effectiveUnit, dpi: engine.dpi }}>
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[color:var(--h-1e1e1e,#1e1e1e)] text-[color:var(--h-dddddd,#dddddd)] font-sans">
      <TitleBar
        tabs={titleBarTabs}
        onHome={goToWelcome}
        activeTabId={activeTabId}
        onSelectTab={handleSelectTab}
        onCloseTab={requestCloseTab}
        onNewTab={() => setIsNewDocModalOpen(true)}
        onCloseWindow={() => void requestExit()}
      />

      <MenuBar handlers={menuHandlers} fileMenu={hFile} editMenu={hEdit} layersMenu={hLayers} imageMenu={hImage} viewMenu={hView} selectionMenu={hSel} />

      <div style={{ display: uiHidden ? 'none' : 'contents' }}>
      <ToolOptionsBar
        engine={engine}
        brushSettings={brushSettings}
        onChangeSettings={handleUpdateBrushSettings}
        onOpenBrushSettings={() => setBrushDlgOpen(true)}
        brushPresetLabel={brushPresetLabel}
        correctionBrushSettings={correctionBrushSettings}
        onChangeCorrectionBrushSettings={handleUpdateCorrectionBrushSettings}
        colorReplaceSettings={colorReplaceSettings}
        onChangeColorReplaceSettings={handleUpdateColorReplaceSettings}
        stampSettings={stampSettings}
        onChangeStampSettings={handleUpdateStampSettings}
        deformSettings={deformSettings}
        onChangeDeformSettings={handleUpdateDeformSettings}
        patchSettings={patchSettings}
        onChangePatchSettings={handleUpdatePatchSettings}
        selectionSettings={selectionSettings}
        onChangeSelectionSettings={handleUpdateSelectionSettings}
        pipetteSettings={pipetteSettings}
        onChangePipetteSettings={handleUpdatePipetteSettings}
        gradientSettings={gradientSettings}
        onChangeGradientSettings={handleUpdateGradientSettings}
        onOpenGradientDialog={() => setGradientDlgOpen(true)}
        fillGradientOpts={fillGradOpts}
        onChangeFillGradientOpts={(p) => {
          setFillGradOpts((o) => ({ ...o, ...p }));
          applyMultiFill({ ...fillGradient, ...p });
        }}
        fillTexOpts={fillTexOpts}
        onChangeFillTexOpts={(p) => {
          setFillTexOpts((o) => ({ ...o, ...p }));
          const css = (c: SKColor) => `rgba(${c.r},${c.g},${c.b},${+(c.a / 255).toFixed(3)})`;
          const o2 = { ...fillTexOpts, ...p };
          applyMultiFill(undefined, { id: o2.id, scale: o2.scale, angle: o2.angle, fg: fillTexture.fg, bg: o2.bg ? o2.bgc ?? css(secondaryColor) : '' });
        }}
        multiObjects={multiSel ? multiSel.objects : null}
        onMultiPatch={(p) => {
          applyMulti(p, 'Zmiana ustawień obiektów', 'multi-opt');
        }}
        currentFillGradient={fillGradient}
        currentFillTexture={fillTexture}
        gradientLabel={gradientLabel}
        secondaryColor={secondaryColor}
        vectorShapeSettings={vectorShapeSettings}
        onChangeVectorShapeSettings={handleUpdateVectorShapeSettings}
        smartSettings={smartSettings}
        onChangeSmartSettings={handleUpdateSmartSettings}
        onInsertDiskImage={insertDiskImage}
        onRefreshDiskImages={refreshDiskImages}
        guideAxis={guideAxis}
        onChangeGuideAxis={setGuideAxis}
        guideCount={engine.guides.length}
        onClearGuides={() => {
          const gb = engine.snapshotGuides();
          engine.clearGuides();
          engine.recordGuides(gb);
          bumpEngineRevision();
        }}
        lineAndCurveSettings={lineAndCurveSettings}
        onChangeLineAndCurveSettings={handleUpdateLineAndCurveSettings}
        textSettings={textSettings}
        onChangeTextSettings={handleUpdateTextSettings}
        onRequestTextFocus={() => setTextFocusTrigger((c) => c + 1)}
        primaryColor={primaryColor}
        onChangePrimaryColorAlpha={(a) => setPrimaryColor((prev) => ({ ...prev, a }))}
        activeTool={activeTool === 'vector-select' ? (multiSel ? activeTool : vectorEditKind ?? activeTool) : activeTool === 'pen' ? 'bezier' : activeTool}
        flipDisabled={engine.perspectiveActive}
        onFlipHorizontal={() => {
          if (engine.perspectiveActive) return;
          engine.selectionManager.flipHorizontal();
          bumpEngineRevision();
        }}
        onFlipVertical={() => {
          if (engine.perspectiveActive) return;
          engine.selectionManager.flipVertical();
          bumpEngineRevision();
        }}
        onCommitLiveVectorSession={() => setLiveVectorCommitTrigger((c) => c + 1)}
        onCancelLiveVectorSession={() => setLiveVectorCancelTrigger((c) => c + 1)}
        penInfo={penInfo}
        onTogglePenClosed={() => setPenCloseToggleTrigger((c) => c + 1)}
      />
      </div>

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {toastMessage && (
          <div
            style={{ opacity: toastFading ? 0 : 1, transition: `opacity ${TOAST_FADE_MS}ms ease-out` }}
            className="absolute top-3 left-1/2 -translate-x-1/2 bg-[color:var(--h-2b2b2b,#2b2b2b)] border border-[color:var(--h-444444,#444444)] text-[color:var(--h-dddddd,#dddddd)] px-3 py-1.5 rounded shadow-lg text-[11px] flex items-center gap-1.5 z-50 pointer-events-none max-w-[520px]"
          >
            <Lock size={12} className="text-[color:var(--h-999999,#999999)] shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        <div style={{ display: uiHidden ? 'none' : 'contents' }}>
        <Toolbox
          vectorMode={activeIsVector}
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          activeShapeType={vectorShapeSettings.shapeKind}
        />
        </div>

        <CanvasViewport
          bucketTexture={fillTexOpts.bucket ? fillTexture : null}
          engine={engine}
          engineRevision={engineRevision}
          brushSettings={brushSettings}
          correctionBrushSettings={correctionBrushSettings}
          colorReplaceSettings={colorReplaceSettings}
          stampSettings={stampSettings}
          stampBasePoint={stampBasePoint}
          onSetStampBasePoint={setStampBasePoint}
          deformSettings={deformSettings}
          patchSettings={patchSettings}
          selectionSettings={selectionSettings}
          onChangeSelectionSettings={handleUpdateSelectionSettings}
          pipetteSettings={pipetteSettings}
          gradientSettings={gradientSettings}
          vectorShapeSettings={vectorShapeSettings}
          onChangeVectorShapeSettings={handleObjectVectorShapeSettings}
          smartSettings={smartSettings}
          onChangeSmartSettings={handleUpdateSmartSettings}
          guideAxis={guideAxis}
          snapEnabled={snapEnabled}
          guidesVisible={guidesVisible}
          gridVisible={gridVisible}
          rulersVisible={rulersVisible}
          rulerUnit={effectiveUnit}
          onOpenSmartObject={handleOpenSmartObject}
          lineAndCurveSettings={lineAndCurveSettings}
          onChangeLineAndCurveSettings={handleObjectLineAndCurveSettings}
          textSettings={textSettings}
          textFormatRequest={textFormatRequest}
          onSyncTextSettings={handleSyncTextSettings}
          textFocusTrigger={textFocusTrigger}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          activeTool={activeTool}
          activeShapeType={vectorShapeSettings.shapeKind}
          zoom={zoom}
          panOffset={panOffset}
          viewAngle={viewAngle}
          viewFlip={viewFlip}
          onUpdateViewAngle={setViewAngle}
          onUpdateZoom={setZoom}
          onUpdatePan={setPanOffset}
          onContainerSize={setViewSize}
          onPipettePick={(color, isSecondary) => {
            if (isSecondary) {
              setSecondaryColor(color);
            } else {
              setPrimaryColor(color);
              setBrushSettings((prev) => ({ ...prev, color }));
            }
          }}
          onAdjustBrush={adjustBrushParams}
          onCanvasModified={bumpEngineRevision}
          onLiveVectorSessionChange={setIsLiveVectorSessionActive}
          liveVectorCommitTrigger={liveVectorCommitTrigger}
          liveVectorCancelTrigger={liveVectorCancelTrigger}
          penCloseToggleTrigger={penCloseToggleTrigger}
          onPenInfoChange={setPenInfo}
          onVectorEditKind={setVectorEditKind}
          onPropertiesChange={handlePropertiesChange}
              onVectorSelectionChange={bumpEngineRevision}
          onObjectMenu={openObjectMenu}
          vectorEditRequest={vectorEditRequest}
          vectorPasteRequest={vectorPasteRequest}
          onShowToast={showToast}
        />

        <div ref={rightColRef} style={uiHidden ? { display: 'none' } : undefined} className="w-[224px] bg-[color:var(--h-1e1e1e,#1e1e1e)] border-l border-[color:var(--h-2c2c2d,#2c2c2d)] p-2 flex flex-col overflow-hidden z-10 select-none flex-shrink-0">
          <div className="shrink-0 overflow-hidden" style={{ height: rightTopH }} data-testid="right-top">
          <ColorPanel
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            // Zmiana koloru nie zmienia pikseli dokumentu, więc nie wymusza ponownego złożenia warstw
            // (sesje gradientu, wiadra i figur odświeżają się same, bo zależą od koloru)
            onChangePrimaryColor={setPrimaryColor}
            onChangeSecondaryColor={setSecondaryColor}
            tab={rightTab}
            onChangeTab={setRightTab}
            propsContent={<PropertiesPanel desc={propsState.desc} api={propsState.api} />}
            navContent={
              <NavigatorPanel
                engine={engine}
                zoom={zoom}
                panOffset={panOffset}
                viewSize={stageSize(viewSize.width, viewSize.height, viewAngle)}
                onChangeZoom={setZoom}
                onChangePan={setPanOffset}
              />
            }
          />
          </div>
          <div
            role="separator"
            aria-orientation="horizontal"
            data-testid="right-splitter"
            title="Przeciągnij, aby zmienić wysokość górnego panelu (dwuklik: domyślna)"
            onPointerDown={startRightSplit}
            onDoubleClick={() => {
              setRightTopH(RIGHT_TOP_DEFAULT);
              persist.set(RIGHT_TOP_KEY, String(RIGHT_TOP_DEFAULT));
            }}
            className="shrink-0 h-2 my-0.5 cursor-row-resize flex items-center group"
          >
            <div className="w-full h-px bg-[color:var(--h-333333,#333333)] group-hover:bg-[color:var(--h-007acc,#007acc)] group-hover:h-0.5 transition-colors" />
          </div>
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <LayersPanel
            tab={bottomTab}
            onChangeTab={(t) => {
              // powrót do panelu Warstwy kończy edycję kanału alfa: narzędzia znów rysują na warstwie
              if (t === 'layers' && engine.channelEdit) {
                engine.exitChannelEdit();
                bumpEngineRevision();
              }
              setBottomTab(t);
            }}
            channelsContent={bottomTab === 'channels' ? <ChannelsPanel engine={engine} onChanged={bumpEngineRevision} /> : null}
            historyContent={(() => {
              const h = engine.historyEntries();
              return (
                <HistoryPanel
                  labels={h.labels}
                  current={h.current}
                  onGoTo={(i) => {
                    engine.goToHistory(i);
                    bumpEngineRevision();
                  }}
                />
              );
            })()}
            layers={engine.layers}
            activeLayerIndex={engine.activeLayerIndex}
            onSelectLayer={(idx) => {
              if (engine.bucketSeedPoint) engine.commitPaintBucketSession();
              if (engine.gradientStartPoint) engine.commitGradientSession();
              // Kliknięcie samej warstwy odznacza obiekty (także otwarty do edycji na płótnie) i efekty wewnątrz niej
              if (engine.vec.editing || engine.vec.getSelection()) {
                engine.vec.settle();
                engine.vec.clearSelection();
              }
              // Zachowuje cel edycji (piksele lub maska) wybranej warstwy. Zmiana warstwy kończy podgląd maski
              engine.setEditTarget(idx, engine.layers[idx]?.editMask ? 'mask' : 'pixels');
              engine.selectedCorrection = null;
              bumpEngineRevision();
            }}
            onSelectTarget={(idx, target) => {
              // wybór miniatury warstwy albo maski to też kliknięcie warstwy: zaznaczenie obiektów i efektów znika
              if (engine.vec.editing || engine.vec.getSelection()) {
                engine.vec.settle();
                engine.vec.clearSelection();
              }
              engine.selectedCorrection = null;
              engine.setEditTarget(idx, target);
              bumpEngineRevision();
            }}
            onViewMask={(idx) => {
              engine.setMaskView(idx);
              bumpEngineRevision();
            }}
            maskViewIndex={engine.maskView ? engine.layers.indexOf(engine.maskView) : null}
            onAddMask={() => {
              engine.addLayerMask(engine.selectionManager.hasActiveSelection);
              bumpEngineRevision();
            }}
            onApplyMask={() => {
              engine.removeLayerMask(true);
              bumpEngineRevision();
            }}
            onToggleMaskEnabled={(idx) => {
              engine.toggleMaskEnabled(idx);
              bumpEngineRevision();
            }}
            onToggleMaskLink={(idx) => {
              engine.toggleMaskLink(idx);
              bumpEngineRevision();
            }}
            hasSelection={engine.selectionManager.hasActiveSelection}
            corrOnlyActive={corrOnlyActive}
            onChangeCorrOnlyActive={setCorrOnlyActive}
            editingCorrectionId={correctionDlg ? correctionDlg.correction.id : null}
            editingStylesLayerId={stylesDlg ? stylesDlg.layer.id : null}
            onOpenStyles={(idx) => startStylesEdit(idx)}
            onToggleStylesVisible={(idx) => {
              if (!engine.toggleStylesVisible(idx)) showToast('Nie można zmienić stylizacji: warstwa jest zablokowana');
              bumpEngineRevision();
            }}
            onOpenCorrection={(idx, type, onlyActive) => startCorrectionEdit(idx, { type, onlyActive })}
            onEditCorrection={(idx, id) => startCorrectionEdit(idx, { id })}
            onRepeatEffect={repeatEffect}
            lastFilterName={lastEffects.filter ? correctionName(lastEffects.filter.type) : null}
            lastCorrectionName={lastEffects.correction ? correctionName(lastEffects.correction.type) : null}
            onToggleCorrection={(idx, id) => {
              if (!engine.toggleCorrection(idx, id)) showToast('Nie można zmienić korekcji: warstwa jest zablokowana');
              bumpEngineRevision();
            }}
            onMoveCorrection={(from, id, to, at) => {
              const a = engine.layers[from];
              const b = engine.layers[to];
              if ((a && engine.correctionsLocked(a)) || (b && engine.correctionsLocked(b))) {
                showToast('Nie można przenieść korekcji: warstwa jest zablokowana');
                return;
              }
              engine.moveCorrection(from, id, to, at);
              bumpEngineRevision();
            }}
            onToggleCorrectionsExpanded={(idx) => {
              engine.setCorrectionsExpanded(idx, !engine.layers[idx]?.correctionsExpanded);
              bumpEngineRevision();
            }}
            onAddGroup={opAddGroup}
            onToggleExpand={(idx) => {
              const g = engine.layers[idx];
              const act = engine.getActiveLayer();
              // Zwijana grupa z aktywną warstwą w środku: zaznaczana jest grupa (ukryta warstwa nie może być celem przycisków panelu)
              const hidesActive = !!g && g.isGroup && g.expanded && !!act && act !== g && act.groupId === g.id;
              if (hidesActive) {
                if (engine.bucketSeedPoint) engine.commitPaintBucketSession();
                if (engine.gradientStartPoint) engine.commitGradientSession();
              }
              engine.toggleGroupExpanded(idx);
              if (hidesActive) {
                engine.setEditTarget(idx, g.editMask ? 'mask' : 'pixels');
                engine.selectedCorrection = null;
              }
              bumpEngineRevision();
            }}
            onAddVectorLayer={opAddVectorLayer}
            selectedVectorObjects={engine.vec.getSelection()}
            pendingVectorObject={(() => {
              const act = engine.getActiveLayer();
              if (!isLiveVectorSessionActive || !act?.vectorTarget || engine.vec.editing) return null;
              const names: Record<string, string> = { line: 'Linia', bezier: 'Krzywa', shapes: 'Kształt', text: 'Tekst', pen: 'Pisak' };
              return { layerId: act.id, label: names[activeTool] ?? 'Obiekt' };
            })()}
            onSelectVectorObjects={(idx, ids) => {
              // Lista pokazuje obiekty bieżącego celu edycji warstwy (maska albo piksele), więc cel zostaje bez zmian
              engine.setEditTarget(idx, engine.layers[idx]?.editMask && engine.layers[idx]?.hasMask ? 'mask' : 'pixels');
              setActiveToolRaw('vector-select');
              engine.vec.settle();
              engine.vec.setSelection(engine.layers[idx]?.id ?? null, ids);
              bumpEngineRevision();
            }}
            onOpenSmartObject={handleOpenSmartObject}
            onEditVectorObject={(idx, id) => {
              // Lista pokazuje obiekty bieżącego celu edycji warstwy (maska albo piksele), więc cel zostaje bez zmian
              engine.setEditTarget(idx, engine.layers[idx]?.editMask && engine.layers[idx]?.hasMask ? 'mask' : 'pixels');
              setActiveToolRaw('vector-select');
              setVectorEditRequest((r) => ({ n: (r?.n ?? 0) + 1, layerIndex: idx, id }));
              bumpEngineRevision();
            }}
            onToggleVectorObject={(idx, id, vis, ids) => {
              if (ids && ids.length > 1) engine.vec.setObjectsVisible(idx, ids, vis);
              else engine.vec.setObjectVisible(idx, id, vis);
              bumpEngineRevision();
            }}
            onRenameVectorObject={(idx, id, name) => {
              engine.vec.renameObject(idx, id, name);
              bumpEngineRevision();
            }}
            onMoveVectorObject={(from, id, to, pos) => {
              if (!engine.vec.moveObject(from, id, to, pos)) showToast('Nie można przenieść obiektu: warstwa jest zablokowana albo nie jest wektorowa');
              bumpEngineRevision();
            }}
            onAddLayer={opAddLayer}
            onRemoveLayer={opRemove}
            onDuplicateLayer={opDuplicate}
            mergeDownApplies={engine.applyEffectsMode !== 'none'}
            applyEffectsMode={engine.applyEffectsMode}
            selectedCorrection={engine.selectedCorrection}
            selectedCorrectionIds={engine.selectedCorrectionIds}
            onSelectCorrection={(idx, id, mode) => {
              engine.setEditTarget(idx, 'pixels');
              engine.selectCorrection(idx, id, mode);
              bumpEngineRevision();
            }}
            onMoveCorrectionToStack={(from, id, target, place) => {
              const a = engine.layers[from];
              if (a && engine.correctionsLocked(a)) {
                showToast('Nie można przenieść korekcji: warstwa jest zablokowana');
                return;
              }
              engine.moveCorrectionToStack(from, id, target, place);
              bumpEngineRevision();
            }}
            onConvertLayer={handleConvertLayer}
            onMergeDown={opMergeDown}
            onMoveUp={opMoveUp}
            onMoveDown={opMoveDown}
            onMoveAdjustmentToLayer={(a, t, i) => {
              engine.moveAdjustmentToLayer(a, t, i);
              bumpEngineRevision();
            }}
            onMoveLayerTo={(from, to, place) => {
              engine.moveLayerTo(from, to, place);
              bumpEngineRevision();
            }}
            onToggleVisibility={(idx) => {
              engine.toggleLayerVisibility(idx);
              bumpEngineRevision();
            }}
            onToggleLock={(idx) => {
              engine.toggleLayerLock(idx);
              bumpEngineRevision();
            }}
            onChangeOpacity={(idx, opacity, recordOldValue) => {
              engine.setLayerOpacity(idx, opacity, recordOldValue);
              bumpEngineRevision();
            }}
            onChangeBlendMode={(idx, mode: SKBlendMode) => {
              engine.setLayerBlendMode(idx, mode);
              bumpEngineRevision();
            }}
            onRenameLayer={(idx, newName) => {
              if (engine.layers[idx]) {
                engine.layers[idx].name = newName;
                bumpEngineRevision();
              }
            }}
          />
          </div>
        </div>
      </div>

      {imageDlg === 'resize' && (
        <ImageResizeDialog
          width={engine.width}
          height={engine.height}
          dpi={engine.dpi}
          defaultUnit={effectiveUnit}
          onCancel={() => setImageDlg(null)}
          onApply={(r) => {
            const res = engine.resizeImage(r.width, r.height, r.method, r.dpi !== engine.dpi ? r.dpi : undefined);
            setImageDlg(null);
            if (!res.ok) showToast(res.reason);
            else showToast(`Rozmiar obrazu: ${engine.width} × ${engine.height} px`);
            bumpEngineRevision();
          }}
        />
      )}
      {imageDlg === 'canvas' && (
        <CanvasSizeDialog
          width={engine.width}
          height={engine.height}
          dpi={engine.dpi}
          defaultUnit={effectiveUnit}
          onCancel={() => setImageDlg(null)}
          onApply={(r) => {
            const res = engine.resizeCanvas(r.width, r.height, r.ax, r.ay);
            setImageDlg(null);
            if (!res.ok) showToast(res.reason);
            else showToast(`Rozmiar płótna: ${engine.width} × ${engine.height} px`);
            bumpEngineRevision();
          }}
        />
      )}

      {pasteFitDlg && (
        <PasteFitDialog
          imageW={pasteFitDlg.iw}
          imageH={pasteFitDlg.ih}
          canvasW={engine.width}
          canvasH={engine.height}
          crops={pasteFitDlg.crops}
          onChoose={(c) => {
            const r = pasteFitDlg.resolve;
            setPasteFitDlg(null);
            r(c);
          }}
        />
      )}

      {dragActive && <DropOverlay />}
      {dropImages && <DropImagesDialog names={dropImages.map((d) => d.file.name)} activeLayerName={engine.getActiveLayer()?.name ?? ''} onAnswer={(a) => void answerDropImages(a)} />}
      {firstRunOpen && <FirstRunDialog onClose={finishFirstRun} />}
      {uninstallDlg && <UninstallDialog onCancel={cancelUninstall} />}
      {recoveryEntries && !launchPending && <RecoveryDialog entries={recoveryEntries} busy={recoveryBusy} onRestore={() => void restoreBackups()} onDiscard={() => void discardBackups()} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} historyBytes={activeTab ? engine.getHistoryBytes() : null} commands={menuCommands} onUninstall={fileAssoc.supported() ? () => { setSettingsOpen(false); setUninstallDlg({ exit: false }); } : undefined} />}
      {brushDlgOpen && <BrushDialog settings={brushSettings} onChange={handleUpdateBrushSettings} presetId={brushPresetId} onPresetId={setBrushPresetId} onClose={() => setBrushDlgOpen(false)} />}
      {objMenu && <ObjectMenu x={objMenu.x} y={objMenu.y} caps={objMenu.caps} onAction={handleObjectAction} onClose={() => setObjMenu(null)} />}
      {arrayDlg && (
        <ArrayDialog
          initialMode={arrayDlg}
          objectCount={engine.vec.getSelection()?.ids.length ?? 1}
          onApply={applyArray}
          onClose={() => setArrayDlg(null)}
        />
      )}
      {offsetDlg && <OffsetDialog dpi={engine.dpi} defaultUnit={effectiveUnit} allClosed={offsetDlg.allClosed} allOpen={offsetDlg.allOpen} onApply={applyOffset} onCancel={() => setOffsetDlg(null)} />}
      {gradientDlgOpen && (
        <GradientDialog
          stops={gradientSettings.stops}
          presetId={gradientPresetId}
          primary={primaryColor}
          secondary={secondaryColor}
          onStops={(stops) => {
            setGradientSettings((prev) => ({ ...prev, stops }));
            applyMultiFill({ ...fillGradient, stops: stops ? stops.map((x) => ({ ...x })) : fillGradient.stops });
          }}
          onPresetId={setGradientPresetId}
          onClose={() => setGradientDlgOpen(false)}
        />
      )}
      {searchEl}
      {missingRecent && <MissingFileDialog name={missingRecent.name} path={missingRecent.path} onAnswer={(a) => void answerMissing(a)} />}
      {exportOpen && activeTab && <ExportDialog engine={engine} baseName={activeTab.title} onClose={() => setExportOpen(false)} onExport={handleExportFile} />}
      {printOpen && activeTab && <PrintDialog engine={engine} docName={activeTab.title} onClose={() => setPrintOpen(false)} />}
      {propsOpen && activeTab && (
        <DocPropsDialog
          engine={engine}
          file={{ name: activeTab.smart ? `${activeTab.title} (obiekt inteligentny)` : activeTab.file?.name ?? `${activeTab.title}.ryc`, location: activeTab.smart ? 'Część dokumentu nadrzędnego' : activeTab.file ? activeTab.file.path ?? activeTab.file.name : null, fileSize: activeTab.fileSize ?? null, savedAt: activeTab.savedAt ?? null, dirty: tabDirty(activeTab) }}
          onClose={() => setPropsOpen(false)}
          onChangeDpi={(dpi) => {
            const r = engine.resizeImage(engine.width, engine.height, 'bicubic', dpi);
            if (!r.ok) showToast(r.reason);
            bumpEngineRevision();
          }}
        />
      )}
      {unsavedDlg && (
        <UnsavedDialog
          names={unsavedDlg.names}
          action={unsavedDlg.action}
          onAnswer={(a) => {
            const r = unsavedDlg.resolve;
            setUnsavedDlg(null);
            r(a);
          }}
        />
      )}

      {selOffsetDlg && (
        <SelectionOffsetDialog
          dpi={engine.dpi}
          defaultUnit={effectiveUnit}
          maxPx={Math.max(engine.width, engine.height)}
          onCancel={() => setSelOffsetDlg(false)}
          onApply={(r) => {
            const res = engine.offsetSelection(r.delta, r.feather);
            setSelOffsetDlg(false);
            if (!res.ok) showToast(res.reason ?? 'Nie udało się zmienić zaznaczenia');
            else if (!engine.selectionManager.hasActiveSelection) showToast('Zaznaczenie zniknęło po zmniejszeniu');
            bumpEngineRevision();
          }}
        />
      )}

      {selSmoothDlg && (
        <SelectionSmoothDialog
          dpi={engine.dpi}
          defaultUnit={effectiveUnit}
          maxPx={Math.max(engine.width, engine.height)}
          onCancel={() => setSelSmoothDlg(false)}
          onApply={(r) => {
            const res = engine.smoothSelection(r);
            setSelSmoothDlg(false);
            if (!res.ok) showToast(res.reason ?? 'Nie udało się wygładzić zaznaczenia');
            else if (!engine.selectionManager.hasActiveSelection) showToast('Zaznaczenie zniknęło po wygładzeniu');
            bumpEngineRevision();
          }}
        />
      )}

      {selBorderDlg && (
        <SelectionBorderDialog
          dpi={engine.dpi}
          defaultUnit={effectiveUnit}
          maxPx={Math.max(engine.width, engine.height)}
          onCancel={() => setSelBorderDlg(false)}
          onApply={(r) => {
            const res = engine.borderSelection(r.width, r.feather);
            setSelBorderDlg(false);
            if (!res.ok) showToast(res.reason ?? 'Nie udało się utworzyć obramowania');
            bumpEngineRevision();
          }}
        />
      )}

      {layerPropsDlg && (() => {
        const dlg = layerPropsDlg;
        const idx = () => engine.layers.indexOf(dlg.layer);
        const close = () => setLayerPropsDlg(null);
        return (
          <LayerPropsDialog
            kind={dlg.kind}
            layerName={dlg.layer.name}
            isGroup={dlg.layer.isGroup}
            initialBlend={dlg.blend}
            initialOpacity={dlg.opacity}
            onPreviewBlend={(m) => {
              engine.previewLayerBlendMode(idx(), m);
              bumpEngineRevision();
            }}
            onPreviewOpacity={(v) => {
              engine.setLayerOpacity(idx(), v);
              bumpEngineRevision();
            }}
            onOk={(value) => {
              if (dlg.kind === 'blend') {
                // podgląd zmienił już warstwę bez historii: wraca stary tryb, a zmiana trafia do historii jednym wpisem
                engine.previewLayerBlendMode(idx(), dlg.blend);
                engine.setLayerBlendMode(idx(), value as SKBlendMode);
              } else {
                engine.setLayerOpacity(idx(), value as number, dlg.opacity);
              }
              close();
              bumpEngineRevision();
            }}
            onCancel={() => {
              if (dlg.kind === 'blend') engine.previewLayerBlendMode(idx(), dlg.blend);
              else engine.setLayerOpacity(idx(), dlg.opacity);
              close();
              bumpEngineRevision();
            }}
          />
        );
      })()}

      <StatusBar
        statusText={(() => {
          const h = toolHint(activeTool);
          return h ? `${h.title}: ${h.text}` : '';
        })()}
        docWidth={engine.width}
        docHeight={engine.height}
        zoom={zoom}
        onZoomIn={viewZoomIn}
        onZoomOut={viewZoomOut}
        onActualSize={viewActualSize}
        onFitWindow={viewFitWindow}
        viewAngle={viewAngle}
        viewFlip={viewFlip}
        onViewAngle={setViewAngle}
        onViewFlip={toggleViewFlip}
        onViewReset={resetViewRotation}
        unit={effectiveUnit}
        onUnitChange={setLengthUnit}
        unitsLocked={!!activeTab?.smart}
        dpi={engine.dpi}
        snapEnabled={snapEnabled}
        onToggleSnap={() => setSnapEnabled((v) => !v)}
        guidesVisible={guidesVisible}
        onToggleGuides={() => setGuidesVisible((v) => !v)}
        rulersVisible={rulersVisible}
        onToggleRulers={() => setRulersVisible((v) => !v)}
        gridVisible={gridVisible}
        onToggleGrid={() => setGridVisible((v) => !v)}
        effectsVisible={effectsVisible}
        onToggleEffects={() => setEffectsVisible((v) => !v)}
      />

      {correctionDlg && correctionDlg.engine === engine && (
        <CorrectionDialog
          key={correctionDlg.correction.id + correctionDlg.token}
          correction={correctionDlg.correction}
          layerName={correctionDlg.layer.isAdjustment ? null : correctionDlg.layer.name}
          isNew={correctionDlg.isNew}
          histogram={correctionDlg.histogram}
          onChangeParams={(params) => {
            engine.updateCorrectionLive({ params });
            scheduleLiveRefresh();
          }}
          onPreviewToggle={(on) => {
            engine.updateCorrectionLive({ enabled: on });
            scheduleLiveRefresh();
          }}
          onOk={() => finishCorrectionEdit(true)}
          onCancel={() => finishCorrectionEdit(false)}
        />
      )}

      {stylesDlg && stylesDlg.engine === engine && (
        <StylesDialog
          key={stylesDlg.layer.id + stylesDlg.token}
          layerName={stylesDlg.layer.name}
          initial={stylesDlg.initial}
          isNew={stylesDlg.isNew}
          onChange={(styles) => {
            engine.updateStylesLive(styles);
            scheduleLiveRefresh();
          }}
          onOk={() => finishStylesEdit(true)}
          onCancel={() => finishStylesEdit(false)}
        />
      )}

      <NewDocumentModal
        isOpen={isNewDocModalOpen}
        onClose={() => setIsNewDocModalOpen(false)}
        onCreate={handleCreateNewDocument}
        defaultTitle={`obraz${tabs.length + 1}.ryc`}
        defaultUnit={lengthUnit}
      />
    </div>
    </UnitsContext.Provider>
  );
}
