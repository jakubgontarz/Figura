import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installTooltipSuppress } from './core/ToolHints.ts';
import { installOverlayScrollbars } from './core/OverlayScrollbars.ts';

import { applyTheme } from './core/Theme.ts';
import { settings } from './core/Settings.ts';
import { initPersist } from './core/Persist.ts';
import { initTextures } from './core/Textures.ts';
import { WindowResizeHandles } from './components/TitleBar.tsx';
import { restoreWindowState, trackWindowState } from './platform/windowState.ts';

const syncTheme = () => applyTheme(settings.get().theme, settings.get().accent);
syncTheme();
settings.subscribe(syncTheme);
installTooltipSuppress();
installOverlayScrollbars();
// Bez domyślnego menu kontekstowego przeglądarki/WebView2 (poza polami tekstowymi, gdzie służy do kopiuj/wklej)
document.addEventListener('contextmenu', (e) => {
  const t = e.target as HTMLElement | null;
  if (t && (t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, [contenteditable="true"]'))) return;
  e.preventDefault();
});

// W aplikacji Tauri ustawienia i presety leżą w pliku w folderze użytkownika: wczytujemy je przed startem interfejsu
void initPersist()
  .then(() => settings.reload())
  .catch(() => {})
  .then(() => initTextures())
  .catch(() => {})
  .then(() => restoreWindowState())
  .then(() => {
    trackWindowState();
    createRoot(document.getElementById('root')!).render(
      <>
        <App />
        <WindowResizeHandles />
      </>
    );
  });
