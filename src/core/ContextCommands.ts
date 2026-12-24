/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MenuCommand } from './ToolKeys.ts';

/**
 * Polecenia z menu kontekstowych prawego przycisku (węzeł krzywej, obiekty wektorowe) jako zwykłe polecenia:
 * można im przypisać skrót (Ustawienia) i uruchamiać je z wyszukiwarki Ctrl+F. Są dostępne tylko tam, gdzie pozycja
 * pojawia się w menu; w pozostałych przypadkach są wyszarzone, a skrót nic nie robi.
 */

/** Dostawca poleceń węzła krzywej: rejestruje go edytor krzywej na płótnie (stan sesji czytany w chwili wywołania). */
let nodeProvider: (() => MenuCommand[]) | null = null;
export const setNodeCommandProvider = (p: (() => MenuCommand[]) | null) => {
  nodeProvider = p;
};
export const nodeCommands = (): MenuCommand[] => (nodeProvider ? nodeProvider() : []);
