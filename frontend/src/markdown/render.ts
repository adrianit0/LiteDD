import MarkdownIt, { type StateCore, type Token } from 'markdown-it';
import hljs from 'highlight.js/lib/common';
import DOMPurify from 'dompurify';
import { ATTACHMENT_PREFIX, NOTE_PREFIX } from './links';
import { isRelative } from '../sources';
import { MARKER_LANG, markerIdOf } from './markers';

/**
 * Markdown GFM a HTML saneado (N-30, S-15). Las direcciones litedd:// se resuelven antes de
 * sanear (N-93). No se generan atributos style: la CSP no los permite (S-14).
 */
const NOTE_LINK = NOTE_PREFIX;

export interface RenderOptions {
  /** N-91: los enlaces a notas inexistentes o en la papelera se marcan como rotos. */
  noteExists?: (id: string) => boolean;
  /** N-92, N-93, ADR-0016: URL data: de un adjunto ya descargado, o undefined si aún no está. */
  attachmentUrl?: (id: string) => string | undefined;
  /** B-41, B-43: estado de la pizarra que muestra una imagen litedd://note/<id>; sin la opción, aún se carga. */
  board?: (id: string) => BoardState;
  /**
   * F-22: en un fichero de una fuente, el nodo al que apunta una dirección relativa; null si sale de la fuente.
   * Sin la opción, las direcciones relativas se dejan como están.
   */
  relative?: (href: string) => RelativeTarget | null;
  /** K-30 a K-33: lo que se sabe de un marcador incluido; sin la opción, aún se carga. */
  marker?: (id: string) => MarkerView;
  /** K-30, K-35: se dibuja el fragmento de una caja: sin líneas, sin casillas activas y sin cajas completas dentro. */
  nested?: boolean;
}

/** K-30 a K-33: marcador cargado, pendiente o que no existe. origin es la ruta del origen para la cabecera. */
export type MarkerView =
  | { state: 'loading' }
  | { state: 'missing' }
  | {
      state: 'ready';
      name: string;
      origin: string;
      status: 'ok' | 'changed' | 'missing';
      fragment: string;
      /** F-22: resuelve las direcciones relativas contra el fichero de la fuente de origen. */
      relative?: (href: string) => RelativeTarget | null;
    };

/** F-22: destino de una dirección relativa dentro de la fuente; url es la imagen ya descargada. */
export interface RelativeTarget {
  id: string;
  exists: boolean;
  url?: string;
}

/** B-41, B-43: pizarra cargada, pendiente, vacía o que no se puede mostrar. */
export type BoardState =
  | { state: 'ready'; url: string }
  | { state: 'loading' }
  | { state: 'empty' }
  | { state: 'missing' }
  | { state: 'notBoard' };

const BOARD_PROBLEMS = {
  missing: 'La pizarra no existe o está en la papelera',
  notBoard: 'La nota no es una pizarra',
};

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
});

/**
 * N-30, N-34: bloque de código resaltado con cabecera (lenguaje y «Copiar») y números de línea en una
 * columna aparte, para que al seleccionar el código no se copien.
 */
function codeBlock(code: string, lang: string, linesAttribute = ''): string {
  const language = lang && hljs.getLanguage(lang) ? lang : null;
  const body = language ? hljs.highlight(code, { language, ignoreIllegals: true }).value : escapeHtml(code);
  const lines = code.replace(/\n$/, '').split('\n').length;
  const numbers = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
  return (
    `<div class="code-block"${linesAttribute}>` +
    `<div class="code-header"><span class="code-lang">${escapeHtml(lang)}</span>` +
    '<button type="button" class="code-copy">Copiar</button></div>' +
    `<div class="code-body"><pre class="code-gutter" aria-hidden="true">${numbers}</pre>` +
    `<pre class="hljs"><code>${body}</code></pre></div></div>\n`
  );
}

// markdown-it solo admite ciertos esquemas; litedd:// es interno y se resuelve abajo.
const defaultValidateLink = md.validateLink.bind(md);
md.validateLink = (url: string) => url.startsWith(NOTE_LINK) || url.startsWith(ATTACHMENT_PREFIX) || defaultValidateLink(url);

/** N-101, ADR-0054: el único esquema de aplicación que se abre desde una nota, sin distinguir mayúsculas. */
const APP_LINK = /^cajonsastre:\/\//i;
/** N-102: tras «cajonsastre:», hasta un espacio, comilla o <>, sin la puntuación final, como los autoenlaces web. */
const APP_LINK_TAIL = /^\/\/[^\s<>"'`]*/;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;
md.linkify.add('cajonsastre:', {
  validate: (text: string, pos: number) => {
    const tail = APP_LINK_TAIL.exec(text.slice(pos))?.[0] ?? '';
    return tail.replace(TRAILING_PUNCTUATION, '').length;
  },
});

// N-30: los bloques mermaid quedan como texto para dibujarlos después, con carga diferida.
md.renderer.rules.fence = (tokens, idx, _options, env) => {
  const t = tokens[idx];
  const lang = t.info.trim().split(/\s+/)[0] ?? '';
  const lines = linesAttr(t, env as RenderOptions | undefined);
  if (lang.toLowerCase() === 'mermaid') {
    return `<div class="mermaid-block"${lines} data-md-atomic><pre class="mermaid-source">${escapeHtml(t.content)}</pre></div>\n`;
  }
  // K-20, K-30: un bloque «marcador» con la dirección de un marcador es una caja.
  const markerId = lang.toLowerCase() === MARKER_LANG ? markerIdOf(t.content) : null;
  if (markerId) return markerBox(markerId, env as RenderOptions | undefined, lines);
  return codeBlock(t.content, lang, lines);
};
md.renderer.rules.code_block = (tokens, idx, _options, env) =>
  codeBlock(tokens[idx].content, '', linesAttr(tokens[idx], env as RenderOptions | undefined));

/** K-02, ADR-0058: líneas del Markdown de un bloque, para traducir una selección; no en el fragmento de una caja. */
function linesAttr(t: Token, env: RenderOptions | undefined): string {
  return t.map && !env?.nested ? ` data-md-lines="${t.map[0]}-${t.map[1]}"` : '';
}

const MARKER_WARNINGS = { changed: 'El texto ya no está igual en el origen', missing: 'El origen ya no existe' };

/**
 * K-30 a K-35: caja naranja con el fragmento guardado; dentro de otra caja, solo la cabecera. El botón «Ir al origen»
 * lleva data-marker-go y lo atiende la vista.
 */
function markerBox(id: string, env: RenderOptions | undefined, lines: string): string {
  const view: MarkerView = env?.marker?.(id) ?? { state: 'loading' };
  const attrs = `data-marker-id="${escapeHtml(id)}"${lines} data-md-atomic`;
  if (view.state === 'missing') {
    return (
      `<div class="marker-embed marker-broken" ${attrs}>` +
      '<div class="marker-header"><span class="marker-name">El marcador no existe</span></div></div>\n'
    );
  }
  const ready = view.state === 'ready' ? view : null;
  const header =
    '<div class="marker-header">' +
    `<span class="marker-name">${escapeHtml(ready?.name || 'Marcador')}</span>` +
    (ready?.origin ? `<span class="marker-origin">${escapeHtml(ready.origin)}</span>` : '') +
    (ready && ready.status !== 'ok' ? `<span class="marker-warning">${MARKER_WARNINGS[ready.status]}</span>` : '') +
    (ready && ready.status !== 'missing' && !env?.nested
      ? `<button type="button" class="marker-go" data-marker-go="${escapeHtml(id)}" title="Clic central: en una pestaña nueva">Ir al origen</button>`
      : '') +
    '</div>';
  const stale = ready && ready.status !== 'ok' ? ' marker-stale' : '';
  if (env?.nested) return `<div class="marker-embed marker-nested${stale}" ${attrs}>${header}</div>\n`;
  const body = ready ? md.render(ready.fragment, { ...env, nested: true, relative: ready.relative }) : '<p class="muted">Cargando…</p>';
  return `<div class="marker-embed${stale}" ${attrs}>${header}<div class="marker-body">${body}</div></div>\n`;
}

const TASK = /^\[([ xX])\] /;

md.core.ruler.push('litedd', (state: StateCore) => {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];

    // K-02, ADR-0058: cada bloque sabe sus líneas del Markdown.
    if (t.nesting === 1 && t.map && !(state.env as RenderOptions | undefined)?.nested) {
      t.attrSet('data-md-lines', `${t.map[0]}-${t.map[1]}`);
    }

    // Alineación de tablas con clases en lugar de style.
    if (t.type === 'th_open' || t.type === 'td_open') {
      const style = String(t.attrGet('style') ?? '');
      if (style) {
        const align = /text-align:(\w+)/.exec(style)?.[1];
        t.attrs = (t.attrs ?? []).filter(([name]) => name !== 'style');
        if (align) t.attrJoin('class', `align-${align}`);
      }
    }

    // Listas de tareas: «- [ ] texto» con casilla que sabe su línea del Markdown para marcarla (N-31, ADR-0044).
    if (t.type === 'inline' && tokens[i - 1]?.type === 'paragraph_open' && tokens[i - 2]?.type === 'list_item_open') {
      const first = t.children?.[0];
      const match = first?.type === 'text' ? TASK.exec(first.content) : null;
      const line = tokens[i - 2].map?.[0];
      if (first && match && line !== undefined) {
        first.content = first.content.slice(match[0].length);
        const label = t.children!.map((c) => (c.type === 'text' || c.type === 'code_inline' ? c.content : '')).join('').trim();
        const checkbox = new state.Token('html_inline', '', 0);
        // K-30: en el fragmento de una caja, las casillas no se marcan.
        const nested = (state.env as RenderOptions | undefined)?.nested;
        checkbox.content =
          `<input type="checkbox" class="task-checkbox"${nested ? ' disabled' : ` data-task-line="${line}"`} aria-label="${escapeHtml(label)}"` +
          `${match[1] === ' ' ? '' : ' checked'}> `;
        t.children!.unshift(checkbox);
        tokens[i - 2].attrJoin('class', 'task-list-item');
      }
    }

    // Enlaces a notas e imágenes adjuntas (N-32, N-91, N-92, N-93).
    if (t.type === 'inline') resolveLinks(t.children ?? [], (state.env ?? {}) as RenderOptions);
  }
});

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resolveLinks(children: Token[], options: RenderOptions) {
  for (const c of children) {
    if (c.type === 'image') {
      const src = String(c.attrGet('src') ?? '');
      if (src.startsWith(ATTACHMENT_PREFIX)) {
        const id = src.slice(ATTACHMENT_PREFIX.length);
        c.attrSet('src', options.attachmentUrl?.(id) ?? '');
        c.attrSet('data-attachment-id', id);
        c.attrJoin('class', 'attachment');
      } else if (src.startsWith(NOTE_LINK)) {
        resolveBoard(c, decodeURIComponent(src.slice(NOTE_LINK.length)), options);
      } else if (options.relative && isRelative(src)) {
        // F-22: imagen de la misma fuente.
        const target = options.relative(src);
        c.attrSet('src', target?.exists ? (target.url ?? '') : '');
        if (target?.exists) {
          c.attrSet('data-source-image', target.id);
        } else {
          c.attrJoin('class', 'broken');
          c.attrSet('title', 'La imagen no existe o no está en la fuente');
        }
      }
      continue;
    }
    if (c.type !== 'link_open') continue;
    const href = String(c.attrGet('href') ?? '');
    if (href.startsWith(NOTE_LINK)) {
      const id = decodeURIComponent(href.slice(NOTE_LINK.length));
      c.attrSet('href', '#');
      c.attrSet('data-note-id', id);
      c.attrJoin('class', 'note-link');
      if (options.noteExists && !options.noteExists(id)) {
        c.attrJoin('class', 'broken');
        c.attrSet('title', 'La nota no existe o está en la papelera');
      }
    } else if (options.relative && isRelative(href)) {
      // F-22: enlace a otro fichero de la misma fuente, que se abre como una nota.
      const target = options.relative(href);
      c.attrSet('href', '#');
      c.attrJoin('class', 'note-link');
      if (target?.exists) {
        c.attrSet('data-note-id', target.id);
      } else {
        c.attrJoin('class', 'broken');
        c.attrSet('title', 'El fichero no existe o no está en la fuente');
      }
    } else if (APP_LINK.test(href)) {
      // N-101: DOMPurify no admite el esquema; la dirección queda en data-app-link y en el título emergente.
      c.attrSet('href', '#');
      c.attrSet('data-app-link', href);
      c.attrSet('title', href);
      c.attrJoin('class', 'app-link');
    }
  }
}

/**
 * B-41 a B-43: ![Título](litedd://note/<id>) muestra la última versión de la pizarra. Si está vacía o no se puede
 * mostrar, queda un aviso en su lugar; el de una pizarra vacía la abre con el clic central.
 */
function resolveBoard(image: Token, id: string, options: RenderOptions) {
  const board = options.board?.(id) ?? { state: 'loading' };
  if (board.state === 'ready' || board.state === 'loading') {
    image.attrSet('src', board.state === 'ready' ? board.url : '');
    image.attrSet('data-board-id', id);
    image.attrSet('title', 'Clic: ampliar. Clic central: abrir la pizarra');
    image.attrJoin('class', 'board-embed');
    return;
  }
  const alt = (image.children ?? []).map((t) => t.content).join('') || 'Pizarra';
  image.type = 'html_inline';
  image.children = null;
  image.content =
    board.state === 'empty'
      ? `<span class="board-empty" data-board-id="${escapeHtml(id)}" title="Clic central: abrir la pizarra">Pizarra vacía</span>`
      : `<span class="board-broken" title="${BOARD_PROBLEMS[board.state]}">${escapeHtml(alt)}</span>`;
}

export function renderMarkdown(source: string, options: RenderOptions = {}): string {
  return DOMPurify.sanitize(md.render(source, { ...options }), {
    ADD_ATTR: ['data-md-lines', 'data-md-atomic', 'data-marker-id', 'data-marker-go', 'data-source-image', 'data-note-id', 'data-attachment-id', 'data-board-id', 'data-task-line', 'data-app-link'],
  });
}
