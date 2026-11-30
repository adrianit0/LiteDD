import { api, ApiError, type Reference } from './api';
import { useTabs } from './stores/tabsStore';
import { useSqlRuns } from './stores/sqlRunStore';
import { useTree } from './stores/treeStore';
import { useUi } from './stores/uiStore';
import { ask } from './stores/dialogStore';
import { normalize, type Destination } from './treeOps';
import { copyText } from './clipboard';
import { noteUrl } from './markdown/links';
import type { NoteType } from './types';
import type { MenuItem } from './components/ContextMenu';
import { useSources } from './stores/sourcesStore';
import { parseSourceId, sourceNodeId } from './sources';

function fail(e: unknown, fallback: string) {
  useUi.getState().notify(e instanceof Error ? e.message : fallback, 'error');
}

/**
 * N-03, P-02, P-03, P-14: clic abre o activa, en una pestaña provisional; clic central abre siempre una
 * pestaña nueva y fija.
 */
export async function openNote(id: string, newTab = false): Promise<void> {
  try {
    await useTabs.getState().open(id, { newTab, preview: !newTab });
  } catch (e) {
    fail(e, 'No se pudo abrir la nota');
  }
}

/**
 * Q-108, ADR-0049: abre la nota de una referencia en una pestaña nueva, fija y activa (P-03), con el valor en su única
 * variable, y la ejecuta. Comprueba lo mismo que la consulta del recuadro (Q-105): si la nota no existe, está en la
 * papelera o no es SQL, no la abre; si no tiene una sola variable o no es una consulta, la abre sin ejecutar. Con
 * errores de análisis la abre sin ejecutar y sin aviso, porque la pestaña ya los muestra.
 */
export async function openReference(reference: Reference, value: string): Promise<void> {
  const warn = (problem: string) => useUi.getState().notify(`La nota de la referencia «${reference.table}» ${problem}`, 'error');
  const node = useTree.getState().nodes.find((n) => n.id === reference.noteId);
  if (!node) return warn('no existe o está en la papelera');
  if (node.type !== 'sql') return warn('no es una nota SQL');
  let tabId: string;
  try {
    tabId = await useTabs.getState().open(node.id, { newTab: true });
  } catch (e) {
    return fail(e, 'No se pudo abrir la nota');
  }
  await useSqlRuns.getState().analyze(tabId);
  // Sin análisis, la pestaña ya se cerró o muestra el error.
  const analysis = useSqlRuns.getState().runs[tabId]?.analysis;
  if (!analysis) return;
  const clean = analysis.errors.length === 0;
  if (clean && analysis.variables.length !== 1) return warn('debe tener una sola variable');
  if (analysis.variables.length === 1) {
    useTabs.getState().setSql(tabId, { values: { [analysis.variables[0].name]: value }, page: 1 });
  }
  if (!clean) return;
  if (analysis.kind !== 'query' || analysis.forbiddenClause != null) return warn('no es una consulta');
  await useSqlRuns.getState().execute(tabId, 1);
}

/** ADR-0045: lo que llega en el evento open del canal de presencia. */
export interface OpenRequest {
  noteId?: string | null;
  title?: string | null;
}

/** El árbol y las pestañas restauradas, para no abrir la nota antes de tiempo. */
function whenLoaded(): Promise<void> {
  const ready = () => useTree.getState().loaded && useTabs.getState().restored;
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (!ready()) return;
      stopTree();
      stopTabs();
      resolve();
    };
    const stopTree = useTree.subscribe(check);
    const stopTabs = useTabs.subscribe(check);
  });
}

/**
 * N-95: un enlace litedd://note/<id> pulsado fuera abre la nota como un clic en el árbol. N-96: un título abre
 * la única nota que se llama así, sin distinguir mayúsculas ni acentos; si no la hay, la búsqueda rápida. Una nota
 * obsoleta se abre igual (N-84).
 */
export async function openFromOutside(request: OpenRequest): Promise<void> {
  await whenLoaded();
  const nodes = useTree.getState().nodes;
  if (request.noteId) {
    if (!nodes.some((n) => n.id === request.noteId)) {
      useUi.getState().notify('La nota del enlace no existe o está en la papelera', 'error');
      return;
    }
    useUi.getState().setQuickSearch(false);
    await openNote(request.noteId);
    return;
  }
  const title = request.title?.trim();
  if (!title) return;
  const wanted = normalize(title);
  const matches = nodes.filter((n) => normalize(n.title.trim()) === wanted);
  // ADR-0046: entre varias con ese título, la única que no está obsoleta.
  const current = matches.filter((n) => !n.obsolete);
  const match = current.length === 1 ? current[0] : matches.length === 1 ? matches[0] : null;
  if (match) {
    useUi.getState().setQuickSearch(false);
    await openNote(match.id);
  } else {
    useUi.getState().setQuickSearch(true, title);
  }
}

/** N-94: copia litedd://note/<id> para pegarlo fuera de LiteDD. */
export function copyNoteLink(id: string): Promise<void> {
  return copyText(noteUrl(id), 'Enlace copiado');
}

/** N-05, N-06: crea la nota al final y la abre en edición con el título seleccionado. */
export async function createAndOpen(parentId: string | null, type: NoteType): Promise<void> {
  try {
    if (parentId) useUi.getState().expand(parentId);
    const note = await useTree.getState().create(parentId, type);
    await useTabs.getState().open(note.id, { newTab: true, mode: 'edit', focusTitle: true, note });
  } catch (e) {
    fail(e, 'No se pudo crear la nota');
  }
}

/** H-75: nota HTTP hecha a partir de un comando cURL; la crea al final y la abre. */
export async function createFromCurl(parentId: string | null, title: string, content: string): Promise<void> {
  if (parentId) useUi.getState().expand(parentId);
  const note = await useTree.getState().create(parentId, 'http');
  const saved = await api.saveNote(note.id, title, content, note.version);
  useTree.getState().applyNote(saved);
  await useTabs.getState().open(saved.id, { newTab: true, note: saved });
}

/** N-04, N-05: tipos del menú «Nuevo», en la raíz o como hijas (ADR-0026). */
export function newNoteItems(parentId: string | null): MenuItem[] {
  const root = parentId === null;
  return [
    { label: 'Nota Markdown', shortcut: root ? 'Alt+N' : undefined, onSelect: () => void createAndOpen(parentId, 'md') },
    { label: 'Nota SQL', shortcut: root ? 'Alt+Mayús+N' : undefined, onSelect: () => void createAndOpen(parentId, 'sql') },
    { label: 'Nota HTTP', onSelect: () => void createAndOpen(parentId, 'http') },
    { label: 'Desde cURL…', onSelect: () => useUi.getState().setCurlImport({ parentId }) },
    { label: 'Nota MyBatis', onSelect: () => void createAndOpen(parentId, 'xml') },
    { label: 'Nota Pizarra', onSelect: () => void createAndOpen(parentId, 'board') },
    { label: 'Nota Workflow', onSelect: () => void createAndOpen(parentId, 'workflow') },
  ];
}

/** N-08, M-31: copia la nota, sin hijas, debajo de la original y la abre. */
export async function duplicateNote(id: string): Promise<void> {
  try {
    // Lo que se estuviera escribiendo se guarda antes, para que la copia lo incluya.
    await useTabs.getState().saveNote(id);
    const copy = await api.duplicateNote(id);
    await useTree.getState().load();
    await useTabs.getState().open(copy.id, { note: copy, preview: true });
    useUi.getState().notify(`Creada «${copy.title}»`);
  } catch (e) {
    fail(e, 'No se pudo duplicar la nota');
  }
}

/** N-13: renombrar desde el árbol (F2). */
export async function renameNote(id: string, title: string): Promise<void> {
  const clean = title.trim();
  if (clean === '') return;
  const tabs = useTabs.getState();
  try {
    const open = tabs.tabs.find((t) => t.noteId === id && t.note);
    if (open) {
      tabs.edit(open.id, { title: clean });
      await tabs.saveNow(open.id);
      return;
    }
    const note = await api.getNote(id);
    if (note.title === clean) return;
    const saved = await api.saveNote(id, clean, note.content, note.version);
    useTree.getState().applyNote(saved);
  } catch (e) {
    fail(e instanceof ApiError && e.status === 409 ? new Error('La nota cambió mientras se renombraba. Inténtalo de nuevo.') : e, 'No se pudo renombrar');
  }
}

/** N-60 a N-64: mueve la nota con toda su descendencia. */
export async function moveNote(id: string, dest: Destination): Promise<void> {
  try {
    await api.moveNote(id, dest.parentId, dest.position);
    if (dest.parentId) useUi.getState().expand(dest.parentId);
  } catch (e) {
    fail(e, 'No se pudo mover la nota');
  } finally {
    await useTree.getState().load();
  }
}

/** N-50, N-51, N-54: a la papelera tras confirmar; con hijas, solo subiéndolas un nivel. */
export async function deleteNote(id: string): Promise<void> {
  const { nodes } = useTree.getState();
  const node = nodes.find((n) => n.id === id);
  if (!node) return;
  const kids = nodes.filter((n) => n.parentId === id);
  const children = kids.length;
  // M-30: la nota XML va a la papelera con sus hijas generadas, sin preguntar por ellas.
  const isXml = node.type === 'xml';

  const choice =
    children === 0 || isXml
      ? await ask({
          title: 'Eliminar nota',
          body:
            isXml && children > 0
              ? `«${node.title}» irá a la papelera con ${children === 1 ? 'su sentencia generada' : `sus ${children} sentencias generadas`}.`
              : `«${node.title}» irá a la papelera.`,
          options: [
            { value: 'delete', label: 'Eliminar', primary: true },
            { value: 'cancel', label: 'Cancelar' },
          ],
          cancelValue: 'cancel',
        })
      : await ask({
          title: 'La nota tiene hijas',
          body: `«${node.title}» tiene ${children === 1 ? 'una hija' : `${children} hijas`}. No se eliminan en cascada: pueden subir un nivel y ocupar su lugar.`,
          options: [
            { value: 'promote', label: 'Subir las hijas un nivel y eliminar', primary: true },
            { value: 'cancel', label: 'Cancelar' },
          ],
          cancelValue: 'cancel',
        });
  if (choice === 'cancel') return;

  try {
    // Lo que se estuviera escribiendo se guarda antes, para que llegue a la papelera.
    await useTabs.getState().saveNote(id);
    await api.deleteNote(id, choice === 'promote');
    useTabs.getState().dropNote(id);
    if (isXml) kids.forEach((k) => useTabs.getState().dropNote(k.id));
    useUi.getState().notify(`«${node.title}» se ha movido a la papelera`);
  } catch (e) {
    fail(e, 'No se pudo eliminar la nota');
  } finally {
    await useTree.getState().load();
  }
}

/** N-81 */
export async function toggleFavorite(id: string): Promise<void> {
  const node = useTree.getState().nodes.find((n) => n.id === id);
  if (!node) return;
  try {
    const note = await api.setFavorite(id, !node.favorite);
    useTabs.getState().applyMeta(note);
    await useTree.getState().load();
  } catch (e) {
    fail(e, 'No se pudo cambiar la favorita');
  }
}

/** N-82, N-86: marca o desmarca la nota como obsoleta; replacedBy es la nota que la sustituye, opcional. */
export async function setObsolete(id: string, obsolete: boolean, replacedBy: string | null = null): Promise<void> {
  try {
    const note = await api.setObsolete(id, obsolete, obsolete ? replacedBy : null);
    useTabs.getState().applyMeta(note);
    await useTree.getState().load();
  } catch (e) {
    fail(e, 'No se pudo cambiar la marca de obsoleta');
  }
}

/** N-89: marca la nota como importante hasta ese día (AAAA-MM-DD); con null quita la marca. */
export async function setImportant(id: string, until: string | null): Promise<void> {
  try {
    const note = await api.setImportant(id, until);
    useTabs.getState().applyMeta(note);
    await useTree.getState().load();
  } catch (e) {
    fail(e, 'No se pudo cambiar la marca de importante');
  }
}

/** N-80 */
export async function saveTags(id: string, tags: string[]): Promise<void> {
  try {
    const note = await api.setTags(id, tags);
    useTabs.getState().applyMeta(note);
    await useTree.getState().load();
  } catch (e) {
    fail(e, 'No se pudieron guardar las etiquetas');
  }
}

/** N-80: «Etiquetas…» abre la nota y lleva el foco a sus etiquetas. */
export async function editTags(id: string): Promise<void> {
  await openNote(id);
  useUi.getState().setFocusTags(id);
}

/** N-53 */
export async function restoreNote(id: string): Promise<boolean> {
  try {
    const note = await api.restore(id);
    useUi.getState().notify(`«${note.title}» se ha restaurado`);
    await useTree.getState().load();
    return true;
  } catch (e) {
    fail(e, 'No se pudo restaurar la nota');
    return false;
  }
}

/** N-52, N-55: eliminación definitiva tras confirmar. */
export async function purgeNote(id: string, title: string): Promise<boolean> {
  const choice = await ask({
    title: 'Eliminar definitivamente',
    body: `«${title}» se borrará para siempre, con su historial. No se puede deshacer.`,
    options: [
      { value: 'purge', label: 'Eliminar definitivamente', primary: true },
      { value: 'cancel', label: 'Cancelar' },
    ],
    cancelValue: 'cancel',
  });
  if (choice !== 'purge') return false;
  try {
    await api.purge(id);
    return true;
  } catch (e) {
    fail(e, 'No se pudo eliminar la nota');
    return false;
  }
}

/** N-52 */
export async function emptyTrash(count: number): Promise<boolean> {
  const choice = await ask({
    title: 'Vaciar la papelera',
    body: `Se borrarán para siempre ${count === 1 ? 'una nota' : `${count} notas`}. No se puede deshacer.`,
    options: [
      { value: 'empty', label: 'Vaciar la papelera', primary: true },
      { value: 'cancel', label: 'Cancelar' },
    ],
    cancelValue: 'cancel',
  });
  if (choice !== 'empty') return false;
  try {
    await api.emptyTrash();
    return true;
  } catch (e) {
    fail(e, 'No se pudo vaciar la papelera');
    return false;
  }
}

/** F-01: abre el selector de carpetas del sistema y, si se elige una, la añade como fuente. */
export async function addSource(): Promise<void> {
  try {
    const source = await api.pickSource();
    if (!source) return;
    await useSources.getState().load();
    useUi.getState().notify(`Fuente «${source.name}» añadida`);
  } catch (e) {
    fail(e, 'No se pudo añadir la fuente');
  }
}

/** F-14: vuelve a leer del disco el árbol de las fuentes. */
export async function refreshSources(): Promise<void> {
  try {
    await useSources.getState().load();
  } catch (e) {
    fail(e, 'No se pudieron leer las fuentes');
  }
}

/** F-02: quita la fuente sin tocar la carpeta y cierra las pestañas de sus ficheros. */
export async function removeSource(sourceId: string): Promise<void> {
  const root = useSources.getState().nodes.find((n) => n.kind === 'source' && n.sourceId === sourceId);
  const choice = await ask({
    title: 'Quitar fuente',
    body: `¿Quitar la fuente «${root?.title ?? ''}»? La carpeta y sus ficheros no se tocan; solo dejan de verse en LiteDD.`,
    options: [
      { value: 'remove', label: 'Quitar fuente', primary: true },
      { value: 'cancel', label: 'Cancelar' },
    ],
    cancelValue: 'cancel',
  });
  if (choice !== 'remove') return;
  try {
    await api.removeSource(sourceId);
    const prefix = sourceNodeId(sourceId, '');
    const tabs = useTabs.getState();
    for (const noteId of new Set(tabs.tabs.map((t) => t.noteId).filter((id) => id.startsWith(prefix)))) tabs.dropNote(noteId);
    await useSources.getState().load();
  } catch (e) {
    fail(e, 'No se pudo quitar la fuente');
  }
}

/** F-31: muestra el fichero o la carpeta en el gestor de ficheros del sistema. */
export async function revealInFolder(id: string): Promise<void> {
  const parsed = parseSourceId(id);
  if (!parsed) return;
  try {
    await api.revealSource(parsed.sourceId, parsed.path);
  } catch (e) {
    fail(e, 'No se pudo abrir el gestor de ficheros');
  }
}

/** F-30: crea una nota Markdown con el contenido del fichero, al final de la madre elegida, y la abre. */
export async function copySourceFile(id: string, parentId: string | null): Promise<void> {
  const parsed = parseSourceId(id);
  if (!parsed) return;
  try {
    const note = await api.copySource(parsed.sourceId, parsed.path, parentId);
    useTree.getState().add(note);
    if (parentId) useUi.getState().expand(parentId);
    await useTabs.getState().open(note.id, { newTab: true, note });
    useUi.getState().notify(`Copia creada: «${note.title}»`);
  } catch (e) {
    fail(e, 'No se pudo crear la copia');
  }
}
