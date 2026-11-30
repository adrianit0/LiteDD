import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { renderMarkdown, type BoardState, type RelativeTarget } from '../markdown/render';
import { useSources } from '../stores/sourcesStore';
import { useSourceImages } from '../markdown/sourceImages';
import { resolveRelative, sourceNodeId } from '../sources';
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
}

/** N-11, N-30 a N-35, N-91 a N-93, B-41 a B-43: vista renderizada de una nota Markdown. */
export function MarkdownView({ content, onOpenNote, onToggleTask, source }: Props) {
  const sourceNodes = useSources((s) => s.nodes);
  const sourceUrls = useSourceImages((s) => s.urls);
  const nodes = useTree((s) => s.nodes);
  const urls = useAttachments((s) => s.urls);
  const boards = useBoards((s) => s.boards);
  const container = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => attachmentIds(content), [content]);
  const [image, setImage] = useState<{ src: string; alt: string } | null>(null);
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
    const files = source ? new Set(sourceNodes.filter((n) => n.sourceId === source.sourceId).map((n) => n.id)) : null;
    const relative = source
      ? (href: string): RelativeTarget | null => {
          const path = resolveRelative(source.path, href);
          if (path === null) return null;
          const id = sourceNodeId(source.sourceId, path);
          const exists = files!.has(id);
          if (exists) images.push(id);
          return { id, exists, url: sourceUrls[id] };
        }
      : undefined;
    const rendered = renderMarkdown(content, { noteExists: (id) => types.has(id), attachmentUrl: (id) => urls[id], board, relative });
    return { html: rendered, sourceImages: images };
  }, [content, nodes, urls, boards, source, sourceNodes, sourceUrls]);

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
      <div className="markdown" ref={container} onClick={onClick} onAuxClick={onAuxClick} dangerouslySetInnerHTML={{ __html: html }} />
      {image && <ImageViewer src={image.src} alt={image.alt} onClose={() => setImage(null)} />}
    </>
  );
}
