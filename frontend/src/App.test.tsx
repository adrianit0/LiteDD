import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from './App';
import { openFromOutside } from './actions';
import { api, ApiError, DEFAULT_CONFIG } from './api';
import { useTabs } from './stores/tabsStore';
import { useTree } from './stores/treeStore';
import { useUi } from './stores/uiStore';
import { useHttpProfile } from './stores/httpProfileStore';
import type { Note } from './types';

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>();
  return {
    ...actual,
    api: {
      getNote: vi.fn(),
      saveNote: vi.fn(),
      tree: vi.fn(),
      createNote: vi.fn(),
      getSettings: vi.fn(),
      putSettings: vi.fn(),
      getSession: vi.fn(),
      putSession: vi.fn(),
      connectionStatus: vi.fn(),
      analyze: vi.fn(),
      tags: vi.fn(),
      httpCredentials: vi.fn().mockResolvedValue({ passwords: { local: false }, hasConfirmKey: false }),
      getConnection: vi.fn().mockResolvedValue({ configured: false, host: '127.0.0.1', port: 3306, user: '', schema: '', extraParams: '', hasPassword: false }),
      httpProfile: vi.fn(),
      setHttpProfile: vi.fn(),
      duplicateNote: vi.fn(),
      setObsolete: vi.fn(),
      setImportant: vi.fn(),
      openLink: vi.fn(),
      sourceTree: vi.fn(),
      pickSource: vi.fn(),
    },
  };
});

// La presencia tiene sus propias pruebas (presence.test.ts).
vi.mock('./presence', () => ({ startPresence: () => () => {} }));

const mocked = vi.mocked(api);

const created: Note = {
  id: 'nuevo',
  parentId: null,
  position: 0,
  type: 'md',
  title: 'Sin título',
  description: '',
  content: '',
  favorite: false,
  tags: [],
  version: 1,
  createdAt: '2026-10-04T08:00:00Z',
  updatedAt: '2026-10-04T08:00:00Z',
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mocked.tree.mockResolvedValue([]);
  mocked.sourceTree.mockResolvedValue([]);
  mocked.getSettings.mockResolvedValue({});
  mocked.putSettings.mockResolvedValue({});
  mocked.createNote.mockResolvedValue(created);
  mocked.getSession.mockResolvedValue({ tabs: [] });
  mocked.analyze.mockResolvedValue({ variables: [], kind: 'query', forbiddenClause: null, errors: [], lastValues: {} });
  mocked.connectionStatus.mockResolvedValue({ state: 'not_configured', user: null, host: null, port: null, schema: null, message: null });
  mocked.putSession.mockResolvedValue({ tabs: [] });
  mocked.httpProfile.mockResolvedValue({ active: 'local' });
  useTabs.setState({ tabs: [], activeId: null, restored: false });
  useTree.setState({ nodes: [] });
  useUi.setState({ sidebarVisible: true });
  useHttpProfile.setState({ active: 'local' });
});

describe('U-12 selector de perfil de las notas HTTP', () => {
  it('U-12 H-62 sin la casilla de preproducción no aparece', async () => {
    render(<App />);
    await act(async () => {});
    expect(screen.queryByRole('combobox', { name: 'Destino de las notas HTTP' })).toBeNull();
  });

  it('U-12 H-63 aparece a la izquierda de «Ajustes», elige el perfil activo y avisa fuera de Local', async () => {
    const pre1 = { id: 'pre1', name: 'PRE1', baseUrl: 'https://pre1.litedd-demo.test/demo/', user: '', requireKey: true, requireCa: true };
    const http = { ...DEFAULT_CONFIG.http, preproduction: true, profiles: [...DEFAULT_CONFIG.http.profiles, pre1] };
    mocked.getSettings.mockResolvedValue({ config: { ...DEFAULT_CONFIG, http } });
    mocked.setHttpProfile.mockResolvedValue({ active: 'pre1' });
    render(<App />);
    const select = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'Destino de las notas HTTP' });
    expect([...select.options].map((o) => o.textContent)).toEqual(['Local', 'PRE1']);
    const settings = screen.getByRole('button', { name: 'Ajustes' });
    expect(select.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(select.value).toBe('local');
    expect(select.className).not.toContain('profile-preproduction');

    await act(async () => {
      fireEvent.change(select, { target: { value: 'pre1' } });
    });
    expect(mocked.setHttpProfile).toHaveBeenCalledWith('pre1');
    expect(select.value).toBe('pre1');
    // Propuesta A de ADR-0028: color de aviso fuera de Local.
    expect(select.className).toContain('profile-preproduction');
  });
});

describe('U-14 logotipo', () => {
  it('U-14 la barra superior muestra el logotipo en lugar del nombre', async () => {
    render(<App />);
    await act(async () => {});
    const banner = within(screen.getByRole('banner'));
    expect(banner.getByRole('img', { name: 'LiteDD' }).getAttribute('src')).toBe('/litedd-logo.svg');
    expect(banner.queryByText('LiteDD')).toBeNull();
  });
});

describe('App', () => {
  it('muestra la pantalla vacía «LiteDD» con el panel de notas', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'LiteDD' })).toBeTruthy();
    expect(screen.getByText('No hay ninguna nota abierta.')).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Panel de notas' })).toBeTruthy();
    // C-09, ADR-0030: la barra superior no muestra la conexión; está en «Ajustes → Conexión».
    await act(async () => {});
    expect(screen.queryByText(/Sin conexión configurada/)).toBeNull();
  });

  it('N-05 B-01 W-01 el botón «+ Nuevo» abre un menú flotante con los tipos de nota y «Desde cURL…»', async () => {
    render(<App />);
    await act(async () => {});
    const button = screen.getByRole('button', { name: '+ Nuevo' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('menuitem').map((i) => i.firstChild?.textContent)).toEqual([
      'Nota Markdown',
      'Nota SQL',
      'Nota HTTP',
      'Desde cURL…',
      'Nota MyBatis',
      'Nota Pizarra',
      'Nota Workflow',
      'Añadir fuente…',
    ]);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(mocked.createNote).not.toHaveBeenCalled();
  });

  it('F-01 «Añadir fuente…» va separado al final de «+ Nuevo», abre el selector del servidor y lee las fuentes', async () => {
    mocked.pickSource.mockResolvedValue({ id: 's1', path: '/carpeta/docs', name: 'docs' });
    render(<App />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo' }));
    const item = screen.getByRole('menuitem', { name: 'Añadir fuente…' });
    expect(item.previousElementSibling?.getAttribute('role')).toBe('separator');
    mocked.sourceTree.mockClear();
    await act(async () => fireEvent.click(item));
    expect(mocked.pickSource).toHaveBeenCalledWith();
    expect(mocked.sourceTree).toHaveBeenCalled();
    expect(await screen.findByText('Fuente «docs» añadida')).toBeTruthy();
  });

  it('F-01 cancelar el selector no cambia nada', async () => {
    mocked.pickSource.mockResolvedValue(null);
    render(<App />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo' }));
    mocked.sourceTree.mockClear();
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Añadir fuente…' })));
    expect(mocked.sourceTree).not.toHaveBeenCalled();
  });

  it('F-14 las fuentes se leen al arrancar y cada vez que la ventana recupera el foco', async () => {
    render(<App />);
    await act(async () => {});
    expect(mocked.sourceTree).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(mocked.sourceTree).toHaveBeenCalledTimes(2);
  });

  it('N-05 N-06 «Nuevo → Nota Markdown» crea en la raíz y abre en edición con el título seleccionado', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Nota Markdown/ }));
    const input = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Título' });
    expect(mocked.createNote).toHaveBeenCalledWith(null, 'md');
    expect(input.value).toBe('Sin título');
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Sin título'.length]);
    // N-20, B-40, N-103, K-21: en edición aparece la barra de formato con todos sus botones, también «Pizarra», «Ticket de Jira» y «Marcador».
    expect(screen.getByRole('toolbar', { name: 'Formato' }).querySelectorAll('button')).toHaveLength(20);
    expect(screen.getByRole('button', { name: 'Pizarra' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ticket de Jira' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Marcador' })).toBeTruthy();
  });

  it('N-05 Alt+Mayús+N crea una nota SQL', async () => {
    mocked.createNote.mockResolvedValue({ ...created, type: 'sql' });
    render(<App />);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'N', altKey: true, shiftKey: true });
    });
    expect(mocked.createNote).toHaveBeenCalledWith(null, 'sql');
  });

  it('H-75 H-77 «Nuevo → Desde cURL…» crea la nota HTTP rellena, la abre y avisa de lo descartado', async () => {
    const httpNote = { ...created, type: 'http' as const };
    mocked.createNote.mockResolvedValue(httpNote);
    mocked.saveNote.mockImplementation(async (id, title, content, baseVersion) => ({ ...httpNote, id, title, content, version: baseVersion + 1 }));
    (api as unknown as { appVersion: () => Promise<string> }).appVersion = () => Promise.resolve('0.1.0');
    render(<App />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Desde cURL…' }));
    const dialog = screen.getByRole('dialog', { name: 'Nota HTTP desde cURL' });
    const text = within(dialog).getByRole('textbox', { name: 'Comando cURL' });
    expect(document.activeElement).toBe(text);

    // Un texto que no es cURL no crea nada y dice por qué.
    fireEvent.change(text, { target: { value: 'wget http://127.0.0.1/' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Crear' }));
    });
    expect(within(dialog).getByRole('alert').textContent).toContain('debe empezar por curl');
    expect(mocked.createNote).not.toHaveBeenCalled();

    fireEvent.change(text, {
      target: { value: `curl 'http://127.0.0.1:8080/x/tasks?page=2' -H 'cookie: a=1' -H 'x-csrf-token: t' --data-raw '{"name":"renovación"}'` },
    });
    await act(async () => {
      fireEvent.keyDown(text, { key: 'Enter', ctrlKey: true });
    });
    expect(mocked.createNote).toHaveBeenCalledWith(null, 'http');
    const [, title, content] = mocked.saveNote.mock.calls[0];
    expect(title).toBe('POST /x/tasks');
    expect(JSON.parse(content)).toMatchObject({ method: 'POST', endpoint: '/x/tasks', body: { mode: 'raw', raw: '{"name":"renovación"}' } });
    expect(screen.queryByRole('dialog', { name: 'Nota HTTP desde cURL' })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Endpoint').value).toBe('/x/tasks');
    expect(screen.getByText(/Descartado: cookie, x-csrf-token\./)).toBeTruthy();
    expect(screen.getByText(/se usa solo la ruta/)).toBeTruthy();
  });

  it('N-05 H-01 «Nuevo → Nota HTTP» crea una nota HTTP sin modos; Ctrl+E no hace nada y Ctrl+Intro la envía', async () => {
    const httpNote = { ...created, type: 'http' as const, content: '{"endpoint":"/x","login":"none"}' };
    mocked.createNote.mockResolvedValue(httpNote);
    mocked.saveNote.mockResolvedValue(httpNote);
    const execute = vi.fn().mockResolvedValue({ phase: 'request', error: { code: 'connection_refused', message: 'Error: connect ECONNREFUSED 127.0.0.1:8080' } });
    (api as unknown as { httpExecute: typeof execute }).httpExecute = execute;
    (api as unknown as { appVersion: () => Promise<string> }).appVersion = () => Promise.resolve('0.1.0');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Nota HTTP' }));
    });
    expect(mocked.createNote).toHaveBeenCalledWith(null, 'http');
    expect(screen.getByLabelText('Endpoint')).toBeTruthy();
    const mode = useTabs.getState().tabs[0].mode;
    await act(async () => {
      fireEvent.keyDown(window, { key: 'e', ctrlKey: true });
    });
    expect(useTabs.getState().tabs[0].mode).toBe(mode);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    });
    expect(execute).toHaveBeenCalledWith('nuevo', 1, expect.any(String), 'local', undefined);
    expect(screen.getByRole('alert').textContent).toBe('Error: connect ECONNREFUSED 127.0.0.1:8080');
  });

  it('N-01 N-03 el árbol muestra las notas y un clic abre la nota', async () => {
    mocked.tree.mockResolvedValue([{ ...created, id: 'a', title: 'Libros', type: 'sql' }]);
    mocked.getNote.mockResolvedValue({ ...created, id: 'a', title: 'Libros', type: 'sql', content: 'SELECT 1' });
    // jsdom no calcula tamaños: el árbol virtualizado necesita un contenedor con altura.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const row = await screen.findByRole('treeitem', { name: /Libros/ });
    expect(row.querySelector('[aria-label="SQL"]')).toBeTruthy();
    await act(async () => {
      fireEvent.click(row);
    });
    expect(mocked.getNote).toHaveBeenCalledWith('a');
    // U-06: una nota SQL en consulta muestra su vista ejecutable; Q-40: sin ejecutar.
    expect(await screen.findByRole('button', { name: 'Ejecutar' })).toBeTruthy();
    expect(mocked.analyze).toHaveBeenCalledWith('SELECT 1', 'a');
  });

  it('N-104 plegar o desplegar una nota no desplaza el árbol hasta la nota activa', async () => {
    mocked.tree.mockResolvedValue([
      { ...created, id: 'a', title: 'Arriba' },
      { ...created, id: 'd', position: 1, title: 'Abajo' },
      { ...created, id: 'e', parentId: 'd', title: 'Hija' },
    ]);
    mocked.getNote.mockResolvedValue({ ...created, id: 'a', title: 'Arriba', content: 'texto' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    const scrollTo = vi.fn();
    const original = Element.prototype.scrollTo;
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
    onTestFinished(() => {
      Element.prototype.scrollTo = original;
    });
    render(<App />);
    const top = await screen.findByRole('treeitem', { name: /Arriba/ });
    await act(async () => {
      fireEvent.click(top);
      await new Promise((r) => requestAnimationFrame(r));
    });
    const bottom = screen.getByRole('treeitem', { name: /Abajo/ });
    scrollTo.mockClear();
    for (const label of ['Plegar', 'Desplegar']) {
      await act(async () => {
        fireEvent.click(within(bottom).getByRole('button', { name: label }));
        await new Promise((r) => requestAnimationFrame(r));
      });
    }
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('N-09 «Contraer todo» pliega las notas con hijas y «Localizar nota abierta» despliega sus madres y la enfoca', async () => {
    mocked.tree.mockResolvedValue([
      { ...created, id: 'a', title: 'Raíz' },
      { ...created, id: 'b', parentId: 'a', title: 'Capítulo' },
      { ...created, id: 'c', parentId: 'b', title: 'Página' },
      { ...created, id: 'd', position: 1, title: 'Otra' },
    ]);
    mocked.getNote.mockResolvedValue({ ...created, id: 'c', parentId: 'b', title: 'Página', content: 'texto' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    await screen.findByRole('treeitem', { name: /Página/ });
    const locate = screen.getByRole<HTMLButtonElement>('button', { name: 'Localizar nota abierta' });
    expect(locate.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Contraer todo' }));
    expect([...useUi.getState().collapsed].sort()).toEqual(['a', 'b']);
    expect(screen.getAllByRole('treeitem').map((r) => r.querySelector('.tree-title')?.textContent)).toEqual(['Raíz', 'Otra']);

    await act(async () => {
      await useTabs.getState().open('c');
    });
    expect(locate.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(locate);
      await new Promise((r) => requestAnimationFrame(r));
    });
    expect(useUi.getState().collapsed.size).toBe(0);
    const row = screen.getByRole('treeitem', { name: /Página/ });
    expect(row.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(row);
  });

  it('N-40 el guardado que cambia el título en el árbol no quita el foco al campo que se está editando', async () => {
    mocked.tree.mockResolvedValue([{ ...created, id: 'a', title: 'Libros' }]);
    mocked.getNote.mockResolvedValue({ ...created, id: 'a', title: 'Libros', content: 'texto' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const row = await screen.findByRole('treeitem', { name: /Libros/ });
    await act(async () => {
      fireEvent.click(row);
    });
    mocked.tags.mockResolvedValue([]);
    const field = await screen.findByLabelText<HTMLInputElement>('Añadir etiqueta');
    field.focus();
    await act(async () => {
      useTree.getState().applyNote({ id: 'a', title: 'Libros nuevos' });
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect(document.activeElement).toBe(field);
  });

  it('N-46 con el guardado manual hay botón «Guardar» y cerrar la ventana con cambios pide confirmación', async () => {
    mocked.saveNote.mockImplementation(async (id, title, content, baseVersion) => ({ ...created, id, title, content, version: baseVersion + 1 }));
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('a', { note: { ...created, id: 'a', title: 'Libros' } });
    });
    // Después de la carga inicial, que aplica los ajustes del servidor.
    act(() => useUi.setState({ config: { ...DEFAULT_CONFIG, autosave: false } }));
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar' });
    expect(save.disabled).toBe(true);

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    act(() => useTabs.getState().edit(useTabs.getState().activeId!, { content: 'cambio' }));
    expect(save.disabled).toBe(false);
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    await act(async () => {
      fireEvent.click(save);
    });
    expect(mocked.saveNote).toHaveBeenCalledWith('a', 'Libros', 'cambio', 1);
    useUi.setState({ config: DEFAULT_CONFIG });
  });

  it('N-40 con el guardado automático no hay botón «Guardar»', async () => {
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('a', { note: { ...created, id: 'a', title: 'Libros' } });
    });
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });

  it('N-07 P-14 el árbol muestra la descripción; un clic abre en cursiva y el doble clic la fija', async () => {
    mocked.tree.mockResolvedValue([
      { ...created, id: 'a', title: 'Libros', description: 'Préstamos y devoluciones' },
      { ...created, id: 'b', title: 'Autores', position: 1 },
    ]);
    mocked.getNote.mockImplementation(async (id) =>
      id === 'a' ? { ...created, id: 'a', title: 'Libros', description: 'Préstamos y devoluciones' } : { ...created, id, title: 'Autores' },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const row = await screen.findByRole('treeitem', { name: /Libros/ });
    expect(row.querySelector('.tree-description')?.textContent).toBe('Préstamos y devoluciones');
    expect(row.classList.contains('described')).toBe(true);

    await act(async () => {
      fireEvent.click(row);
    });
    expect(screen.getByRole('tab', { name: /Libros/ }).classList.contains('preview')).toBe(true);
    // N-07: en consulta la descripción se ve bajo el título.
    expect(screen.getByText('Préstamos y devoluciones', { selector: '.note-description' })).toBeTruthy();

    // Otra nota sustituye a la provisional.
    await act(async () => {
      fireEvent.click(screen.getByRole('treeitem', { name: /Autores/ }));
    });
    expect(screen.queryByRole('tab', { name: /Libros/ })).toBeNull();
    const tab = screen.getByRole('tab', { name: /Autores/ });
    expect(tab.classList.contains('preview')).toBe(true);
    fireEvent.doubleClick(tab);
    expect(screen.getByRole('tab', { name: /Autores/ }).classList.contains('preview')).toBe(false);

    // Doble clic en el árbol fija la pestaña de esa nota.
    const libros = screen.getByRole('treeitem', { name: /Libros/ });
    await act(async () => {
      fireEvent.click(libros);
    });
    fireEvent.doubleClick(libros);
    expect(screen.getByRole('tab', { name: /Libros/ }).classList.contains('preview')).toBe(false);
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });

  it('N-07 en edición la descripción va entre el título y las etiquetas y se puede cambiar', async () => {
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('a', { note: { ...created, id: 'a', title: 'Libros', description: 'Antes' } });
    });
    await act(async () => {
      await useTabs.getState().toggleMode(useTabs.getState().activeId!);
    });
    const input = screen.getByLabelText<HTMLInputElement>('Descripción');
    expect(input.value).toBe('Antes');
    expect(input.maxLength).toBe(200);
    const title = screen.getByLabelText('Título');
    const tags = screen.getByLabelText('Añadir etiqueta');
    expect(title.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(input.compareDocumentPosition(tags) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(input, { target: { value: 'Después' } });
    expect(useTabs.getState().tabs[0].description).toBe('Después');
    expect(useTabs.getState().tabs[0].status).toBe('pending');
  });

  it('N-04 N-08 el menú contextual del árbol ofrece «Duplicar» y abre la copia', async () => {
    mocked.tree.mockResolvedValue([{ ...created, id: 'a', title: 'Libros' }]);
    mocked.duplicateNote.mockResolvedValue({ ...created, id: 'a2', title: 'Libros (2)' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const row = await screen.findByRole('treeitem', { name: /Libros/ });
    fireEvent.contextMenu(row);
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent);
    expect(items.indexOf('Duplicar')).toBe(items.findIndex((t) => t?.startsWith('Renombrar')) + 1);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicar' }));
    });
    expect(mocked.duplicateNote).toHaveBeenCalledWith('a');
    expect(screen.getByRole('tab', { name: /Libros \(2\)/ })).toBeTruthy();
  });

  it('N-04 «Nuevo» del menú contextual despliega a la derecha los tipos y crea la nota como hija', async () => {
    mocked.tree.mockResolvedValue([{ ...created, id: 'a', title: 'Libros' }]);
    mocked.createNote.mockResolvedValue({ ...created, id: 'b', type: 'sql', parentId: 'a' });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    fireEvent.contextMenu(await screen.findByRole('treeitem', { name: /Libros/ }));
    const labels = screen.getAllByRole('menuitem').map((i) => i.firstChild?.textContent);
    expect(labels[0]).toBe('Nuevo');
    expect(labels.some((l) => l?.startsWith('Nueva nota') || l?.startsWith('Nota '))).toBe(false);
    const nuevo = screen.getByRole('menuitem', { name: /^Nuevo/ });
    // Flecha derecha abre el submenú y flecha izquierda vuelve a «Nuevo».
    nuevo.focus();
    fireEvent.keyDown(nuevo, { key: 'ArrowRight' });
    const submenu = screen.getByRole('menu', { name: 'Nuevo' });
    expect(within(submenu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Nota Markdown', 'Nota SQL', 'Nota HTTP', 'Desde cURL…', 'Nota MyBatis', 'Nota Pizarra', 'Nota Workflow']);
    fireEvent.keyDown(within(submenu).getAllByRole('menuitem')[0], { key: 'ArrowLeft' });
    expect(screen.queryByRole('menu', { name: 'Nuevo' })).toBeNull();
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.mouseEnter(nuevo.parentElement!);
    await act(async () => {
      fireEvent.click(within(screen.getByRole('menu', { name: 'Nuevo' })).getByRole('menuitem', { name: 'Nota SQL' }));
    });
    expect(mocked.createNote).toHaveBeenCalledWith('a', 'sql');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('U-01 Alt+B oculta y muestra el panel izquierdo', async () => {
    render(<App />);
    await act(async () => {});
    await act(async () => {
      fireEvent.keyDown(window, { key: 'b', altKey: true });
    });
    expect(screen.queryByRole('complementary', { name: 'Panel de notas' })).toBeNull();
    await act(async () => {
      fireEvent.keyDown(window, { key: 'b', altKey: true });
    });
    expect(screen.getByRole('complementary', { name: 'Panel de notas' })).toBeTruthy();
  });

  it('N-11 N-32 en consulta se ve el Markdown y un enlace a nota la abre', async () => {
    mocked.getNote.mockResolvedValue({ ...created, id: 'destino', title: 'Destino', content: 'texto destino' });
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('origen', {
        note: { ...created, id: 'origen', title: 'Origen', content: '# Hola\n\n[ir](litedd://note/destino)' },
      });
    });
    expect(screen.getByRole('heading', { name: 'Hola' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'ir' }));
    });
    expect(mocked.getNote).toHaveBeenCalledWith('destino');
    expect(await screen.findByText('texto destino')).toBeTruthy();
    expect(useTabs.getState().tabs.map((t) => t.noteId)).toEqual(['origen', 'destino']);

    // P-03: clic central sobre el enlace abre otra pestaña aunque la nota ya esté abierta.
    await act(async () => {
      useTabs.getState().activate(useTabs.getState().tabs[0].id);
    });
    await act(async () => {
      fireEvent(screen.getByRole('link', { name: 'ir' }), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    });
    expect(useTabs.getState().tabs.map((t) => t.noteId)).toEqual(['origen', 'destino', 'destino']);
  });

  it('N-101 un enlace cajonsastre:// se abre fuera de LiteDD, con clic y con clic central', async () => {
    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);
    mocked.openLink.mockResolvedValue({ opened: true });
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('app', {
        note: { ...created, id: 'app', title: 'App', content: '[PA-7](cajonsastre://jira/ticket/PA-7) y cajonsastre://jira/board/12' },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'PA-7' }));
    });
    expect(mocked.openLink).toHaveBeenLastCalledWith('cajonsastre://jira/ticket/PA-7');
    await act(async () => {
      fireEvent(screen.getByRole('link', { name: 'cajonsastre://jira/board/12' }), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    });
    expect(mocked.openLink).toHaveBeenLastCalledWith('cajonsastre://jira/board/12');
    expect(windowOpen).not.toHaveBeenCalled();
    expect(useTabs.getState().tabs.map((t) => t.noteId)).toEqual(['app']);
  });

  it('N-32 un enlace externo se abre en el Chrome habitual, no en la ventana de LiteDD', async () => {
    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);
    mocked.openLink.mockResolvedValue({ opened: true });
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('web', {
        note: { ...created, id: 'web', title: 'Web', content: '[web](https://example.org/a) y [correo](mailto:demo@example.org)' },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'web' }));
    });
    expect(mocked.openLink).toHaveBeenLastCalledWith('https://example.org/a');
    // El clic central tampoco abre la página en la aplicación.
    await act(async () => {
      fireEvent(screen.getByRole('link', { name: 'correo' }), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    });
    expect(mocked.openLink).toHaveBeenLastCalledWith('mailto:demo@example.org');
    expect(windowOpen).not.toHaveBeenCalled();
    expect(useTabs.getState().tabs.map((t) => t.noteId)).toEqual(['web']);

    mocked.openLink.mockRejectedValue(new ApiError(500, 'open_failed', 'No se pudo abrir el enlace', null));
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'web' }));
    });
    const notice = useUi.getState().notices.find((n) => n.text === 'No se pudo abrir el enlace');
    expect(notice?.kind).toBe('error');
    act(() => useUi.getState().dismiss(notice!.id));
  });

  it('P-01 P-12 la barra muestra icono, título, estado y cierre; sin pestañas vuelve la pantalla vacía', async () => {
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('a', { note: { ...created, id: 'a', title: 'Libros', type: 'sql' } });
    });
    const tab = screen.getByRole('tab', { name: /Libros/ });
    expect(tab.querySelector('[aria-label="SQL"]')).toBeTruthy();
    expect(tab.querySelector('[aria-label="Guardado"]')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar Libros' }));
    });
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText('No hay ninguna nota abierta.')).toBeTruthy();
  });

  it('P-10 un menú lista todas las pestañas y activa la elegida', async () => {
    render(<App />);
    await act(async () => {
      for (const t of ['Uno', 'Dos', 'Tres']) await useTabs.getState().open(t, { note: { ...created, id: t, title: t } });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Todas las pestañas' }));
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Uno', 'Dos', 'Tres']);
    await act(async () => {
      fireEvent.click(items[0]);
    });
    expect(useTabs.getState().tabs.find((t) => t.id === useTabs.getState().activeId)?.noteId).toBe('Uno');
  });

  it('P-04 clic central sobre una pestaña la cierra', async () => {
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('a', { note: { ...created, id: 'a', title: 'Libros' } });
    });
    await act(async () => {
      fireEvent(screen.getByRole('tab', { name: /Libros/ }), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    });
    expect(useTabs.getState().tabs).toHaveLength(0);
  });

  it('N-52 el botón «Papelera» muestra la papelera en el panel y «Volver al árbol» la cierra', async () => {
    const trash = vi.fn().mockResolvedValue([{ id: 'x', parentId: null, type: 'md', title: 'Vieja', deletedAt: '2026-10-04T08:00:00Z' }]);
    (api as unknown as { trash: typeof trash }).trash = trash;
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Papelera/ }));
    expect(await screen.findByText('Vieja')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Vaciar la papelera' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Volver al árbol' }));
    expect(screen.getByRole('button', { name: '+ Nuevo' })).toBeTruthy();
  });

  it('U-10 U-11 el botón ⚙ abre «Ajustes» y sin contacto aparece la banda', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
    expect(screen.getByRole('dialog', { name: 'Ajustes' })).toBeTruthy();
    act(() => useUi.getState().setContactLost(true));
    expect(screen.getByRole('alert').textContent).toContain('Sin contacto con LiteDD');
    act(() => useUi.getState().setContactLost(false));
    expect(screen.queryByText(/Sin contacto con LiteDD/)).toBeNull();
  });

  it('U-11 sin contacto, el guardado fallido no lanza avisos y el texto sigue en la pestaña', async () => {
    mocked.saveNote.mockRejectedValueOnce(new ApiError(0, 'network', 'No hay contacto con el servidor', null));
    await act(async () => {
      await useTabs.getState().open('a', { note: { ...created, id: 'a' } });
    });
    const id = useTabs.getState().activeId!;
    useTabs.getState().edit(id, { content: 'texto sin guardar' });
    await act(async () => {
      await useTabs.getState().saveNow(id);
    });
    const tab = useTabs.getState().tabs[0];
    expect(tab.status).toBe('error');
    expect(tab.content).toBe('texto sin guardar');
    expect(useUi.getState().notices.filter((n) => n.kind === 'error')).toHaveLength(0);
  });
});

describe('N-94 a N-96 abrir LiteDD desde fuera (ADR-0045)', () => {
  const nodes = [
    { ...created, id: 'a', title: 'Plan de pruebas' },
    { ...created, id: 'b', title: 'Índice', position: 1 },
    { ...created, id: 'c', title: 'Notas', position: 2 },
    { ...created, id: 'd', title: 'notas', position: 3 },
  ];

  beforeEach(() => {
    mocked.tree.mockResolvedValue(nodes);
    mocked.getNote.mockImplementation(async (id: string) => ({ ...nodes.find((n) => n.id === id)! }));
    useTree.setState({ nodes: [], loaded: false });
    useUi.setState({ quickSearchOpen: false, quickSearchQuery: '', notices: [] });
  });

  it('N-94 «Copiar enlace» del menú contextual del árbol copia litedd://note/<id>', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    fireEvent.contextMenu(await screen.findByRole('treeitem', { name: /Plan de pruebas/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Copiar enlace' }));
    });
    expect(writeText).toHaveBeenCalledWith('litedd://note/a');
    expect(useUi.getState().notices.at(-1)?.text).toBe('Enlace copiado');
  });

  it('N-95 un enlace abre la nota cuando ya están el árbol y las pestañas restauradas', async () => {
    // Llega antes de que la ventana termine de cargar, como al arrancar desde un enlace.
    const opening = openFromOutside({ noteId: 'a', title: null });
    render(<App />);
    await act(async () => {
      await opening;
    });
    expect(screen.getByRole('tab', { name: /Plan de pruebas/ })).toBeTruthy();
    expect(useTabs.getState().tabs).toHaveLength(1);
  });

  it('N-95 un enlace a una nota que no existe o está en la papelera avisa', async () => {
    render(<App />);
    await act(async () => {
      await openFromOutside({ noteId: 'borrada' });
    });
    expect(useTabs.getState().tabs).toHaveLength(0);
    expect(useUi.getState().notices.at(-1)).toMatchObject({ text: 'La nota del enlace no existe o está en la papelera', kind: 'error' });
  });

  it('N-96 un título abre la única nota que se llama así, sin distinguir mayúsculas ni acentos', async () => {
    render(<App />);
    await act(async () => {
      await openFromOutside({ title: '  indice ' });
    });
    expect(screen.getByRole('tab', { name: /Índice/ })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Búsqueda rápida' })).toBeNull();
  });

  it('N-96 con varias notas o ninguna abre la búsqueda rápida con el título', async () => {
    render(<App />);
    await act(async () => {
      await openFromOutside({ title: 'Notas' });
    });
    const dialog = within(screen.getByRole('dialog', { name: 'Búsqueda rápida' }));
    expect(dialog.getByRole<HTMLInputElement>('combobox', { name: 'Título de la nota' }).value).toBe('Notas');
    expect(dialog.getAllByRole('option').map((o) => o.textContent).sort()).toEqual(['MD Notas', 'MD notas']);
    expect(useTabs.getState().tabs).toHaveLength(0);

    await act(async () => {
      await openFromOutside({ title: 'Nada parecido' });
    });
    expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Título de la nota' }).value).toBe('Nada parecido');
  });
});

describe('N-82 a N-88 notas obsoletas (ADR-0046)', () => {
  const nodes: Note[] = [
    { ...created, id: 'a', title: 'Consulta vieja', obsolete: true, replacedBy: 'b', lastRunAt: '2026-11-01T12:00:00Z' },
    { ...created, id: 'b', title: 'Consulta nueva', position: 1 },
    { ...created, id: 'c', title: 'consulta vieja', position: 2 },
  ];

  beforeEach(() => {
    mocked.tree.mockResolvedValue(nodes);
    mocked.getNote.mockImplementation(async (id: string) => ({ ...nodes.find((n) => n.id === id)! }));
    useTree.setState({ nodes: [], loaded: false });
    useUi.setState({ quickSearchOpen: false, quickSearchQuery: '', notices: [] });
  });

  it('N-82 N-83 el árbol distingue la obsoleta y su menú la marca y la desmarca', async () => {
    mocked.setObsolete.mockImplementation(async (id: string, obsolete: boolean) => ({ ...nodes.find((n) => n.id === id)!, obsolete }));
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const old = await screen.findByRole('treeitem', { name: /Consulta vieja/ });
    expect(old.className).toContain('obsolete');
    expect(screen.getByRole('treeitem', { name: /Consulta nueva/ }).className).not.toContain('obsolete');

    fireEvent.contextMenu(old);
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Quitar la marca de obsoleta' }));
    });
    expect(mocked.setObsolete).toHaveBeenLastCalledWith('a', false, null);

    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Consulta nueva/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Marcar como obsoleta' }));
    });
    expect(mocked.setObsolete).toHaveBeenLastCalledWith('b', true, null);
  });

  it('N-85 N-86 N-88 la nota obsoleta se abre con su banda, su sustituta y la última ejecución correcta', async () => {
    render(<App />);
    await act(async () => {
      await openFromOutside({ noteId: 'a' });
    });
    const banner = within(screen.getByRole('note', { name: 'Nota obsoleta' }));
    expect(banner.getByRole('button', { name: '«Consulta nueva»' })).toBeTruthy();
    expect(screen.getByTitle('Última ejecución correcta').textContent).toMatch(/^Ejecutada: 01\/11\/2026/);
    // N-82: la cabecera solo ofrece marcar la que no lo está.
    expect(screen.queryByRole('button', { name: 'Obsoleta' })).toBeNull();

    await act(async () => {
      await openFromOutside({ noteId: 'b' });
    });
    expect(screen.queryByRole('note', { name: 'Nota obsoleta' })).toBeNull();
    expect(screen.queryByTitle('Última ejecución correcta')).toBeNull();
    expect(screen.getByRole('button', { name: 'Obsoleta' })).toBeTruthy();
  });

  it('N-96 entre varias notas con el mismo título abre la única que no está obsoleta', async () => {
    render(<App />);
    await act(async () => {
      await openFromOutside({ title: 'Consulta Vieja' });
    });
    expect(useTabs.getState().tabs.map((t) => t.noteId)).toEqual(['c']);
    expect(screen.queryByRole('dialog', { name: 'Búsqueda rápida' })).toBeNull();
  });
});

describe('N-89 N-97 N-98 notas importantes (ADR-0047)', () => {
  const nodes: Note[] = [
    { ...created, id: 'a', title: 'Análisis pendiente', importantUntil: '2999-12-31' },
    { ...created, id: 'b', title: 'Tarea pasada', position: 1, importantUntil: '2000-01-01' },
    { ...created, id: 'c', title: 'Consulta', position: 2, obsolete: true, importantUntil: '2999-12-31' },
  ];

  beforeEach(() => {
    mocked.tree.mockResolvedValue(nodes);
    mocked.getNote.mockImplementation(async (id: string) => ({ ...nodes.find((n) => n.id === id)! }));
    useTree.setState({ nodes: [], loaded: false });
    useUi.setState({ quickSearchOpen: false, quickSearchQuery: '', notices: [], importantFor: null });
  });

  it('N-98 N-97 el árbol resalta la importante vigente, no la caducada, y convive con obsoleta', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const task = await screen.findByRole('treeitem', { name: /Análisis pendiente/ });
    expect(task.className).toContain('important');
    expect(within(task).getByRole('img', { name: 'Importante hasta el 31/12/2999' })).toBeTruthy();
    expect(screen.getByRole('treeitem', { name: /Tarea pasada/ }).className).not.toContain('important');
    const both = screen.getByRole('treeitem', { name: /Consulta/ });
    expect(both.className).toContain('important');
    expect(both.className).toContain('obsolete');
  });

  it('N-89 «Importante…» del menú abre el diálogo, que quita la marca', async () => {
    mocked.setImportant.mockImplementation(async (id: string, until: string | null) => ({ ...nodes.find((n) => n.id === id)!, importantUntil: until }));
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    fireEvent.contextMenu(await screen.findByRole('treeitem', { name: /Análisis pendiente/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Importante…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Importante: «Análisis pendiente»' }));
    await act(async () => {
      fireEvent.click(dialog.getByRole('button', { name: 'Quitar la marca' }));
    });
    expect(mocked.setImportant).toHaveBeenLastCalledWith('a', null);
    expect(screen.queryByRole('dialog', { name: /Importante/ })).toBeNull();
  });

  it('N-98 la cabecera de la nota dice hasta cuándo es importante', async () => {
    render(<App />);
    await act(async () => {
      await openFromOutside({ noteId: 'a' });
    });
    expect(screen.getByRole('button', { name: 'Importante hasta 31/12/2999' })).toBeTruthy();
    await act(async () => {
      await openFromOutside({ noteId: 'b' });
    });
    expect(screen.getByRole('button', { name: 'Importante' })).toBeTruthy();
  });
});

describe('N-100 notas vacías en gris (ADR-0051)', () => {
  const nodes: Note[] = [
    { ...created, id: 'a', title: 'Carpeta', empty: true },
    { ...created, id: 'b', title: 'Consulta vacía', type: 'sql', position: 1, empty: true },
    { ...created, id: 'c', title: 'Mapper', type: 'xml', position: 2, empty: false, content: '<mapper/>' },
    { ...created, id: 'd', title: 'Petición', type: 'http', position: 3, empty: true },
  ];

  beforeEach(() => {
    mocked.tree.mockResolvedValue(nodes);
    useTree.setState({ nodes: [], loaded: false });
    useUi.setState({ quickSearchOpen: false, quickSearchQuery: '', notices: [] });
  });

  it('N-100 el icono de las Markdown, SQL y XML vacías va en gris; el de HTTP no', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 280, height: 600 }));
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(280);
    render(<App />);
    const folder = await screen.findByRole('treeitem', { name: /Carpeta/ });
    expect(within(folder).getByRole('img', { name: 'Markdown vacía' }).className).toContain('type-empty');
    expect(within(screen.getByRole('treeitem', { name: /Consulta vacía/ })).getByRole('img', { name: 'SQL vacía' })).toBeTruthy();
    expect(within(screen.getByRole('treeitem', { name: /Mapper/ })).getByRole('img', { name: 'XML MyBatis' }).className).not.toContain('type-empty');
    expect(within(screen.getByRole('treeitem', { name: /Petición/ })).getByRole('img', { name: 'HTTP' }).className).not.toContain('type-empty');
  });

  it('N-100 al guardar con contenido recupera el color y al vaciarla lo pierde', async () => {
    useTree.setState({ nodes, loaded: true });
    useTree.getState().applyNote({ id: 'a', title: 'Carpeta', content: '# Algo' });
    expect(useTree.getState().nodes.find((n) => n.id === 'a')!.empty).toBe(false);
    useTree.getState().applyNote({ id: 'a', title: 'Carpeta', content: ' \n ' });
    expect(useTree.getState().nodes.find((n) => n.id === 'a')!.empty).toBe(true);
    // Sin contenido (solo el título) no cambia.
    useTree.getState().applyNote({ id: 'c', title: 'Mapper 2' });
    expect(useTree.getState().nodes.find((n) => n.id === 'c')!.empty).toBe(false);
  });
});

describe('P-15 a P-18 vista dividida (ADR-0053)', () => {
  const openThree = async () => {
    await act(async () => {
      for (const t of ['Uno', 'Dos', 'Tres']) await useTabs.getState().open(t, { note: { ...created, id: t, title: t } });
    });
  };
  const menuOf = (name: string) => {
    fireEvent.contextMenu(screen.getByRole('tab', { name: new RegExp(name) }));
    return screen.getAllByRole('menuitem').map((i) => i.firstChild?.textContent);
  };

  it('P-15 «Mover a la derecha» abre el panel derecho y «Mover a la izquierda» lo cierra', async () => {
    render(<App />);
    await openThree();
    expect(menuOf('Tres')).toContain('Mover a la derecha');
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /Mover a la derecha/ }));
    });
    const left = screen.getByRole('region', { name: 'Panel izquierdo' });
    const right = screen.getByRole('region', { name: 'Panel derecho' });
    expect(within(left).getAllByRole('tab').map((t) => t.title)).toEqual(['Uno', 'Dos']);
    expect(within(right).getAllByRole('tab').map((t) => t.title)).toEqual(['Tres']);
    // Cada panel muestra su nota.
    expect(within(left).getByRole('heading', { name: 'Dos' })).toBeTruthy();
    expect(within(right).getByRole('heading', { name: 'Tres' })).toBeTruthy();
    expect(screen.getByRole('separator', { name: 'Reparto de los paneles' })).toBeTruthy();

    expect(menuOf('Tres')).toContain('Mover a la izquierda');
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /Mover a la izquierda/ }));
    });
    expect(screen.queryByRole('region', { name: 'Panel derecho' })).toBeNull();
    expect(within(screen.getByRole('tablist', { name: 'Pestañas' })).getAllByRole('tab').map((t) => t.title)).toEqual(['Uno', 'Dos', 'Tres']);
  });

  it('P-15 la única pestaña del panel izquierdo no ofrece moverse', async () => {
    render(<App />);
    await act(async () => {
      await useTabs.getState().open('Uno', { note: { ...created, id: 'Uno', title: 'Uno' } });
    });
    expect(menuOf('Uno')).not.toContain('Mover a la derecha');
  });

  it('P-16 pulsar en un panel le da el foco y Alt+W actúa sobre él', async () => {
    render(<App />);
    await openThree();
    act(() => useTabs.getState().moveToSide(useTabs.getState().tabs[2].id, 'right'));
    const left = screen.getByRole('region', { name: 'Panel izquierdo' });
    const right = screen.getByRole('region', { name: 'Panel derecho' });
    expect(right.className).toContain('focused');
    act(() => {
      fireEvent.pointerDown(within(left).getByRole('heading', { name: 'Dos' }));
    });
    expect(left.className).toContain('focused');
    expect(right.className).not.toContain('focused');
    expect(useTabs.getState().tabs.find((t) => t.id === useTabs.getState().activeId)?.noteId).toBe('Dos');
    // Alt+W cierra la pestaña del panel con el foco.
    await act(async () => {
      fireEvent.keyDown(window, { key: 'w', altKey: true });
    });
    expect(within(left).getAllByRole('tab').map((t) => t.title)).toEqual(['Uno']);
    expect(within(right).getAllByRole('tab').map((t) => t.title)).toEqual(['Tres']);
  });

  it('P-18 el separador se mueve con las flechas y el reparto se recuerda', async () => {
    mocked.getSettings.mockResolvedValue({ 'ui.splitRatio': 0.6 });
    render(<App />);
    await openThree();
    act(() => useTabs.getState().moveToSide(useTabs.getState().tabs[2].id, 'right'));
    const separator = screen.getByRole('separator', { name: 'Reparto de los paneles' });
    expect(separator.getAttribute('aria-valuenow')).toBe('60');
    fireEvent.keyDown(separator, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(separator, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(separator, { key: 'ArrowRight' });
    // No pasa del 80 %.
    expect(separator.getAttribute('aria-valuenow')).toBe('80');
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(separator.getAttribute('aria-valuenow')).toBe('78');
    await vi.waitFor(() => expect(mocked.putSettings).toHaveBeenCalledWith(expect.objectContaining({ 'ui.splitRatio': 0.78 })));
  });
});
