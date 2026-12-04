import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTabs, type Tab } from '../stores/tabsStore';
import { useSources } from '../stores/sourcesStore';
import { useSourceImages } from '../markdown/sourceImages';
import { formatDateTime } from '../format';
import { formatSize, sourcePath } from '../sources';
import { openNote, revealInFolder } from '../actions';
import { MarkdownView } from './MarkdownView';
import { ImageViewer } from './ImageViewer';
import { CopyDialog } from './MoveDialog';
import { TypeIcon } from './TypeIcon';
import type { Note } from '../types';

const SCROLL_DELAY = 200;

/**
 * F-20 a F-31, ADR-0056: un fichero de una fuente de solo lectura. Sin modo edición ni nada que lo modifique:
 * solo «Actualizar», «Crear copia en…» (en los .md) y «Mostrar en carpeta».
 */
export function SourceFilePane({ tab, note }: { tab: Tab; note: Note & { source: NonNullable<Note['source']> } }) {
  const store = useTabs.getState();
  const sources = useSources((s) => s.nodes);
  const [copying, setCopying] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { sourceId, path, kind, size } = note.source;
  const location = useMemo(() => ({ sourceId, path }), [sourceId, path]);
  const folders = sourcePath(sources, note.id);

  // P-06: cada pestaña recupera su desplazamiento.
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = tab.scroll;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id]);
  useEffect(() => () => clearTimeout(scrollTimer.current), []);

  const onRefresh = () => {
    // F-22: una imagen pudo cambiar con el último git pull.
    useSourceImages.getState().forget();
    void store.reload(tab.id);
  };

  return (
    <section className="note-pane source-pane" aria-label={`Fichero ${note.title}`}>
      <header className="note-header">
        <div className="note-heading">
          {folders && <div className="note-path muted">{folders}</div>}
          <div className="note-title-row">
            <TypeIcon type={note.type} />
            <h1 className="note-title">{note.title}</h1>
            <span className="readonly-badge" title="Fichero de una fuente: no se puede modificar desde LiteDD">
              Solo lectura
            </span>
          </div>
        </div>
        <div className="note-actions">
          <span className="muted note-date" title="Última modificación del fichero">
            {formatDateTime(note.updatedAt)}
          </span>
          <button type="button" onClick={onRefresh} title="Volver a leer el fichero del disco">
            Actualizar
          </button>
          {kind === 'md' && (
            <button type="button" onClick={() => setCopying(true)} title="Crear una nota Markdown con el contenido del fichero">
              Crear copia en…
            </button>
          )}
          <button type="button" onClick={() => void revealInFolder(note.id)} title="Abrir el gestor de ficheros en su carpeta">
            Mostrar en carpeta
          </button>
        </div>
      </header>

      <div
        className="note-body mode-view"
        ref={body}
        onScroll={(e) => {
          const top = e.currentTarget.scrollTop;
          clearTimeout(scrollTimer.current);
          scrollTimer.current = setTimeout(() => store.setScroll(tab.id, Math.round(top)), SCROLL_DELAY);
        }}
      >
        {kind === 'md' ? (
          <MarkdownView content={note.content} source={location} markerOrigin={note.id} onOpenNote={(id, newTab) => void openNote(id, newTab)} />
        ) : kind === 'text' ? (
          note.content === '' ? (
            <p className="muted view-empty">Fichero vacío.</p>
          ) : (
            <pre className="source-text">{note.content}</pre>
          )
        ) : kind === 'image' ? (
          <SourceImage id={note.id} alt={note.title} />
        ) : (
          <FileInfo name={path.split('/').pop() ?? note.title} size={size} modifiedAt={note.updatedAt} />
        )}
      </div>

      {copying && <CopyDialog fileId={note.id} title={note.title} onClose={() => setCopying(false)} />}
    </section>
  );
}

/** F-23: una imagen de la fuente; pulsarla la abre en el visor (N-35). */
function SourceImage({ id, alt }: { id: string; alt: string }) {
  const url = useSourceImages((s) => s.urls[id]);
  const failed = useSourceImages((s) => s.failed[id]);
  const [viewing, setViewing] = useState(false);
  useEffect(() => useSourceImages.getState().load([id]), [id]);
  if (failed) return <p className="muted view-empty">No se pudo cargar la imagen.</p>;
  if (!url) return <p className="muted view-empty">Cargando…</p>;
  return (
    <>
      <img className="source-image" src={url} alt={alt} onClick={() => setViewing(true)} />
      {viewing && <ImageViewer src={url} alt={alt} onClose={() => setViewing(false)} />}
    </>
  );
}

/** F-23: un fichero que no es texto ni imagen, o demasiado grande. */
function FileInfo({ name, size, modifiedAt }: { name: string; size: number; modifiedAt: string }) {
  return (
    <div className="source-file-info">
      <p className="muted">Este fichero no se puede mostrar: no es texto ni imagen, o es demasiado grande.</p>
      <dl>
        <dt>Nombre</dt>
        <dd>{name}</dd>
        <dt>Tamaño</dt>
        <dd>{formatSize(size)}</dd>
        <dt>Modificado</dt>
        <dd>{formatDateTime(modifiedAt)}</dd>
      </dl>
    </div>
  );
}
