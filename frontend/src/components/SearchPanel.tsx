import { useEffect, useState, type KeyboardEvent } from 'react';
import { searchActive, useSearch } from '../stores/searchStore';
import { useTree } from '../stores/treeStore';
import { ancestorsOf } from '../tree';
import { api, type TagCount } from '../api';
import { openNote } from '../actions';
import { importantLabel } from '../important';
import { TypeIcon } from './TypeIcon';
import { Marked } from './Marked';
import { hasFilters, type DateRange } from '../search';
import { useSources } from '../stores/sourcesStore';
import { sourceFileMatches, sourcePath } from '../sources';
import type { NoteType } from '../types';

/** N-70, N-72: cuadro de búsqueda y filtros combinables del panel izquierdo. */
export function SearchBox() {
  const { query, filters, filtersOpen } = useSearch();
  const store = useSearch.getState();
  const [tags, setTags] = useState<TagCount[]>([]);
  const active = searchActive({ query, filters });

  useEffect(() => {
    if (filtersOpen) api.tags().then(setTags).catch(() => setTags([]));
  }, [filtersOpen]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && active) {
      e.stopPropagation();
      store.clear();
    }
  };

  const toggleTag = (name: string) =>
    store.setFilters({ tags: filters.tags.includes(name) ? filters.tags.filter((t) => t !== name) : [...filters.tags, name] });

  const filterCount = (filters.type ? 1 : 0) + filters.tags.length + (filters.favorite ? 1 : 0) + (filters.important ? 1 : 0) + (filters.since ? 1 : 0);

  return (
    <div className="search-box">
      <div className="search-row">
        <input
          type="search"
          aria-label="Buscar en las notas"
          placeholder="Buscar…"
          value={query}
          onChange={(e) => store.setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" aria-expanded={filtersOpen} onClick={store.toggleFilters} title="Filtros">
          Filtros{filterCount > 0 ? ` (${filterCount})` : ''}
        </button>
      </div>
      {filtersOpen && (
        <div className="search-filters" role="group" aria-label="Filtros">
          <label>
            <span className="muted">Tipo</span>
            <select value={filters.type} onChange={(e) => store.setFilters({ type: e.target.value as NoteType | '' })}>
              <option value="">Todos</option>
              <option value="md">Markdown</option>
              <option value="sql">SQL</option>
              <option value="http">HTTP</option>
              <option value="xml">XML MyBatis</option>
              <option value="board">Pizarra</option>
              <option value="workflow">Workflow</option>
            </select>
          </label>
          <label>
            <span className="muted">Modificada</span>
            <select value={filters.since} onChange={(e) => store.setFilters({ since: e.target.value as DateRange })}>
              <option value="">Cuando sea</option>
              <option value="today">Hoy</option>
              <option value="7d">Últimos 7 días</option>
              <option value="30d">Últimos 30 días</option>
            </select>
          </label>
          <label className="search-check">
            <input type="checkbox" checked={filters.favorite} onChange={(e) => store.setFilters({ favorite: e.target.checked })} />
            Solo favoritas
          </label>
          <label className="search-check">
            {/* N-99 */}
            <input type="checkbox" checked={filters.important} onChange={(e) => store.setFilters({ important: e.target.checked })} />
            Solo importantes
          </label>
          <label className="search-check">
            {/* N-84 */}
            <input type="checkbox" checked={filters.obsolete} onChange={(e) => store.setFilters({ obsolete: e.target.checked })} />
            Mostrar obsoletas
          </label>
          {tags.length > 0 && (
            <div className="search-tags" role="group" aria-label="Etiquetas">
              {tags.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  className={`tag-chip${filters.tags.includes(t.name) ? ' selected' : ''}`}
                  aria-pressed={filters.tags.includes(t.name)}
                  onClick={() => toggleTag(t.name)}
                >
                  {t.name} <span className="muted">{t.count}</span>
                </button>
              ))}
            </div>
          )}
          {active && (
            <button type="button" onClick={store.clear}>
              Limpiar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** N-71: lista plana con título, ruta y fragmento resaltado. F-40: antes, los ficheros de las fuentes por su nombre. */
export function SearchResults() {
  const { results, loading, error, query, filters } = useSearch();
  const nodes = useTree((s) => s.nodes);
  const sources = useSources((s) => s.nodes);
  // F-40: sin filtros; con alguno, solo notas.
  const files = hasFilters(filters) ? [] : sourceFileMatches(sources, query, 50);

  if (error) return <p className="error-text search-empty">{error}</p>;
  if (results.length === 0 && files.length === 0) {
    return <p className="muted search-empty">{loading ? 'Buscando…' : 'Ninguna nota coincide.'}</p>;
  }

  return (
    <ul className="search-results" aria-label="Resultados de la búsqueda">
      {files.map((file) => {
        const path = sourcePath(sources, file.id);
        return (
          <li key={file.id}>
            <button
              type="button"
              className="search-hit source-hit"
              title="Fichero de una fuente de solo lectura"
              onClick={() => void openNote(file.id)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && void openNote(file.id, true)}
            >
              <span className="search-hit-title">
                <TypeIcon type={file.kind === 'md' ? 'md' : 'file'} />
                <span>{file.title}</span>
              </span>
              {path && <span className="search-hit-path muted">{path}</span>}
            </button>
          </li>
        );
      })}
      {results.map((hit) => {
        const path = ancestorsOf(nodes, hit.id).map((n) => n.title).join(' / ');
        // N-98
        const important = importantLabel(hit);
        return (
          <li key={hit.id}>
            <button
              type="button"
              className={`search-hit${hit.obsolete ? ' obsolete' : ''}${important ? ' important' : ''}`}
              title={[hit.obsolete ? 'Nota obsoleta' : null, important].filter(Boolean).join(' · ') || undefined}
              onClick={() => void openNote(hit.id)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && void openNote(hit.id, true)}
            >
              <span className="search-hit-title">
                <TypeIcon type={hit.type} />
                {important && <span className="important-mark" aria-label={important}>!</span>}
                {hit.favorite && <span className="favorite-mark" aria-label="Favorita">★</span>}
                <Marked text={hit.titleMarked ?? hit.title} />
              </span>
              {path && <span className="search-hit-path muted">{path}</span>}
              {hit.fragment && (
                <span className="search-hit-fragment">
                  <Marked text={hit.fragment} />
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
