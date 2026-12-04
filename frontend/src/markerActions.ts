import { api, type Marker } from './api';
import { ask } from './stores/dialogStore';
import { promptName, useMarkers } from './stores/markersStore';
import { useSources } from './stores/sourcesStore';
import { useTabs } from './stores/tabsStore';
import { useTree } from './stores/treeStore';
import { useUi } from './stores/uiStore';
import { copyText } from './clipboard';
import { ancestorsOf } from './tree';
import { isSourceId } from './sources';
import { contextOf, markerBlock, sectionTitle, selectionToFragment } from './markdown/markers';

/** Marcadores (K-01 a K-41, ADR-0058): crear, copiar, renombrar, quitar e ir al origen. */

function fail(e: unknown, fallback: string) {
  useUi.getState().notify(e instanceof Error ? e.message : fallback, 'error');
}

/** K-30: las madres y el título de la nota; en una fuente, la fuente, sus carpetas y el fichero. Vacío si no está. */
export function originLabel(originId: string): string {
  if (isSourceId(originId)) {
    const nodes = useSources.getState().nodes;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const path: string[] = [];
    for (let n = byId.get(originId); n && path.length < 64; n = n.parentId ? byId.get(n.parentId) : undefined) path.unshift(n.title);
    return path.join(' / ');
  }
  const nodes = useTree.getState().nodes;
  const node = nodes.find((n) => n.id === originId);
  if (!node) return '';
  return [...ancestorsOf(nodes, originId), node].map((n) => n.title).join(' / ');
}

/** K-21, K-22: el nombre o, si no tiene, el principio del texto marcado. */
export function markerLabel(marker: Pick<Marker, 'name' | 'fragment'>): string {
  if (marker.name) return marker.name;
  const text = marker.fragment.replace(/[#*_`>|~[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > 60 ? `${text.slice(0, 60)}…` : text || 'Marcador';
}

/** K-01 a K-05: crea el marcador de la selección y copia su bloque. */
export async function createMarker(originId: string, source: string, root: Element, range: Range): Promise<void> {
  const fragment = selectionToFragment(source, root, range);
  if (!fragment) {
    useUi.getState().notify('No se pudo marcar esa selección', 'error');
    return;
  }
  const name = await promptName('Marcar', sectionTitle(source, fragment.start), 'Crear');
  if (name === null) return;
  try {
    const marker = await api.createMarker({ originId, name, fragment: fragment.text, ...contextOf(source, fragment.start, fragment.end) });
    useMarkers.getState().added(marker);
    await copyText(markerBlock(marker.id), 'Marcador creado y copiado');
  } catch (e) {
    fail(e, 'No se pudo crear el marcador');
  }
}

/** K-11 */
export function copyMarker(id: string): Promise<void> {
  return copyText(markerBlock(id), 'Marcador copiado');
}

/** K-11 */
export async function renameMarker(id: string): Promise<void> {
  const current = useMarkers.getState().list.find((m) => m.id === id);
  const name = await promptName('Renombrar marcador', current?.name ?? '', 'Guardar');
  if (name === null) return;
  try {
    useMarkers.getState().renamed(await api.renameMarker(id, name));
  } catch (e) {
    fail(e, 'No se pudo renombrar el marcador');
  }
}

/** K-11: pide confirmación y, si alguna nota lo incluye, dice cuántas y nombra hasta cinco. */
export async function removeMarker(id: string): Promise<void> {
  let usages: { id: string; title: string }[] = [];
  try {
    usages = await api.markerUsages(id);
  } catch (e) {
    fail(e, 'No se pudo comprobar dónde se usa el marcador');
    return;
  }
  const shown = usages.slice(0, 5).map((u) => `«${u.title}»`).join(', ');
  const more = usages.length > 5 ? ` y ${usages.length - 5} más` : '';
  const body =
    usages.length === 0
      ? 'Ninguna nota incluye este marcador.'
      : `${usages.length === 1 ? 'Lo incluye 1 nota' : `Lo incluyen ${usages.length} notas`}: ${shown}${more}. Sus cajas se verán rotas.`;
  const answer = await ask({
    title: 'Quitar marcador',
    body,
    options: [
      { value: 'cancel', label: 'Cancelar' },
      { value: 'remove', label: 'Quitar', primary: true },
    ],
    cancelValue: 'cancel',
  });
  if (answer !== 'remove') return;
  try {
    await api.deleteMarker(id);
    useMarkers.getState().removed(id);
  } catch (e) {
    fail(e, 'No se pudo quitar el marcador');
  }
}

/** K-31: abre el origen en consulta y pide a su vista que se desplace hasta la zona marcada. */
export async function goToMarker(id: string, newTab: boolean): Promise<void> {
  const marker = useMarkers.getState().details[id] ?? useMarkers.getState().list.find((m) => m.id === id);
  if (!marker) return;
  try {
    useMarkers.getState().requestReveal(marker.originId, id);
    await useTabs.getState().open(marker.originId, { newTab, preview: !newTab, mode: 'view' });
  } catch (e) {
    useMarkers.getState().clearReveal();
    fail(e, 'No se pudo abrir el origen');
  }
}
