import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useMarkers } from '../stores/markersStore';
import { useTree } from '../stores/treeStore';
import { useSources } from '../stores/sourcesStore';
import { normalize } from '../treeOps';
import { markerLabel, originLabel } from '../markerActions';
import type { Marker } from '../api';

/** K-03 */
const NAME_MAX = 200;
const MAX_RESULTS = 200;

/** K-03, K-11 y K-21: los diálogos de los marcadores, que se piden con promptName() y pickMarker(). */
export function MarkerDialogsHost() {
  const prompt = useMarkers((s) => s.namePrompt);
  const picker = useMarkers((s) => s.picker);
  return (
    <>
      {prompt && (
        <NameDialog
          key={prompt.title + prompt.value}
          title={prompt.title}
          initial={prompt.value}
          confirm={prompt.confirm}
          onClose={(value) => {
            useMarkers.setState({ namePrompt: null });
            prompt.resolve(value);
          }}
        />
      )}
      {picker && (
        <MarkerPicker
          onClose={(marker) => {
            useMarkers.setState({ picker: null });
            picker.resolve(marker);
          }}
        />
      )}
    </>
  );
}

/** K-03: el nombre es opcional; Intro confirma y Escape cancela. */
function NameDialog({ title, initial, confirm, onClose }: { title: string; initial: string; confirm: string; onClose: (v: string | null) => void }) {
  const [value, setValue] = useState(initial);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose(null);
    else if (e.key === 'Enter') onClose(value.trim());
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose(null)}>
      <div className="dialog marker-name-dialog" role="dialog" aria-modal="true" aria-labelledby="marker-name-title" onKeyDown={onKeyDown}>
        <h2 id="marker-name-title">{title}</h2>
        <label className="marker-name-field">
          Nombre (opcional)
          <input
            autoFocus
            maxLength={NAME_MAX}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" onClick={() => onClose(null)}>
            Cancelar
          </button>
          <button type="button" className="primary" onClick={() => onClose(value.trim())}>
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

interface Option {
  marker: Marker;
  label: string;
  origin: string;
}

/** K-21: búsqueda por nombre, título del origen y texto, sin distinguir mayúsculas ni acentos; los más recientes primero. */
export function markerOptions(list: Marker[], query: string, origin: (id: string) => string): Option[] {
  const q = normalize(query.trim());
  return list
    .map((marker) => ({ marker, label: markerLabel(marker), origin: origin(marker.originId) }))
    .filter((o) => q === '' || [o.marker.name, o.origin, o.marker.fragment].some((t) => normalize(t).includes(q)))
    .slice(0, MAX_RESULTS);
}

function MarkerPicker({ onClose }: { onClose: (marker: Marker | null) => void }) {
  const list = useMarkers((s) => s.list);
  // Para que el origen se vea al cargar el árbol.
  const nodes = useTree((s) => s.nodes);
  const sourceNodes = useSources((s) => s.nodes);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    void useMarkers.getState().loadList().catch(() => {});
  }, []);

  const options = useMemo(() => markerOptions(list, query, originLabel), [list, query, nodes, sourceNodes]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setIndex((i) => Math.min(options.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setIndex((i) => Math.max(0, i - 1));
    else if (e.key === 'Enter') options[index] && onClose(options[index].marker);
    else if (e.key === 'Escape') onClose(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose(null)}>
      <div className="dialog move-dialog" role="dialog" aria-modal="true" aria-labelledby="marker-picker-title" onKeyDown={onKeyDown}>
        <h2 id="marker-picker-title">Incluir marcador</h2>
        <input
          autoFocus
          className="move-search"
          aria-label="Buscar marcador"
          placeholder="Buscar por nombre, origen o texto…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls="marker-options"
          aria-activedescendant={options[index] ? `marker-option-${index}` : undefined}
        />
        <ul className="move-options" id="marker-options" role="listbox" aria-label="Marcadores">
          {options.map((o, i) => (
            <li
              key={o.marker.id}
              id={`marker-option-${i}`}
              role="option"
              aria-selected={i === index}
              className={i === index ? 'selected' : undefined}
              onMouseEnter={() => setIndex(i)}
              onClick={() => onClose(o.marker)}
            >
              <span>{o.label}</span>
              {o.origin && <span className="muted move-path">{o.origin}</span>}
            </li>
          ))}
          {options.length === 0 && <li className="muted">{list.length === 0 ? 'Aún no hay marcadores.' : 'Ningún marcador coincide.'}</li>}
        </ul>
        <div className="dialog-actions">
          <button type="button" onClick={() => onClose(null)}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
