import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { api, type MarkerWithStatus } from '../api';
import { MarkdownView } from './MarkdownView';
import { MarkerDialogsHost, markerOptions } from './MarkerDialogs';
import { DialogHost } from './DialogHost';
import { useMarkers } from '../stores/markersStore';
import { useTabs } from '../stores/tabsStore';
import { useTree } from '../stores/treeStore';
import { markerBlock } from '../markdown/markers';
import { markerSource } from '../editor/noteExtensions';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { CompletionContext } from '@codemirror/autocomplete';
import type { TreeNode } from '../types';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    api: {
      markers: vi.fn(),
      marker: vi.fn(),
      createMarker: vi.fn(),
      renameMarker: vi.fn(),
      deleteMarker: vi.fn(),
      markerUsages: vi.fn(),
      attachmentDataUrl: vi.fn(),
      putSession: vi.fn(),
    },
  };
});

const mocked = vi.mocked(api);
const ORIGIN = 'n-analisis';
const SOURCE = '# Pagos\n\nEl importe se **redondea** a dos decimales siempre.\n';

const node = (id: string, title: string, parentId: string | null = null): TreeNode => ({
  id,
  parentId,
  position: 0,
  type: 'md',
  title,
  description: '',
  favorite: false,
  tags: [],
});

const marker = (overrides: Partial<MarkerWithStatus> = {}): MarkerWithStatus => ({
  id: 'm1',
  originId: ORIGIN,
  name: 'Redondeo',
  fragment: '**redondea** a dos',
  prefix: 'El importe se ',
  suffix: ' decimales',
  createdAt: '2026-12-04T10:00:00Z',
  status: 'ok',
  ...overrides,
});

const writeText = vi.fn().mockResolvedValue(undefined);

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(navigator, { clipboard: { writeText } });
  useTree.setState({ nodes: [node('proyecto', 'Proyecto'), node(ORIGIN, 'Análisis', 'proyecto'), node('n-seg', 'Seguimiento')] });
  useMarkers.setState({ list: [], details: {}, reveal: null, namePrompt: null, picker: null });
});

function selectText(root: Element, from: string, to: string) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let started = false;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (!started && n.data.includes(from)) {
      range.setStart(n, n.data.indexOf(from));
      started = true;
    }
    if (started && n.data.includes(to)) {
      range.setEnd(n, n.data.indexOf(to) + to.length);
      break;
    }
  }
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('marcadores en la interfaz', () => {
  it('K-01 K-03 K-04 seleccionar, «Marcar», nombre propuesto y bloque copiado', async () => {
    mocked.createMarker.mockResolvedValue(marker());
    const { container } = render(
      <>
        <MarkdownView content={SOURCE} markerOrigin={ORIGIN} onOpenNote={() => {}} />
        <MarkerDialogsHost />
      </>,
    );
    const view = container.querySelector('.markdown')!;
    selectText(view, 'redondea', 'a dos');
    fireEvent.mouseUp(view);
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }));

    const input = await screen.findByLabelText('Nombre (opcional)');
    expect((input as HTMLInputElement).value).toBe('Pagos');
    fireEvent.change(input, { target: { value: 'Redondeo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));

    await waitFor(() => expect(mocked.createMarker).toHaveBeenCalled());
    expect(mocked.createMarker).toHaveBeenCalledWith({
      originId: ORIGIN,
      name: 'Redondeo',
      fragment: '**redondea** a dos',
      prefix: '# Pagos\n\nEl importe se ',
      suffix: ' decimales siempre.\n',
    });
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(markerBlock('m1')));
    // K-10: el marcador nuevo se resalta en su origen.
    await waitFor(() => expect([...view.querySelectorAll('mark.marker-mark')].map((m) => m.textContent).join('')).toBe('redondea a dos'));
  });

  it('K-01 el menú contextual sobre una selección ofrece «Marcar»', () => {
    const { container } = render(<MarkdownView content={SOURCE} markerOrigin={ORIGIN} onOpenNote={() => {}} />);
    const view = container.querySelector('.markdown')!;
    selectText(view, 'importe', 'importe');
    fireEvent.contextMenu(view.querySelector('p:nth-of-type(1)')!);
    expect(screen.getByRole('menuitem', { name: 'Marcar' })).toBeTruthy();
  });

  it('K-01 sin origen (una vista sin nota) no se marca', () => {
    const { container } = render(<MarkdownView content={SOURCE} onOpenNote={() => {}} />);
    const view = container.querySelector('.markdown')!;
    selectText(view, 'redondea', 'dos');
    fireEvent.mouseUp(view);
    expect(screen.queryByRole('button', { name: 'Marcar' })).toBeNull();
  });

  it('K-10 K-11 la zona marcada se resalta y su menú copia, renombra y quita', async () => {
    useMarkers.setState({ list: [marker()] });
    mocked.markerUsages.mockResolvedValue([{ id: 'n-seg', title: 'Seguimiento' }]);
    mocked.deleteMarker.mockResolvedValue(undefined);
    const { container } = render(
      <>
        <MarkdownView content={SOURCE} markerOrigin={ORIGIN} onOpenNote={() => {}} />
        <DialogHost />
      </>,
    );
    const mark = container.querySelector('mark.marker-mark')!;
    expect(mark.getAttribute('title')).toBe('Marcador: Redondeo');

    fireEvent.contextMenu(mark);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copiar marcador «Redondeo»' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(markerBlock('m1')));

    fireEvent.contextMenu(container.querySelector('mark.marker-mark')!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Quitar marcador' }));
    expect(await screen.findByText(/Lo incluye 1 nota: «Seguimiento»/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(mocked.deleteMarker).toHaveBeenCalledWith('m1'));
    await waitFor(() => expect(container.querySelector('mark.marker-mark')).toBeNull());
  });

  it('K-30 K-34 K-31 la caja pide el estado, muestra el origen y «Ir al origen» lo abre y se desplaza', async () => {
    mocked.marker.mockResolvedValue(marker());
    const open = vi.spyOn(useTabs.getState(), 'open').mockResolvedValue('t1');
    const { container } = render(<MarkdownView content={'Ver:\n\n' + markerBlock('m1')} markerOrigin="n-seg" onOpenNote={() => {}} />);
    await waitFor(() => expect(container.querySelector('.marker-name')!.textContent).toBe('Redondeo'));
    expect(mocked.marker).toHaveBeenCalledWith('m1');
    expect(container.querySelector('.marker-origin')!.textContent).toBe('Proyecto / Análisis');
    expect(container.querySelector('.marker-body strong')!.textContent).toBe('redondea');

    fireEvent.click(screen.getByRole('button', { name: 'Ir al origen' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith(ORIGIN, { newTab: false, preview: true, mode: 'view' }));
    expect(useMarkers.getState().reveal).toMatchObject({ originId: ORIGIN, markerId: 'm1' });

    fireEvent(screen.getByRole('button', { name: 'Ir al origen' }), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    await waitFor(() => expect(open).toHaveBeenCalledWith(ORIGIN, { newTab: true, preview: false, mode: 'view' }));
    open.mockRestore();
  });

  it('K-31 la vista del origen se desplaza hasta la zona y la hace parpadear', async () => {
    vi.useFakeTimers();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    useMarkers.setState({ list: [marker()], reveal: { originId: ORIGIN, markerId: 'm1', seq: 1 } });
    const { container } = render(<MarkdownView content={SOURCE} markerOrigin={ORIGIN} onOpenNote={() => {}} />);
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(scroll).toHaveBeenCalled();
    expect(container.querySelector('mark.marker-flash')).not.toBeNull();
    expect(useMarkers.getState().reveal).toBeNull();
    vi.useRealTimers();
  });

  it('K-32 K-33 avisos de la caja', async () => {
    mocked.marker.mockImplementation(async (id) => {
      if (id === 'm2') throw new (await import('../api')).ApiError(404, 'not_found', 'El marcador no existe', null);
      return marker({ status: 'changed' });
    });
    const { container } = render(<MarkdownView content={markerBlock('m1') + '\n\n' + markerBlock('m2')} onOpenNote={() => {}} />);
    await waitFor(() => expect(container.querySelector('.marker-warning')?.textContent).toBe('El texto ya no está igual en el origen'));
    await waitFor(() => expect(container.querySelector('.marker-broken')?.textContent).toBe('El marcador no existe'));
  });

  it('K-21 el selector busca por nombre, origen y texto sin acentos', () => {
    const list = [marker(), marker({ id: 'm2', name: '', fragment: 'Las líneas del pedido', originId: 'otro' })];
    const origin = (id: string) => (id === ORIGIN ? 'Proyecto / Análisis' : 'Pedidos');
    expect(markerOptions(list, '', origin).map((o) => o.marker.id)).toEqual(['m1', 'm2']);
    expect(markerOptions(list, 'analisis', origin).map((o) => o.marker.id)).toEqual(['m1']);
    expect(markerOptions(list, 'LINEAS', origin).map((o) => o.label)).toEqual(['Las líneas del pedido']);
  });

  it('K-21 el selector inserta el elegido', async () => {
    useMarkers.setState({ list: [marker()] });
    mocked.markers.mockResolvedValue([marker()]);
    const { pickMarker } = await import('../stores/markersStore');
    render(<MarkerDialogsHost />);
    let chosen: unknown;
    act(() => {
      void pickMarker().then((m) => (chosen = m));
    });
    fireEvent.change(screen.getByLabelText('Buscar marcador'), { target: { value: 'redon' } });
    fireEvent.click(await screen.findByRole('option', { name: /Redondeo/ }));
    await waitFor(() => expect(chosen).toMatchObject({ id: 'm1' }));
  });

  it('K-22 «{{» ofrece los marcadores y los inserta en líneas propias', () => {
    const doc = 'Ver {{redo';
    const state = EditorState.create({ doc, selection: { anchor: doc.length } });
    const source = markerSource(
      () => [{ id: 'm1', label: 'Redondeo', detail: 'Análisis', search: 'Redondeo Análisis texto' }],
      (text, q) => text.toLowerCase().includes(q.toLowerCase()),
    );
    const result = source(new CompletionContext(state, doc.length, false))!;
    expect(result.options.map((o) => o.label)).toEqual(['Redondeo']);
    const view = new EditorView({ state });
    (result.options[0].apply as (v: EditorView, c: unknown, f: number, t: number) => void)(view, null, result.from, doc.length);
    expect(view.state.doc.toString()).toBe('Ver \n' + markerBlock('m1'));
    view.destroy();
  });
});
