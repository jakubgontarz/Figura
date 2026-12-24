/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SamCore, type FromWorker, type ToWorker } from './samCore.ts';

/**
 * Wątek roboczy zaznaczania AI: ładuje onnxruntime-web, trzyma sesje i embedding. Sam wątek tylko przekazuje wiadomości
 * do `SamCore` (ta sama logika działa też w głównym wątku, gdy `Worker` jest niedostępny).
 */
interface WorkerScope {
  onmessage: ((e: { data: ToWorker }) => void) | null;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;
const core = new SamCore((m: FromWorker, tr?: Transferable[]) => scope.postMessage(m, tr ?? []));
scope.onmessage = (e) => core.handle(e.data);
