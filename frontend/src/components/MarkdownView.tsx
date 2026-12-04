import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { renderMarkdown, type BoardState, type MarkerView, type RelativeTarget } from '../markdown/render';
import { useSources } from '../stores/sourcesStore';
import { useSourceImages } from '../markdown/sourceImages';
import { parseSourceId, resolveRelative, sourceNodeId, type SourceNode } from '../sources';
import { clearMarks, locate, markerIds, markRange, MARK_BLOCK_CLASS, MARK_CLASS } from '../markdown/markers';
import { useMarkers } from '../stores/markersStore';
import { copyMarker, createMarker, goToMarker, markerLabel, originLabel, removeMarker, renameMarker } from '../markerActions';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { attachmentIds, noteIds } from '../markdown/links';
import { useAttachments } from '../markdown/attachments';
import { useBoards } from '../markdown/boards';
import { renderMermaidBlocks } from '../markdown/mermaid';
import { useTree } from '../stores/treeStore';
import { useUi } from '../stores/uiStore';
import { api } from '../api';
import { copyText } from '../clipboard';
import { ImageViewer } from './ImageViewer';

/**
 * N-32: los enlaces externos se abren en una pestaña del Chrome habitual, fuera de la ventana (ADR-0036).
 * N-101: los de Cajón de sastre, con su aplicación; la dirección va en data-app-link (ADR-0054).
 */
function openExternal(a: HTMLAnchorElement) {
  const href = a.dataset.appLink ?? a.getAttribute('href');
  if (!href || !/^(https?:|mailto:|cajonsastre:\/\/)/i.test(href)) return;
  api.openLink(href).catch((e: unknown) => {
    useUi.getState().notify(e instanceof Error ? e.message : 'No se pudo abrir el enlace', 'error');
  });
}

/** F-22, F-23: extensiones de las imágenes de una fuente. */
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;

/** N-34: copia el código de un bloque, sin los números de línea. */
function copyCode(button: Element) {
  const code = button.closest('.code-block')?.querySelector('pre.hljs code')?.textContent ?? '';
  return copyText(code.replace(/\n$/, ''), 'Código copiado');
}

interface Props {
  content: string;
  /** newTab: clic central (P-03). */
  onOpenNote: (id: string, newTab: boolean) => void;
  /** N-31: se pulsó la casilla de tareas de esa línea del Markdown (desde 0). Sin ella, las casillas no cambian. */
  onToggleTask?: (line: number) => void;
  /** F-22: fichero de una fuente que se muestra; resuelve sus enlaces e imágenes relativos. */
  source?: { sourceId: string; path: string };
  /** K-01, K-10: id de la nota o del fichero que se muestra, para marcar y resaltar sus marcadores. */
  markerOrigin?: string;
}

/** F-22: las direcciones relativas de un fichero de una fuente, contra su carpeta; apunta las que hay que descargar. */
function relativeResolver(
  location: { sourceId: string; path: string },
  sourceNodes: SourceNode[],
  sourceUrls: Record<string, string | undefined>,
  images: string[],
) {
  const files = new Set(sourceNodes.filter((n) => n.sourceId === location.sourceId).map((n) => n.id));
  return (href: string): RelativeTarget | null => {
    const path = resolveRelative(location.path, href);
    if (path === null) return null;
    const id = sourceNodeId(location.sourceId, path);
    const exists = files.has(id);
    if (exists) images.push(id);
    return { id, exists, url: sourceUrls[id] };
  };
}

/** K-31: lo que dura el parpadeo de la zona marcada. */
const FLASH_MS = 1600;

/** N-11, N-30 a N-35, N-91 a N-93, B-41 a B-43, K-01 a K-35: vista renderizada de una nota Markdown. */
export function MarkdownView({ content, onOpenNote, onToggleTask, source, markerOrigin }: Props) {
  const sourceNodes = useSources((s) => s.nodes);
  const sourceUrls = useSourceImages((s) => s.urls);
  const nodes = useTree((s) => s.nodes);
  const urls = useAttachments((s) => s.urls);
  const boards = useBoards((s) => s.boards);
  const markerList = useMarkers((s) => s.list);
  const markerDetails = useMarkers((s) => s.details);
  const reveal = useMarkers((s) => s.reveal);
  const container = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => attachmentIds(content), [content]);
  const [image, setImage] = useState<{ src: string; alt: string } | null>(null);
  /** K-01: botón «Marcar» junto a la selección. */
  const [floating, setFloating] = useState<{ x: number; y: number } | null>(null);
  const revealTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

  // K-34: cada vez que se muestra la nota se pide el estado de sus marcadores.
  const includedKey = useMemo(() => markerIds(content).join(','), [content]);
  useEffect(() => {
    if (includedKey) void useMarkers.getState().load(includedKey.split(','));
  }, [includedKey]);
  /** N-31: línea de la casilla que tenía el foco al marcarla. */
  const refocusTask = useRef<number | null>(null);

  useEffect(() => {
    if (ids.length > 0) useAttachments.getState().load(ids);
  }, [ids]);

  // B-41: cada vez que se muestra la nota se pide la última versión de sus pizarras.
  const boardIds = useMemo(() => {
    const types = new Map(nodes.map((n) => [n.id, n.type]));
    return noteIds(content).filter((id) => types.get(id) === 'board');
  }, [content, nodes]);
  const boardKey = boardIds.join(',');
  useEffect(() => {
    if (boardKey) useBoards.getState().load(boardKey.split(','));
  }, [boardKey]);

  const { html, sourceImages } = useMemo(() => {
    const types = new Map(nodes.map((n) => [n.id, n.type]));
    // B-43: una nota que no está en el árbol no existe o está en la papelera.
    const board = (id: string): BoardState => {
      const type = types.get(id);
      if (type === undefined) return { state: 'missing' };
      if (type !== 'board') return { state: 'notBoard' };
      const url = boards[id];
      if (url === undefined) return { state: 'loading' };
      if (url === null) return { state: 'missing' };
      return url === '' ? { state: 'empty' } : { state: 'ready', url };
    };
    // F-22: las direcciones relativas apuntan a ficheros de la misma fuente.
    const images: string[] = [];
    const relative = source ? relativeResolver(source, sourceNodes, sourceUrls, images) : undefined;
    // K-30 a K-33: el estado de cada caja; el fragmento de un fichero resuelve sus direcciones contra ese fichero.
    const marker = (id: string): MarkerView => {
      const m = markerDetails[id];
      if (m === undefined) return { state: 'loading' };
      if (m === null) return { state: 'missing' };
      const location = parseSourceId(m.originId);
      return {
        state: 'ready',
        name: m.name,
        origin: originLabel(m.originId),
        status: m.status,
        fragment: m.fragment,
        relative: location ? relativeResolver(location, sourceNodes, sourceUrls, images) : undefined,
      };
    };
    const rendered = renderMarkdown(content, { noteExists: (id) => types.has(id), attachmentUrl: (id) => urls[id], board, relative, marker });
    return { html: rendered, sourceImages: images };
  }, [content, nodes, urls, boards, source, sourceNodes, sourceUrls, markerDetails]);

  // K-10: marcadores de lo que se muestra, en el orden en que se crearon.
  const ownMarkers = useMemo(
    () => (markerOrigin ? markerList.filter((m) => m.originId === markerOrigin).reverse() : []),
    [markerList, markerOrigin],
  );

  // F-22: se piden las imágenes relativas que aún no están. La lista incluye los enlaces; solo se piden imágenes.
  const imagesKey = sourceImages.filter((id) => IMAGE.test(id)).join('\n');
  useEffect(() => {
    if (imagesKey) useSourceImages.getState().load(imagesKey.split('\n'));
  }, [imagesKey]);

  // N-30: los diagramas se dibujan después, con Mermaid cargado solo si hace falta.
  useEffect(() => {
    if (container.current) void renderMermaidBlocks(container.current);
    // N-31: al redibujar tras marcar una tarea con el teclado, el foco vuelve a su casilla.
    const line = refocusTask.current;
    refocusTask.current = null;
    if (line !== null) container.current?.querySelector<HTMLInputElement>(`input[data-task-line="${line}"]`)?.focus();
  }, [html]);

  // K-10: resalta las zonas marcadas cada vez que cambia la vista o los marcadores.
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    clearMarks(root);
    for (const m of ownMarkers) {
      const at = locate(content, m);
      if (at) markRange(content, root, at.start, at.end, m.id, m.name ? `Marcador: ${m.name}` : 'Marcador');
    }
  }, [html, ownMarkers, content]);

  // K-31: «Ir al origen» desplaza la vista hasta la zona marcada y la hace parpadear.
  useEffect(() => {
    const root = container.current;
    if (!root || !reveal || !markerOrigin || reveal.originId !== markerOrigin) return;
    useMarkers.getState().clearReveal();
    const marks = [...root.querySelectorAll<HTMLElement>(`.${MARK_CLASS}, .${MARK_BLOCK_CLASS}`)].filter(
      (el) => el.dataset.markerId === reveal.markerId,
    );
    if (marks.length === 0) {
      useUi.getState().notify('El texto marcado ya no está en el origen', 'error');
      return;
    }
    // Después de que la pestaña recupere su desplazamiento. Al quitar la petición la vista se vuelve a dibujar, así
    // que el temporizador solo se cancela al desmontarla.
    clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => {
      marks[0].scrollIntoView({ block: 'center' });
      marks.forEach((el) => el.classList.add('marker-flash'));
      revealTimer.current = setTimeout(() => marks.forEach((el) => el.classList.remove('marker-flash')), FLASH_MS);
    }, 50);
  }, [reveal, markerOrigin, html, ownMarkers]);
  useEffect(() => () => clearTimeout(revealTimer.current), []);

  // K-01: el botón «Marcar» desaparece cuando la selección se vacía o sale de la vista.
  useEffect(() => {
    if (!floating) return;
    const onChange = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !container.current?.contains(selection.anchorNode)) setFloating(null);
    };
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, [floating]);

  /** La selección dentro de la vista, o null. */
  const selectedRange = (): Range | null => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    const root = container.current;
    return root && root.contains(range.startContainer) && root.contains(range.endContainer) ? range : null;
  };

  const mark = (range: Range) => {
    setFloating(null);
    if (markerOrigin && container.current) void createMarker(markerOrigin, content, container.current, range);
  };

  const onMouseUp = () => {
    if (!markerOrigin) return;
    const range = selectedRange();
    if (!range || range.toString().trim() === '') return;
    // jsdom no tiene getBoundingClientRect en Range.
    const rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : container.current!.getBoundingClientRect();
    setFloating({ x: Math.min(rect.right, window.innerWidth - 90), y: Math.min(rect.bottom + 6, window.innerHeight - 36) });
  };

  // K-01, K-11: menú contextual sobre una selección o sobre una zona marcada.
  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    const range = markerOrigin ? selectedRange() : null;
    if (range && range.toString().trim() !== '') {
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, items: [{ label: 'Marcar', onSelect: () => mark(range) }] });
      return;
    }
    const marked = (e.target as HTMLElement).closest<HTMLElement>(`.${MARK_CLASS}, .${MARK_BLOCK_CLASS}`);
    const id = marked?.dataset.markerId;
    if (!id) return;
    e.preventDefault();
    const m = ownMarkers.find((x) => x.id === id);
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: `Copiar marcador${m ? ` «${markerLabel(m)}»` : ''}`, onSelect: () => void copyMarker(id) },
        { label: 'Renombrar…', onSelect: () => void renameMarker(id) },
        { label: 'Quitar marcador', onSelect: () => void removeMarker(id) },
      ],
    });
  };

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // N-31: la casilla no cambia por su cuenta; cambia el Markdown y la vista se dibuja desde él (ADR-0044).
    if (target instanceof HTMLInputElement && target.type === 'checkbox') {
      e.preventDefault();
      const line = Number(target.dataset.taskLine);
      if (onToggleTask && target.dataset.taskLine && Number.isInteger(line)) {
        if (document.activeElement === target) refocusTask.current = line;
        onToggleTask(line);
      }
      return;
    }
    const copy = target.closest('.code-copy');
    if (copy) {
      void copyCode(copy);
      return;
    }
    // K-31
    const go = target.closest<HTMLElement>('[data-marker-go]');
    if (go?.dataset.markerGo) {
      void goToMarker(go.dataset.markerGo, false);
      return;
    }
    const a = target.closest('a');
    // N-35: una imagen que no es enlace se abre en el visor.
    if (!a && target instanceof HTMLImageElement && target.getAttribute('src')) {
      setImage({ src: target.src, alt: target.alt });
      return;
    }
    if (!a) return;
    e.preventDefault();
    const noteId = a.dataset.noteId;
    if (noteId) {
      onOpenNote(noteId, false);
      return;
    }
    openExternal(a);
  };

  // N-32, P-03: clic central sobre un enlace a nota abre una pestaña nueva. B-42: también sobre una pizarra.
  const onAuxClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 1) return;
    const target = e.target as HTMLElement;
    // K-31: clic central en «Ir al origen», en una pestaña nueva.
    const go = target.closest<HTMLElement>('[data-marker-go]');
    if (go?.dataset.markerGo) {
      e.preventDefault();
      void goToMarker(go.dataset.markerGo, true);
      return;
    }
    const a = target.closest('a');
    if (a) {
      e.preventDefault();
      if (a.dataset.noteId) onOpenNote(a.dataset.noteId, true);
      else openExternal(a);
      return;
    }
    const board = target.closest<HTMLElement>('[data-board-id]');
    if (board?.dataset.boardId) {
      e.preventDefault();
      onOpenNote(board.dataset.boardId, true);
    }
  };

  if (content.trim() === '') {
    return <p className="muted view-empty">{source ? 'Fichero vacío.' : 'Nota vacía. Pulsa «Editar» o Ctrl+E para escribir.'}</p>;
  }
  return (
    <>
      <div
        className="markdown"
        ref={container}
        onClick={onClick}
        onAuxClick={onAuxClick}
        onMouseUp={onMouseUp}
        onContextMenu={onContextMenu}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {floating && (
        <button
          type="button"
          className="marker-floating"
          style={{ left: floating.x, top: floating.y }}
          title="Crear un marcador de la selección"
          // Evita perder la selección al pulsar.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const range = selectedRange();
            if (range) mark(range);
          }}
        >
          Marcar
        </button>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
      {image && <ImageViewer src={image.src} alt={image.alt} onClose={() => setImage(null)} />}
    </>
  );
}
