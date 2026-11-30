import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { api } from '../api';
import { NotePane } from './NotePane';
import { Tree } from './Tree';
import { MoveDialog } from './MoveDialog';
import { QuickSearch } from './QuickSearch';
import { SearchResults } from './SearchPanel';
import { useTabs } from '../stores/tabsStore';
import { useTree } from '../stores/treeStore';
import { useUi } from '../stores/uiStore';
import { useSources } from '../stores/sourcesStore';
import { useSearch } from '../stores/searchStore';
import { useDialogs } from '../stores/dialogStore';
import { useSourceImages } from '../markdown/sourceImages';
import { NO_FILTERS } from '../search';
import { removeSource } from '../actions';
import { sourceNodeId, type SourceNode } from '../sources';
import type { Note, TreeNode } from '../types';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    api: {
      tree: vi.fn(),
      tags: vi.fn(),
      search: vi.fn(),
      getNote: vi.fn(),
      saveNote: vi.fn(),
      putSession: vi.fn(),
      putSettings: vi.fn(),
      attachmentDataUrl: vi.fn(),
      sourceTree: vi.fn(),
      sourceImageDataUrl: vi.fn(),
      copySource: vi.fn(),
      revealSource: vi.fn(),
      removeSource: vi.fn(),
    },
  };
});

const mocked = vi.mocked(api);
const S = 's1';

const sourceNode = (path: string, kind: SourceNode['kind'], title?: string): SourceNode => {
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

const SOURCES: SourceNode[] = [
  sourceNode('', 'source'),
  sourceNode('guías', 'folder'),
  sourceNode('guías/Despliegue.md', 'md', 'Despliegue'),
  sourceNode('guías/otra.md', 'md', 'otra'),
  sourceNode('guías/flujo.png', 'file'),
  sourceNode('guías/conf.yml', 'file'),
];

const noteNode: TreeNode = { id: 'n1', parentId: null, position: 0, type: 'md', title: 'Mis notas', description: '', favorite: false, tags: [] };

const sourceNote = (path: string, kind: NonNullable<Note['source']>['kind'], content = '', size = 10): Note => ({
  id: sourceNodeId(S, path),
  parentId: sourceNodeId(S, 'guías'),
  position: 0,
  type: kind === 'md' ? 'md' : 'file',
  title: kind === 'md' ? path.split('/').pop()!.replace(/\.md$/, '') : path.split('/').pop()!,
  description: '',
  favorite: false,
  tags: [],
  content,
  version: 0,
  createdAt: '2026-11-30T08:00:00Z',
  updatedAt: '2026-11-30T08:00:00Z',
  source: { sourceId: S, path, kind, size },
});

const MD = '# Despliegue\n\n- [ ] paso uno\n\n[Siguiente](otra.md) ![Flujo](flujo.png)';

function Pane() {
  const tab = useTabs((s) => s.tabs.find((t) => t.id === s.activeId));
  return tab ? <NotePane tab={tab} /> : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.tags.mockResolvedValue([]);
  mocked.putSession.mockResolvedValue({ tabs: [] });
  mocked.putSettings.mockResolvedValue({});
  mocked.sourceTree.mockResolvedValue(SOURCES);
  mocked.sourceImageDataUrl.mockResolvedValue('data:image/png;base64,AA==');
  mocked.getNote.mockImplementation(async (id: string) => {
    if (id.endsWith('otra.md')) return sourceNote('guías/otra.md', 'md', '# Otra');
    return sourceNote('guías/Despliegue.md', 'md', MD);
  });
  useTree.setState({ nodes: [noteNode], loaded: true });
  useSources.setState({ nodes: SOURCES });
  useTabs.setState({ tabs: [], activeId: null, restored: true, shown: { left: null, right: null } });
  useUi.setState({ notices: [], collapsed: new Set(), sourcesExpanded: new Set() });
  useDialogs.setState({ current: null });
  useSourceImages.setState({ urls: {}, failed: {} });
  // El árbol está virtualizado: sin tamaño no pinta filas.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function openSource(note: Note) {
  await act(async () => {
    await useTabs.getState().open(note.id, { note });
  });
  render(<Pane />);
}

describe('F-10 a F-17 fuentes en el árbol', () => {
  it('F-10 F-13 la fuente va arriba, plegada, con la franja de solo lectura y su ruta en el título emergente', () => {
    render(<Tree />);
    const rows = screen.getAllByRole('treeitem');
    expect(rows.map((r) => r.textContent)).toEqual(['▸SRCdocs', '▸MDMis notas']);
    expect(rows[0].className).toContain('source-row');
    expect(rows[0].getAttribute('aria-readonly')).toBe('true');
    expect(rows[0].getAttribute('aria-expanded')).toBe('false');
    expect(within(rows[0]).getByText('docs').getAttribute('title')).toContain('/carpeta/docs');
    expect(rows[1].className).not.toContain('source-row');
  });

  it('F-13 F-20 clic en una carpeta la despliega y en un fichero lo abre en una pestaña', async () => {
    render(<Tree />);
    fireEvent.click(screen.getByText('docs'));
    fireEvent.click(screen.getByText('guías'));
    expect(useUi.getState().sourcesExpanded.has(sourceNodeId(S, 'guías'))).toBe(true);
    expect(screen.getAllByRole('treeitem').map((r) => r.textContent)).toContain('▸MDDespliegue');
    await act(async () => fireEvent.click(screen.getByText('Despliegue')));
    expect(mocked.getNote).toHaveBeenCalledWith(sourceNodeId(S, 'guías/Despliegue.md'));
    expect(useTabs.getState().tabs[0].preview).toBe(true);
  });

  it('F-13 «Contraer todo» también pliega las fuentes', () => {
    useUi.setState({ sourcesExpanded: new Set([sourceNodeId(S, '')]) });
    useUi.getState().collapseAll([]);
    expect(useUi.getState().sourcesExpanded.size).toBe(0);
  });

  it('F-16 el menú contextual solo ofrece lo que no modifica la fuente', () => {
    useUi.setState({ sourcesExpanded: new Set([sourceNodeId(S, ''), sourceNodeId(S, 'guías')]) });
    render(<Tree />);
    const menuOf = (text: string) => {
      fireEvent.contextMenu(screen.getByText(text));
      const items = screen.getAllByRole('menuitem').map((i) => i.firstChild?.textContent);
      fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' });
      return items;
    };
    expect(menuOf('docs')).toEqual(['Actualizar', 'Mostrar en carpeta', 'Quitar fuente']);
    expect(menuOf('guías')).toEqual(['Mostrar en carpeta']);
    expect(menuOf('Despliegue')).toEqual(['Crear copia en…', 'Mostrar en carpeta']);
    expect(menuOf('conf.yml')).toEqual(['Mostrar en carpeta']);
  });

  it('F-16 F2 y Supr no renombran ni eliminan un fichero de una fuente', () => {
    useUi.setState({ sourcesExpanded: new Set([sourceNodeId(S, ''), sourceNodeId(S, 'guías')]) });
    render(<Tree />);
    const row = screen.getByText('Despliegue').closest('[role="treeitem"]')!;
    fireEvent.keyDown(row, { key: 'F2' });
    fireEvent.keyDown(row, { key: 'Delete' });
    fireEvent.keyDown(row, { key: 'ArrowUp', altKey: true });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(useDialogs.getState().current).toBeNull();
  });

  it('F-15 F-17 una fuente que falta o es demasiado grande lo dice en su título emergente', () => {
    useSources.setState({ nodes: [{ ...SOURCES[0], missing: true, truncated: true }] });
    render(<Tree />);
    const row = screen.getAllByRole('treeitem')[0];
    expect(row.className).toContain('missing');
    const title = within(row).getByText('docs').getAttribute('title')!;
    expect(title).toContain('No se encuentra la carpeta');
    expect(title).toContain('20 000');
  });
});

describe('F-02 quitar una fuente', () => {
  it('F-02 pide confirmación, no toca la carpeta y cierra las pestañas de sus ficheros', async () => {
    mocked.removeSource.mockResolvedValue(undefined);
    await act(async () => {
      await useTabs.getState().open(sourceNodeId(S, 'guías/Despliegue.md'), { note: sourceNote('guías/Despliegue.md', 'md', MD) });
    });
    let done: Promise<void>;
    act(() => {
      done = removeSource(S);
    });
    expect(useDialogs.getState().current?.title).toBe('Quitar fuente');
    await act(async () => {
      useDialogs.getState().answer('remove');
      await done;
    });
    expect(mocked.removeSource).toHaveBeenCalledWith(S);
    expect(useTabs.getState().tabs).toEqual([]);
  });
});

describe('F-20 a F-25 fichero abierto', () => {
  it('F-24 la cabecera solo tiene Actualizar, Crear copia en… y Mostrar en carpeta, con la marca de solo lectura', async () => {
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    expect(screen.getByText('Solo lectura')).toBeTruthy();
    expect(screen.getByText('docs / guías')).toBeTruthy();
    for (const name of ['Actualizar', 'Crear copia en…', 'Mostrar en carpeta']) expect(screen.getByRole('button', { name })).toBeTruthy();
    for (const name of ['Editar', 'Guardar', 'Historial', 'Eliminar', 'Obsoleta', 'Importante', 'Marcar como favorita']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('F-21 no hay modo edición: Ctrl+E no hace nada', async () => {
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    const tab = useTabs.getState().tabs[0];
    await act(async () => useTabs.getState().toggleMode(tab.id));
    expect(useTabs.getState().tabs[0].mode).toBe('view');
  });

  it('F-21 se ve como Markdown y sus casillas de tareas no se marcan', async () => {
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    // El título del fichero y el de su contenido.
    expect(screen.getAllByRole('heading', { name: 'Despliegue', level: 1 })).toHaveLength(2);
    fireEvent.click(screen.getByRole('checkbox', { name: 'paso uno' }));
    expect(mocked.saveNote).not.toHaveBeenCalled();
    expect(useTabs.getState().tabs[0].content).toBe(MD);
  });

  it('F-22 un enlace relativo abre el fichero en LiteDD y una imagen relativa se carga de la fuente', async () => {
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    await act(async () => {});
    expect(mocked.sourceImageDataUrl).toHaveBeenCalledWith(S, 'guías/flujo.png');
    expect((screen.getByAltText('Flujo') as HTMLImageElement).getAttribute('src')).toBe('data:image/png;base64,AA==');
    await act(async () => fireEvent.click(screen.getByText('Siguiente')));
    expect(mocked.getNote).toHaveBeenCalledWith(sourceNodeId(S, 'guías/otra.md'));
  });

  it('F-23 un fichero de texto se ve como texto plano y otro solo con sus datos', async () => {
    await openSource(sourceNote('guías/conf.yml', 'text', 'clave: valor'));
    expect(screen.getByText('clave: valor').tagName).toBe('PRE');
    expect(screen.queryByRole('button', { name: 'Crear copia en…' })).toBeNull();
    await act(async () => {
      await useTabs.getState().open(sourceNodeId(S, 'guías/datos.bin'), { note: sourceNote('guías/datos.bin', 'binary', '', 2048), newTab: true });
    });
    expect(screen.getByText('2,0 KB')).toBeTruthy();
    expect(screen.getAllByText('datos.bin').map((e) => e.tagName)).toEqual(['H1', 'DD']);
  });

  it('F-23 una imagen se ve como imagen', async () => {
    await openSource(sourceNote('guías/flujo.png', 'image'));
    await act(async () => {});
    expect((screen.getByAltText('flujo.png') as HTMLImageElement).getAttribute('src')).toBe('data:image/png;base64,AA==');
  });

  it('F-25 si el fichero ya no existe al actualizar, se avisa y se cierra la pestaña', async () => {
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    mocked.getNote.mockRejectedValue(new Error('El fichero no existe o no está en la fuente'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Actualizar' })));
    expect(useTabs.getState().tabs).toEqual([]);
    expect(useUi.getState().notices.map((n) => n.text)).toContain('El fichero no existe o no está en la fuente');
  });

  it('F-30 «Crear copia en…» elige el destino y abre la nota nueva', async () => {
    const copy: Note = { ...noteNode, id: 'copia', title: 'Despliegue', content: MD, version: 1, createdAt: '', updatedAt: '' };
    mocked.copySource.mockResolvedValue(copy);
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    fireEvent.click(screen.getByRole('button', { name: 'Crear copia en…' }));
    expect(screen.getByRole('heading', { name: 'Crear copia de «Despliegue» en…' })).toBeTruthy();
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Raíz', 'Mis notas']);
    await act(async () => fireEvent.click(screen.getByRole('option', { name: 'Mis notas' })));
    expect(mocked.copySource).toHaveBeenCalledWith(S, 'guías/Despliegue.md', 'n1');
    expect(useTree.getState().nodes.map((n) => n.id)).toContain('copia');
    expect(useTabs.getState().tabs.find((t) => t.id === useTabs.getState().activeId)?.noteId).toBe('copia');
  });

  it('F-31 «Mostrar en carpeta» pide al servidor que abra el gestor de ficheros', async () => {
    mocked.revealSource.mockResolvedValue(undefined);
    await openSource(sourceNote('guías/Despliegue.md', 'md', MD));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mostrar en carpeta' })));
    expect(mocked.revealSource).toHaveBeenCalledWith(S, 'guías/Despliegue.md');
  });
});

describe('F-40 F-41 búsqueda', () => {
  it('F-40 la búsqueda rápida encuentra ficheros de las fuentes por su nombre', () => {
    useUi.setState({ quickSearchQuery: 'despl' });
    render(<QuickSearch />);
    const option = screen.getByRole('option', { name: /Despliegue/ });
    expect(option.textContent).toContain('docs / guías');
    expect(option.className).toContain('source-option');
  });

  it('F-40 la búsqueda del panel los muestra antes de las notas y no con filtros', () => {
    useSearch.setState({ query: 'despl', filters: NO_FILTERS, results: [], loading: false, error: null });
    const { unmount } = render(<SearchResults />);
    expect(screen.getByRole('button', { name: /Despliegue/ }).className).toContain('source-hit');
    unmount();
    useSearch.setState({ filters: { ...NO_FILTERS, favorite: true } });
    render(<SearchResults />);
    expect(screen.queryByRole('button', { name: /Despliegue/ })).toBeNull();
  });

  it('F-41 «Mover a…» no ofrece las fuentes', () => {
    useTree.setState({ nodes: [noteNode, { ...noteNode, id: 'n2', title: 'Otra nota', position: 1 }] });
    render(<MoveDialog noteId="n2" onClose={() => {}} />);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Raíz', 'Mis notas']);
  });
});
