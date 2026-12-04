import { autocompletion, startCompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { boardImage, linkCandidates, noteLink } from '../markdown/links';
import type { TreeNode } from '../types';
import { blockInsert } from '../markdown/markers';

/** K-22: un marcador tal como lo ofrece el autocompletado. */
export interface MarkerCandidate {
  id: string;
  label: string;
  /** Origen, para la columna de detalle. */
  detail: string;
  /** Texto en el que se busca: nombre, origen y fragmento. */
  search: string;
}

/**
 * N-90: al escribir «[[» aparece un autocompletado de notas que inserta [Título](litedd://note/<id>). B-40: con
 * «![[», solo pizarras, que se insertan como imagen ![Título](litedd://note/<id>).
 */
export function noteLinkSource(nodes: () => TreeNode[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/!?\[\[[^\]\n]*/);
    if (!match) return null;
    const embed = match.text.startsWith('!');
    const opening = embed ? 3 : 2;
    const typed = match.text.slice(opening);
    const candidates = embed ? nodes().filter((n) => n.type === 'board') : nodes();
    return {
      from: match.from + opening,
      filter: false,
      options: linkCandidates(candidates, typed).map((n) => ({
        label: n.title,
        type: n.type === 'sql' ? 'class' : 'text',
        detail: n.type === 'board' ? 'Pizarra' : n.type === 'sql' ? 'SQL' : 'MD',
        apply: (view: EditorView, _completion: unknown, _from: number, to: number) => {
          const insert = embed ? boardImage(n) : noteLink(n);
          view.dispatch({ changes: { from: match.from, to, insert }, selection: { anchor: match.from + insert.length } });
        },
      })),
    };
  };
}

/**
 * K-22: al escribir «{{» aparece un autocompletado de marcadores, filtrado por lo escrito después, que sustituye el
 * «{{» y lo escrito por el bloque del marcador, en líneas propias.
 */
export function markerSource(markers: () => MarkerCandidate[], matches: (text: string, query: string) => boolean) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\{\{[^}\n]*/);
    if (!match) return null;
    const typed = match.text.slice(2);
    return {
      from: match.from + 2,
      filter: false,
      options: markers()
        .filter((m) => typed.trim() === '' || matches(m.search, typed))
        .slice(0, 100)
        .map((m) => ({
          label: m.label,
          detail: m.detail,
          type: 'text',
          apply: (view: EditorView, _completion: unknown, _from: number, to: number) => {
            const insert = blockInsert(view.state.doc.toString(), match.from, to, m.id);
            view.dispatch({ changes: { from: match.from, to, insert }, selection: { anchor: match.from + insert.length } });
          },
        })),
    };
  };
}

export function noteLinkCompletion(
  nodes: () => TreeNode[],
  markers?: { list: () => MarkerCandidate[]; matches: (text: string, query: string) => boolean },
): Extension {
  const sources = [noteLinkSource(nodes)];
  if (markers) sources.push(markerSource(markers.list, markers.matches));
  return autocompletion({ override: sources, icons: false });
}

/** K-21: inserta el bloque del marcador en la selección, en líneas propias. */
export function insertMarker(view: EditorView, id: string): void {
  const { from, to } = view.state.selection.main;
  const insert = blockInsert(view.state.doc.toString(), from, to, id);
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
  view.focus();
}

/** Botones «Enlace a nota» y «Pizarra» (B-40) de la barra: escriben «[[» o «![[» y abren el autocompletado. */
export function startNoteLink(view: EditorView, opening: '[[' | '![[' = '[['): void {
  const { from, to } = view.state.selection.main;
  view.dispatch({ changes: { from, to, insert: opening }, selection: { anchor: from + opening.length } });
  view.focus();
  startCompletion(view);
}

/**
 * N-92: pegar o arrastrar imágenes. upload devuelve el identificador del adjunto, o null si no se pudo.
 */
export function imageDrop(upload: (file: File) => Promise<string | null>): Extension {
  const insertImages = async (view: EditorView, files: File[], at: number) => {
    let pos = at;
    for (const file of files) {
      const id = await upload(file);
      if (!id) continue;
      const text = `![](litedd://attachment/${id})`;
      view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length } });
      pos += text.length;
    }
  };
  const images = (list: FileList | undefined | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));

  return EditorView.domEventHandlers({
    paste(event, view) {
      const files = images(event.clipboardData?.files);
      if (files.length === 0) return false;
      event.preventDefault();
      void insertImages(view, files, view.state.selection.main.head);
      return true;
    },
    drop(event, view) {
      const files = images(event.dataTransfer?.files);
      if (files.length === 0) return false;
      event.preventDefault();
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
      void insertImages(view, files, pos);
      return true;
    },
  });
}
