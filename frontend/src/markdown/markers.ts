/**
 * Marcadores (K-01 a K-41, ADR-0058): de la selección en la vista al fragmento del Markdown original, y del
 * fragmento a la zona de la vista que se resalta.
 *
 * Cada bloque dibujado lleva data-md-lines="desde-hasta" (líneas del Markdown, hasta sin incluir). Del texto
 * visible de un bloque y de sus líneas se toma la misma «huella»: los caracteres que no son espacios ni signos de
 * formato. Contar caracteres de la huella da la posición en el Markdown.
 */

export const MARKER_PREFIX = 'litedd://marker/';
/** K-20: lenguaje del bloque de código que incluye un marcador. */
export const MARKER_LANG = 'marcador';

/** K-20 */
export function markerBlock(id: string): string {
  return '```' + MARKER_LANG + '\n' + MARKER_PREFIX + id + '\n```';
}

/** K-20: el id del contenido de un bloque `marcador`, o null si no es una dirección de marcador. */
export function markerIdOf(fenceContent: string): string | null {
  return /^\s*litedd:\/\/marker\/([0-9A-Za-z-]+)\s*$/.exec(fenceContent)?.[1] ?? null;
}

/** K-34: los marcadores que incluye una nota. */
export function markerIds(content: string): string[] {
  const ids = new Set<string>();
  for (const m of content.matchAll(/litedd:\/\/marker\/([0-9A-Za-z-]+)/g)) ids.add(m[1]);
  return [...ids];
}

/**
 * K-21, K-22: el bloque listo para insertar en `from`-`to` del texto `doc`, en líneas propias: añade un salto antes si
 * la línea tiene algo delante y uno después si tiene algo detrás.
 */
export function blockInsert(doc: string, from: number, to: number, id: string): string {
  const lineStart = doc.lastIndexOf('\n', from - 1) + 1;
  const lineEnd = doc.indexOf('\n', to) < 0 ? doc.length : doc.indexOf('\n', to);
  const before = doc.slice(lineStart, from).trim() === '' ? '' : '\n';
  const after = doc.slice(to, lineEnd).trim() === '' ? '' : '\n';
  return before + markerBlock(id) + after;
}

// --- Huella ---

/** Signos que no cuentan: el formato de Markdown y los que el HTML escribe de otra manera. */
const IGNORED = new Set([...'*_~`#>|\\[]<>&"\'-=+']);

function counts(ch: string): boolean {
  return !IGNORED.has(ch) && !/\s/.test(ch);
}

/** Huella de un texto visible. */
export function fingerprint(text: string): string {
  return [...text].filter(counts).join('');
}

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
/** Prefijo de bloque: citas, marca de lista y casilla de tarea. Sus cifras y la x no se ven como texto. */
const LINE_PREFIX = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/;
/** Línea de separación de una tabla, o una línea horizontal. */
const SEPARATOR = /^[\s|:\-]*-[\s|:\-]*$/;
const SKIP_PATTERNS = [
  /^!\[[^\]]*\]\([^)]*\)/, // imagen
  /^\]\([^)]*\)/, // dirección de un enlace
  /^\]\[[^\]]*\]/, // enlace por referencia
  /^<!--.*?-->/, // comentario HTML
  /^<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/, // etiqueta HTML
  /^&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/, // entidad
];
/** Bloques de código cuyo contenido no se ve como texto: los diagramas y las cajas de marcador. */
const HIDDEN_FENCES = new Set(['mermaid', MARKER_LANG]);

/** Posición en el texto de cada línea. */
function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1);
  return starts;
}

/** Líneas como intervalos [desde, hasta). */
export type LineRange = [number, number];

/**
 * La huella de las líneas indicadas del Markdown: la posición en `source` de cada carácter que cuenta, en orden.
 * Se recorren desde el principio del primer intervalo para saber si una línea está dentro de un bloque de código.
 */
export function projectLines(source: string, ranges: LineRange[]): number[] {
  const starts = lineStarts(source);
  const wanted = (line: number) => ranges.some(([a, b]) => line >= a && line < b);
  const first = Math.min(...ranges.map(([a]) => a));
  const last = Math.max(...ranges.map(([, b]) => b));
  const out: number[] = [];
  let fence: { char: string; length: number; hidden: boolean } | null = null;
  for (let line = first; line < Math.min(last, starts.length); line++) {
    const start = starts[line];
    const end = line + 1 < starts.length ? starts[line + 1] - 1 : source.length;
    const text = source.slice(start, end);
    const keep = wanted(line);
    const open = FENCE.exec(text);
    if (fence) {
      const closing = open && open[1][0] === fence.char && open[1].length >= fence.length && open[2] === '';
      if (closing) {
        fence = null;
      } else if (keep && !fence.hidden) {
        for (let i = 0; i < text.length; i++) if (counts(text[i])) out.push(start + i);
      }
      continue;
    }
    if (open) {
      fence = { char: open[1][0], length: open[1].length, hidden: HIDDEN_FENCES.has(open[2].toLowerCase()) };
      continue;
    }
    if (!keep || SEPARATOR.test(text)) continue;
    projectInline(text, start, (LINE_PREFIX.exec(text)?.[0] ?? '').length, out);
  }
  return out;
}

function projectInline(text: string, offset: number, from: number, out: number[]) {
  let code: number | null = null; // longitud de la racha de comillas que abrió el código en línea
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (ch === '`') {
      let run = 1;
      while (text[i + run] === '`') run++;
      if (code === null) {
        // Solo abre si hay un cierre igual más adelante en la línea.
        if (text.indexOf('`'.repeat(run), i + run) >= 0) code = run;
      } else if (code === run) {
        code = null;
      }
      i += run - 1;
      continue;
    }
    if (code !== null) {
      if (counts(ch)) out.push(offset + i);
      continue;
    }
    if (ch === '\\' && i + 1 < text.length) {
      if (counts(text[i + 1])) out.push(offset + i + 1);
      i++;
      continue;
    }
    if (ch === '!' || ch === ']' || ch === '<' || ch === '&') {
      const rest = text.slice(i);
      const skip = SKIP_PATTERNS.map((p) => p.exec(rest)?.[0].length ?? 0).find((n) => n > 0);
      if (skip) {
        i += skip - 1;
        continue;
      }
    }
    if (counts(ch)) out.push(offset + i);
  }
}

// --- Bloques de la vista ---

/** Lo que no es texto del Markdown: cabeceras y números de los bloques de código, diagramas, cajas y avisos. */
const NOT_TEXT = '.code-header, .code-gutter, .mermaid-block, .marker-embed, .board-empty, .board-broken';
const BLOCK = '[data-md-lines]';

function linesOf(el: Element): LineRange | null {
  const m = /^(\d+)-(\d+)$/.exec(el.getAttribute('data-md-lines') ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Bloque más interior del punto, dentro de la vista. Un diagrama o una caja cuentan enteros. */
function blockOf(node: Node, root: Element): Element | null {
  let el: Element | null = node instanceof Element ? node : node.parentElement;
  let block: Element | null = null;
  while (el && el !== root) {
    if (el.hasAttribute('data-md-atomic')) block = el;
    else if (!block && el.hasAttribute('data-md-lines')) block = el;
    el = el.parentElement;
  }
  // Un bloque atómico manda aunque haya otro más interior.
  return block;
}

interface BlockInfo {
  lines: LineRange;
  /** Líneas propias: las del bloque menos las de los bloques que contiene. */
  own: LineRange[];
  /** Nodos de texto propios, en orden. */
  texts: Text[];
  atomic: boolean;
}

function blockInfo(el: Element, root: Element): BlockInfo | null {
  const lines = linesOf(el);
  if (!lines) return null;
  const atomic = el.hasAttribute('data-md-atomic');
  const children = [...el.querySelectorAll(BLOCK)].filter((c) => closestBlock(c.parentElement, root) === el);
  let own: LineRange[] = [lines];
  for (const c of children) {
    const cl = linesOf(c);
    if (!cl) continue;
    own = own.flatMap(([a, b]): LineRange[] => {
      const parts: LineRange[] = [];
      if (cl[0] > a) parts.push([a, Math.min(b, cl[0])]);
      if (cl[1] < b) parts.push([Math.max(a, cl[1]), b]);
      return parts.filter(([x, y]) => y > x);
    });
  }
  const texts: Text[] = [];
  if (!atomic) {
    const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!parent) continue;
      const excluded = parent.closest(NOT_TEXT);
      if ((excluded && el.contains(excluded)) || closestBlock(parent, root) !== el) continue;
      texts.push(n as Text);
    }
  }
  return { lines, own, texts, atomic };
}

function closestBlock(el: Element | null, root: Element): Element | null {
  return el ? blockOf(el, root) : null;
}

/** Caracteres de la huella antes del punto, entre los textos propios del bloque. */
function countBefore(texts: Text[], node: Node, offset: number): number | null {
  let count = 0;
  for (const t of texts) {
    if (t === node) {
      return count + fingerprint(t.data.slice(0, offset)).length;
    }
    const position = t.compareDocumentPosition(node);
    // El punto está antes de este texto: termina aquí.
    if (position & Node.DOCUMENT_POSITION_PRECEDING) return count;
    count += fingerprint(t.data).length;
  }
  return count;
}

function totalCount(texts: Text[]): number {
  return texts.reduce((n, t) => n + fingerprint(t.data).length, 0);
}

/** Inicio y fin en el Markdown de una línea, sin el salto. */
function lineBounds(source: string, line: number): [number, number] {
  const starts = lineStarts(source);
  const start = starts[Math.min(line, starts.length - 1)];
  const next = line + 1 < starts.length ? starts[line + 1] - 1 : source.length;
  return [start, next];
}

/** Fin de la última línea de un intervalo. */
function rangeEnd(source: string, lines: LineRange): number {
  return lineBounds(source, Math.max(lines[0], lines[1] - 1))[1];
}

interface Point {
  offset: number;
  /** El punto está al principio (inicio) o al final (fin) de su bloque. */
  edge: boolean;
  block: Element;
  blockStart: number;
  blockEnd: number;
}

/** Posición en el Markdown de un punto de la vista. */
function sourcePoint(source: string, root: Element, node: Node, offset: number, isEnd: boolean): Point | null {
  const el = blockOf(node, root);
  const info = el ? blockInfo(el, root) : null;
  if (!el || !info) return null;
  const blockStart = lineBounds(source, info.lines[0])[0];
  const blockEnd = rangeEnd(source, info.lines);
  if (info.atomic) return { offset: isEnd ? blockEnd : blockStart, edge: true, block: el, blockStart, blockEnd };
  const projection = projectLines(source, info.own);
  const total = totalCount(info.texts);
  const k = countBefore(info.texts, node, offset);
  // Si la huella del bloque no coincide con la del Markdown, el bloque entero.
  if (k === null || projection.length !== total) return { offset: isEnd ? blockEnd : blockStart, edge: true, block: el, blockStart, blockEnd };
  if (!isEnd) {
    if (k >= projection.length) return { offset: blockEnd, edge: false, block: el, blockStart, blockEnd };
    return { offset: projection[k], edge: k === 0, block: el, blockStart, blockEnd };
  }
  if (k <= 0) return { offset: blockStart, edge: false, block: el, blockStart, blockEnd };
  return { offset: projection[k - 1] + 1, edge: k >= projection.length, block: el, blockStart, blockEnd };
}

/** Fragmento del Markdown de una selección, con su posición. */
export interface Fragment {
  start: number;
  end: number;
  text: string;
}

/**
 * K-02: el fragmento del Markdown que produce la selección, ampliado a palabras completas y, en los extremos de bloque,
 * a la línea entera. Una fila de tabla va entera y con el principio de su tabla, para que se dibuje como tabla.
 * null si la selección no se puede traducir.
 */
export function selectionToFragment(source: string, root: Element, range: Range): Fragment | null {
  if (range.collapsed) return null;
  const a = normalizePoint(range.startContainer, range.startOffset, false);
  const b = normalizePoint(range.endContainer, range.endOffset, true);
  if (!a || !b) return null;
  const startPoint = sourcePoint(source, root, a.node, a.offset, false);
  const endPoint = sourcePoint(source, root, b.node, b.offset, true);
  if (!startPoint || !endPoint) return null;
  let start = startPoint.offset;
  let end = endPoint.offset;

  const startLine = lineIndex(source, start);
  const endLine = lineIndex(source, Math.max(start, end - 1));
  const [startLineStart] = lineBounds(source, startLine);
  const [, endLineEnd] = lineBounds(source, endLine);
  // Palabras completas.
  while (start > startLineStart && !/\s/.test(source[start - 1])) start--;
  while (end < endLineEnd && !/\s/.test(source[end])) end++;
  // Enlaces y formato sin cerrar.
  [start, end] = balance(source, start, end, startLineStart, endLineEnd);
  // Extremos de bloque: la línea entera, con su marca.
  if (startPoint.edge) start = Math.min(start, startPoint.blockStart);
  if (endPoint.edge) end = Math.max(end, endPoint.blockEnd);
  // Filas de tabla.
  const startTable = startPoint.block.closest('table');
  if (startPoint.block.tagName === 'TR' && startTable) {
    const lines = linesOf(startTable);
    if (lines) start = lineBounds(source, lines[0])[0];
  }
  if (endPoint.block.tagName === 'TR') end = endLineEnd;

  if (end <= start) return null;
  const text = source.slice(start, end);
  if (text.trim() === '') return null;
  return { start, end, text };
}

const PAIRED = ['**', '__', '~~', '`'];

/**
 * K-02: amplía el fragmento para que no deje a medias un enlace (`[texto](dirección)`) ni un formato (`**`, `__`,
 * `~~`, `` ` ``), sin salir de las líneas de sus extremos.
 */
export function balance(source: string, start: number, end: number, min: number, max: number): [number, number] {
  for (let round = 0; round < 4; round++) {
    const before = [start, end];
    // Corchetes: un «]» sin abrir lleva el inicio a su «[»; un «[» sin cerrar lleva el fin hasta su «](…)».
    let depth = 0;
    let unopened = 0;
    for (let i = start; i < end; i++) {
      if (source[i] === '\\') i++;
      else if (source[i] === '[') depth++;
      else if (source[i] === ']') {
        if (depth > 0) depth--;
        else unopened++;
      }
    }
    for (let i = start - 1; unopened > 0 && i >= min; i--) {
      if (source[i] === ']') unopened++;
      else if (source[i] === '[') {
        unopened--;
        if (unopened === 0) start = i;
      }
    }
    for (let i = end; depth > 0 && i < max; i++) {
      if (source[i] === '[') depth++;
      else if (source[i] === ']') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          const link = /^\([^)]*\)|^\[[^\]]*\]/.exec(source.slice(end, max));
          if (link) end += link[0].length;
        }
      }
    }
    for (const token of PAIRED) {
      if (occurrences(source.slice(start, end), token) % 2 === 0) continue;
      const next = source.indexOf(token, end);
      const previous = source.lastIndexOf(token, start - token.length);
      if (next >= 0 && next + token.length <= max) end = next + token.length;
      else if (previous >= min) start = previous;
    }
    if (before[0] === start && before[1] === end) break;
  }
  return [start, end];
}

function occurrences(text: string, token: string): number {
  let n = 0;
  for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + token.length)) n++;
  return n;
}

function lineIndex(source: string, offset: number): number {
  let line = 0;
  for (let i = 0; i < offset && i < source.length; i++) if (source[i] === '\n') line++;
  return line;
}

/** Un punto dentro de un elemento pasa al texto más cercano: el siguiente para el inicio, el anterior para el fin. */
function normalizePoint(node: Node, offset: number, isEnd: boolean): { node: Node; offset: number } | null {
  if (node.nodeType === Node.TEXT_NODE) return { node, offset };
  const doc = node.ownerDocument ?? document;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const child = node.childNodes[offset] ?? null;
  if (!isEnd) {
    // Primer texto en o después del punto.
    walker.currentNode = child ?? node;
    if (child && child.nodeType === Node.TEXT_NODE) return { node: child, offset: 0 };
    if (!child) {
      // Detrás del último hijo: el siguiente texto fuera del elemento.
      let next: Node | null = node;
      while (next && !next.nextSibling) next = next.parentNode;
      if (!next?.nextSibling) return null;
      walker.currentNode = next.nextSibling;
      if (next.nextSibling.nodeType === Node.TEXT_NODE) return { node: next.nextSibling, offset: 0 };
    }
    const n = walker.nextNode();
    return n ? { node: n, offset: 0 } : null;
  }
  // Último texto antes del punto.
  walker.currentNode = child ?? lastDescendant(node);
  if (!child && walker.currentNode.nodeType === Node.TEXT_NODE) {
    return { node: walker.currentNode, offset: (walker.currentNode as Text).data.length };
  }
  const p = walker.previousNode();
  return p ? { node: p, offset: (p as Text).data.length } : null;
}

function lastDescendant(node: Node): Node {
  let n = node;
  while (n.lastChild) n = n.lastChild;
  return n;
}

// --- Contexto, nombre y localización ---

/** K-05 */
export const CONTEXT_MAX = 64;

export function contextOf(source: string, start: number, end: number): { prefix: string; suffix: string } {
  return { prefix: source.slice(Math.max(0, start - CONTEXT_MAX), start), suffix: source.slice(end, end + CONTEXT_MAX) };
}

/** K-03: el último título antes de la posición, sin las almohadillas; vacío si no hay. Los de código no cuentan. */
export function sectionTitle(source: string, offset: number): string {
  let title = '';
  let fence: string | null = null;
  let position = 0;
  for (const line of source.split('\n')) {
    if (position > offset) break;
    const open = FENCE.exec(line);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && open[2] === '') fence = null;
    } else if (open) {
      fence = open[1];
    } else {
      const h = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
      if (h && position <= offset) title = h[1].trim();
    }
    position += line.length + 1;
  }
  return title.replace(/[*_`~]/g, '');
}

export interface Anchor {
  fragment: string;
  prefix: string;
  suffix: string;
}

/** K-10: dónde está el fragmento; si aparece varias veces, donde más coincide el contexto. null si no está. */
export function locate(content: string, anchor: Anchor): { start: number; end: number } | null {
  if (!anchor.fragment) return null;
  let best: { start: number; score: number } | null = null;
  for (let i = content.indexOf(anchor.fragment); i >= 0; i = content.indexOf(anchor.fragment, i + 1)) {
    const score = commonSuffix(content.slice(Math.max(0, i - anchor.prefix.length), i), anchor.prefix) +
      commonPrefix(content.slice(i + anchor.fragment.length, i + anchor.fragment.length + anchor.suffix.length), anchor.suffix);
    if (!best || score > best.score) best = { start: i, score };
  }
  return best ? { start: best.start, end: best.start + anchor.fragment.length } : null;
}

function commonPrefix(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

function commonSuffix(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

// --- Resaltado ---

export const MARK_CLASS = 'marker-mark';
export const MARK_BLOCK_CLASS = 'marker-mark-block';

/** Quita los resaltados anteriores. */
export function clearMarks(root: Element): void {
  for (const mark of [...root.querySelectorAll(`mark.${MARK_CLASS}`)]) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
  for (const el of [...root.querySelectorAll(`.${MARK_BLOCK_CLASS}`)]) {
    el.classList.remove(MARK_BLOCK_CLASS);
    el.removeAttribute('data-marker-id');
    el.removeAttribute('title');
  }
}

/**
 * K-10: envuelve en <mark> el texto de la vista que viene de [start, end) del Markdown. Un diagrama o una caja que se
 * solapan se marcan enteros, y también un bloque cuya huella no coincide. Devuelve si se marcó algo.
 */
export function markRange(source: string, root: Element, start: number, end: number, id: string, title: string): boolean {
  let marked = false;
  const blocks = [...root.querySelectorAll(BLOCK)].filter((el) => blockOf(el, root) === el);
  for (const el of blocks) {
    const info = blockInfo(el, root);
    if (!info) continue;
    const blockStart = lineBounds(source, info.lines[0])[0];
    const blockEnd = rangeEnd(source, info.lines);
    if (blockEnd <= start || blockStart >= end) continue;
    const projection = info.atomic ? [] : projectLines(source, info.own);
    if (info.atomic || projection.length !== totalCount(info.texts)) {
      if (info.atomic || (blockStart >= start && blockEnd <= end)) {
        el.classList.add(MARK_BLOCK_CLASS);
        el.setAttribute('data-marker-id', id);
        el.setAttribute('title', title);
        marked = true;
      }
      continue;
    }
    // Índices de la huella del bloque que caen dentro.
    const inside = projection.map((p) => p >= start && p < end);
    if (!inside.includes(true)) continue;
    let k = 0;
    for (const text of info.texts) {
      const chars = [...text.data];
      let first = -1;
      let last = -1;
      let position = 0;
      let keptEnd = 0;
      for (const ch of chars) {
        if (counts(ch)) {
          if (inside[k]) {
            // Si el carácter anterior también va dentro, el espacio de en medio también.
            if (first < 0) first = k > 0 && inside[k - 1] ? keptEnd : position;
            last = position + ch.length;
          }
          k++;
          keptEnd = position + ch.length;
        }
        position += ch.length;
      }
      if (first >= 0) {
        wrap(text, first, last, id, title);
        marked = true;
      }
    }
  }
  return marked;
}

function wrap(text: Text, from: number, to: number, id: string, title: string) {
  const middle = text.splitText(from);
  middle.splitText(to - from);
  const mark = text.ownerDocument.createElement('mark');
  mark.className = MARK_CLASS;
  mark.setAttribute('data-marker-id', id);
  mark.title = title;
  middle.parentNode!.insertBefore(mark, middle);
  mark.appendChild(middle);
}
