import { isSourceId, parseSourceId, resolveRelative, sourceFileMatches, sourceNodeId, sourcePath, sourceRows, type SourceNode } from './sources';
import { renderMarkdown } from './markdown/render';

const S = 's1';
const node = (path: string, kind: SourceNode['kind'], title?: string): SourceNode => {
  const slash = path.lastIndexOf('/');
  return {
    id: sourceNodeId(S, path),
    parentId: kind === 'source' ? null : sourceNodeId(S, slash < 0 ? '' : path.slice(0, slash)),
    sourceId: S,
    path,
    kind,
    title: title ?? (path.split('/').pop() || 'docs'),
    missing: false,
    truncated: false,
    location: kind === 'source' ? '/carpeta/docs' : null,
  };
};

const NODES: SourceNode[] = [
  node('', 'source'),
  node('guías', 'folder'),
  node('anexos', 'folder'),
  node('guías/Despliegue en producción.md', 'md', 'Despliegue en producción'),
  node('guías/img', 'folder'),
  node('guías/img/flujo.png', 'file'),
  node('anexos/conf.yml', 'file'),
];

describe('ADR-0056 identificadores de las fuentes', () => {
  it('F-20 distingue los nodos de las fuentes y separa la fuente de la ruta', () => {
    expect(isSourceId('source:s1:guías/a.md')).toBe(true);
    expect(isSourceId('3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90')).toBe(false);
    expect(parseSourceId('source:s1:guías/a:b.md')).toEqual({ sourceId: 's1', path: 'guías/a:b.md' });
    expect(parseSourceId('source:s1:')).toEqual({ sourceId: 's1', path: '' });
    expect(parseSourceId('nota')).toBeNull();
  });
});

describe('F-22 direcciones relativas', () => {
  it.each([
    ['otra.md', 'guías/otra.md'],
    ['./img/flujo.png', 'guías/img/flujo.png'],
    ['../anexos/conf.yml', 'anexos/conf.yml'],
    ['img/flujo%20nuevo.png', 'guías/img/flujo nuevo.png'],
    ['otra.md#pasos', 'guías/otra.md'],
    ['..\\anexos\\conf.yml', 'anexos/conf.yml'],
  ])('F-22 %s desde guías/a.md es %s', (href, expected) => {
    expect(resolveRelative('guías/a.md', href)).toBe(expected);
  });

  it.each(['../../fuera.md', 'https://ejemplo.invalid/a.md', 'mailto:a@b.invalid', '#pasos', '/etc/hosts', 'litedd://note/x', ''])(
    'F-22 %s no es un fichero de la fuente',
    (href) => {
      expect(resolveRelative('guías/a.md', href)).toBeNull();
    },
  );

  it('F-22 en un fichero de una fuente, los enlaces relativos abren el fichero y las imágenes se cargan', () => {
    const exists = new Set(NODES.map((n) => n.id));
    const html = renderMarkdown('[otra](../anexos/conf.yml) [rota](nada.md) [fuera](../../x.md) [web](https://ejemplo.invalid) ![f](img/flujo.png)', {
      relative: (href) => {
        const path = resolveRelative('guías/a.md', href);
        if (path === null) return null;
        const id = sourceNodeId(S, path);
        return { id, exists: exists.has(id), url: path.endsWith('.png') ? 'data:image/png;base64,AA==' : undefined };
      },
    });
    const div = document.createElement('div');
    div.innerHTML = html;
    const links = [...div.querySelectorAll('a')];
    expect(links[0].dataset.noteId).toBe('source:s1:anexos/conf.yml');
    expect(links[1].className).toContain('broken');
    expect(links[1].dataset.noteId).toBeUndefined();
    expect(links[2].className).toContain('broken');
    expect(links[3].getAttribute('href')).toBe('https://ejemplo.invalid');
    const img = div.querySelector('img')!;
    expect(img.dataset.sourceImage).toBe('source:s1:guías/img/flujo.png');
    expect(img.getAttribute('src')).toBe('data:image/png;base64,AA==');
  });

  it('F-22 en una nota normal, las direcciones relativas no cambian', () => {
    const div = document.createElement('div');
    div.innerHTML = renderMarkdown('[a](otra.md)');
    expect(div.querySelector('a')!.getAttribute('href')).toBe('otra.md');
  });
});

describe('F-13 filas de las fuentes', () => {
  it('F-13 las fuentes y sus carpetas empiezan plegadas', () => {
    expect(sourceRows(NODES, new Set()).map((r) => r.node.path)).toEqual(['']);
  });

  it('F-10 F-11 desplegadas, muestran sus hijas en el orden del servidor', () => {
    const rows = sourceRows(NODES, new Set([sourceNodeId(S, ''), sourceNodeId(S, 'guías')]));
    expect(rows.map((r) => [r.node.path, r.depth])).toEqual([
      ['', 0],
      ['guías', 1],
      ['guías/Despliegue en producción.md', 2],
      ['guías/img', 2],
      ['anexos', 1],
    ]);
    expect(rows.every((r) => r.source)).toBe(true);
  });
});

describe('F-40 búsqueda por nombre', () => {
  it('F-40 encuentra ficheros por prefijo de palabra, sin mayúsculas ni acentos, y no carpetas', () => {
    expect(sourceFileMatches(NODES, 'produccion').map((n) => n.title)).toEqual(['Despliegue en producción']);
    expect(sourceFileMatches(NODES, 'DESPL').map((n) => n.title)).toEqual(['Despliegue en producción']);
    expect(sourceFileMatches(NODES, 'conf').map((n) => n.path)).toEqual(['anexos/conf.yml']);
    expect(sourceFileMatches(NODES, 'ducci')).toEqual([]);
    expect(sourceFileMatches(NODES, 'guías')).toEqual([]);
    expect(sourceFileMatches(NODES, '')).toEqual([]);
  });

  it('F-40 la ruta de un fichero es la fuente y sus carpetas', () => {
    expect(sourcePath(NODES, sourceNodeId(S, 'guías/img/flujo.png'))).toBe('docs / guías / img');
  });
});
