import { normalize } from './treeOps';

/**
 * Fuentes de solo lectura (F-01 a F-50, ADR-0056): identificadores, rutas relativas y búsqueda por nombre. Sin
 * estado ni API, para poder usarlo desde el cliente y desde las vistas.
 */

/** F-11: source (la raíz), folder, md o file. */
export type SourceKind = 'source' | 'folder' | 'md' | 'file';

/** Nodo del árbol de una fuente, como lo envía GET /api/sources/tree. */
export interface SourceNode {
  /** source:<idFuente>:<ruta relativa con />; la raíz, source:<idFuente>: */
  id: string;
  parentId: string | null;
  sourceId: string;
  /** Ruta relativa a la fuente, con /; vacía en la raíz. */
  path: string;
  kind: SourceKind;
  title: string;
  /** F-15: solo en la raíz. */
  missing: boolean;
  /** F-17: solo en la raíz. */
  truncated: boolean;
  /** F-10: ruta absoluta de la carpeta, solo en la raíz. */
  location: string | null;
}

/** F-21, F-23: lo que se ve de un fichero. */
export type SourceFileKind = 'md' | 'text' | 'image' | 'binary';

/** Un fichero leído, como lo envía GET /api/sources/{id}/file. */
export interface SourceFile {
  id: string;
  sourceId: string;
  path: string;
  title: string;
  kind: SourceFileKind;
  size: number;
  modifiedAt: string;
  content: string | null;
}

const PREFIX = 'source:';

/** ADR-0056: los nodos de las fuentes se distinguen de las notas por su prefijo. */
export function isSourceId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(PREFIX);
}

export function sourceNodeId(sourceId: string, path: string): string {
  return `${PREFIX}${sourceId}:${path}`;
}

/** La fuente y la ruta de un identificador; null si no es de una fuente. */
export function parseSourceId(id: string): { sourceId: string; path: string } | null {
  if (!isSourceId(id)) return null;
  const rest = id.slice(PREFIX.length);
  const colon = rest.indexOf(':');
  if (colon <= 0) return null;
  return { sourceId: rest.slice(0, colon), path: rest.slice(colon + 1) };
}

/** Un esquema (http:, mailto:, litedd:, data:…), una dirección absoluta o solo un ancla: no es relativa. */
const NOT_RELATIVE = /^([a-z][a-z0-9+.-]*:|\/|#)/i;

/**
 * F-22: ruta dentro de la fuente a la que apunta una dirección relativa escrita en el fichero `from`. null si no es
 * relativa, si sale de la fuente o si no se puede leer. Se quitan la consulta y el ancla.
 */
export function resolveRelative(from: string, href: string): string | null {
  const raw = href.trim();
  if (raw === '' || NOT_RELATIVE.test(raw)) return null;
  const clean = raw.replace(/[?#].*$/, '');
  if (clean === '') return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    return null;
  }
  const parts = from.split('/').slice(0, -1);
  for (const segment of decoded.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.length === 0 ? null : parts.join('/');
}

/** Si el texto es una dirección relativa (F-22). */
export function isRelative(href: string): boolean {
  return href.trim() !== '' && !NOT_RELATIVE.test(href.trim());
}

/**
 * F-40: ficheros cuyo nombre tiene una palabra que empieza por lo escrito, sin distinguir mayúsculas ni acentos.
 * Primero los que empiezan por lo escrito.
 */
export function sourceFileMatches(nodes: SourceNode[], typed: string, limit = 50): SourceNode[] {
  const q = normalize(typed.trim());
  if (q === '') return [];
  const words = q.split(/\s+/);
  const matches = nodes.filter((n) => {
    if (n.kind !== 'md' && n.kind !== 'file') return false;
    const name = normalize(n.title);
    const nameWords = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return words.every((w) => name.startsWith(w) || nameWords.some((nw) => nw.startsWith(w)));
  });
  matches.sort((a, b) => Number(!normalize(a.title).startsWith(q)) - Number(!normalize(b.title).startsWith(q)) || a.title.localeCompare(b.title));
  return matches.slice(0, limit);
}

/** F-40: ruta de un nodo para mostrarla: la fuente y sus carpetas. */
export function sourcePath(nodes: SourceNode[], id: string): string {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const titles: string[] = [];
  let current = byId.get(id)?.parentId ?? null;
  while (current !== null) {
    const node = byId.get(current);
    if (!node) break;
    titles.unshift(node.title);
    current = node.parentId;
  }
  return titles.join(' / ');
}

/** Antepasados de un nodo de una fuente, de la raíz a la madre. */
export function sourceAncestors(nodes: SourceNode[], id: string): string[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ids: string[] = [];
  let current = byId.get(id)?.parentId ?? null;
  while (current !== null && !ids.includes(current)) {
    ids.unshift(current);
    current = byId.get(current)?.parentId ?? null;
  }
  return ids;
}

/** Filas visibles de las fuentes (F-10, F-13): empiezan plegadas; `expanded` son las desplegadas. */
export interface SourceRow {
  source: true;
  node: SourceNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

export function sourceRows(nodes: SourceNode[], expanded: ReadonlySet<string>): SourceRow[] {
  const children = new Map<string | null, SourceNode[]>();
  for (const n of nodes) {
    const list = children.get(n.parentId) ?? [];
    list.push(n);
    children.set(n.parentId, list);
  }
  const rows: SourceRow[] = [];
  const stack: { node: SourceNode; depth: number }[] = [];
  const roots = children.get(null) ?? [];
  for (let i = roots.length - 1; i >= 0; i--) stack.push({ node: roots[i], depth: 0 });
  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    const kids = children.get(node.id) ?? [];
    const open = kids.length > 0 && expanded.has(node.id);
    rows.push({ source: true, node, depth, hasChildren: kids.length > 0, expanded: open });
    if (open) for (let i = kids.length - 1; i >= 0; i--) stack.push({ node: kids[i], depth: depth + 1 });
  }
  return rows;
}

/** Tamaño legible de un fichero (F-23). */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}
