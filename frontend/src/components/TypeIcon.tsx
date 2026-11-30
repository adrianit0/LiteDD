import type { NoteType } from '../types';

/** F-11, ADR-0056: además de los tipos de nota, las fuentes y sus carpetas. */
export type IconType = NoteType | 'folder' | 'source';

const LABELS: Record<IconType, [string, string]> = {
  md: ['MD', 'Markdown'],
  sql: ['SQL', 'SQL'],
  http: ['HTTP', 'HTTP'],
  xml: ['XML', 'XML MyBatis'],
  board: ['PIZ', 'Pizarra'],
  workflow: ['WF', 'Workflow'],
  file: ['FILE', 'Fichero'],
  folder: ['DIR', 'Carpeta'],
  source: ['SRC', 'Fuente de solo lectura'],
};

/** N-100: tipos cuyo icono va en gris cuando la nota no tiene contenido. */
const GREY_WHEN_EMPTY: ReadonlySet<IconType> = new Set(['md', 'sql', 'xml']);

/** Icono de tipo de nota (N-01, P-01, H-01, M-01, B-01, W-84, F-11); en gris si la nota está vacía (N-100). */
export function TypeIcon({ type, empty = false }: { type: IconType; empty?: boolean }) {
  const [text, label] = LABELS[type];
  const grey = empty && GREY_WHEN_EMPTY.has(type);
  return (
    <span className={`type-icon type-${type}${grey ? ' type-empty' : ''}`} role="img" aria-label={grey ? `${label} vacía` : label}>
      {text}
    </span>
  );
}
