import { renderMarkdown, type MarkerView } from './render';
import {
  balance,
  blockInsert,
  clearMarks,
  contextOf,
  fingerprint,
  locate,
  markerBlock,
  markerIds,
  markRange,
  projectLines,
  sectionTitle,
  selectionToFragment,
} from './markers';

function view(markdown: string, marker?: (id: string) => MarkerView): HTMLElement {
  document.body.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'markdown';
  div.innerHTML = renderMarkdown(markdown, { marker });
  document.body.appendChild(div);
  return div;
}

/** Punto donde aparece `text` (su ocurrencia `nth`) dentro de los textos de la vista; `after` lo pone detrás. */
function point(root: Element, text: string, after = false, nth = 0): [Text, number] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    let i = n.data.indexOf(text);
    while (i >= 0) {
      if (seen++ === nth) return [n, after ? i + text.length : i];
      i = n.data.indexOf(text, i + 1);
    }
  }
  throw new Error(`No está «${text}»`);
}

function select(root: Element, from: string, to: string): Range {
  const range = document.createRange();
  range.setStart(...point(root, from));
  range.setEnd(...point(root, to, true));
  return range;
}

function fragment(markdown: string, from: string, to: string): string | undefined {
  const root = view(markdown);
  return selectionToFragment(markdown, root, select(root, from, to))?.text;
}

describe('marcadores: de la selección al Markdown', () => {
  it('K-02 una frase con formato, ampliada a palabras completas', () => {
    const md = 'Intro.\n\nEl importe se **redondea** a dos decimales siempre.\n';
    expect(fragment(md, 'edondea', ' a do')).toBe('**redondea** a dos');
  });

  it('K-02 no deja a medias un enlace ni el formato', () => {
    expect(fragment('Ver [el documento](http://x.com/a) para más.', 'documento', 'para')).toBe(
      '[el documento](http://x.com/a) para',
    );
    expect(fragment('Esto es **muy importante de verdad** ya.', 'importante', 'de')).toBe('importante de');
    expect(fragment('Esto es **muy importante de verdad** ya.', 'muy', 'importante')).toBe('**muy importante de verdad**');
  });

  it('K-02 al principio de un bloque incluye su marca', () => {
    const md = '# Pagos\n\nTexto.\n\n## Cobros\n\nOtro.\n';
    expect(fragment(md, 'Pagos', 'Texto.')).toBe('# Pagos\n\nTexto.');
  });

  it('K-02 varios elementos de una lista', () => {
    const md = '- uno\n- dos\n- tres\n';
    expect(fragment(md, 'dos', 'tres')).toBe('- dos\n- tres');
  });

  it('K-02 lista numerada y tareas', () => {
    const md = '1. Primero el **alta**\n2. Después la baja\n\n- [x] hecho\n- [ ] pendiente\n';
    expect(fragment(md, 'alta', 'Después')).toBe('**alta**\n2. Después');
    expect(fragment(md, 'hecho', 'pendiente')).toBe('- [x] hecho\n- [ ] pendiente');
  });

  it('K-02 una fila de tabla va entera y con el principio de su tabla', () => {
    const md = 'Campos:\n\n| Campo | Tipo |\n| --- | --- |\n| id | int |\n| nombre | text |\n\nFin.\n';
    expect(fragment(md, 'nombre', 'nombre')).toBe('| Campo | Tipo |\n| --- | --- |\n| id | int |\n| nombre | text |');
  });

  it('K-02 un bloque de código entero incluye sus vallas', () => {
    const md = 'Consulta:\n\n```sql\nSELECT id\nFROM pago\n```\n\nFin.\n';
    expect(fragment(md, 'SELECT', 'pago')).toBe('```sql\nSELECT id\nFROM pago\n```');
  });

  it('K-02 una selección que entra en una caja de marcador abarca la caja', () => {
    const md = 'Antes del marcador.\n\n' + markerBlock('m1') + '\n\nDespués.\n';
    const root = view(md, () => ({ state: 'ready', name: 'Zona', origin: 'Análisis', status: 'ok', fragment: 'texto guardado' }));
    const range = select(root, 'marcador', 'guardado');
    expect(selectionToFragment(md, root, range)?.text).toBe('marcador.\n\n' + markerBlock('m1'));
  });

  it('K-02 la huella de cada bloque coincide con la del Markdown', () => {
    const md = [
      '# Título con `código` y **negrita**',
      '',
      'Párrafo con [enlace](https://example.org "t"), ![img](x.png), <b>html</b>, &amp; y \\*escape\\*.',
      'Segunda línea con https://example.org/a_b y snake_case.',
      '',
      '> Cita con _cursiva_',
      '>',
      '> - en lista',
      '',
      '1. uno',
      '   - anidado `a<b>`',
      '2) dos',
      '',
      '| a | b |',
      '| :-: | --- |',
      '| `x` | ~~y~~ |',
      '',
      '```js',
      'const a = "<b>" && 1;',
      '```',
      '',
      '```mermaid',
      'graph TD; A-->B',
      '```',
      '',
      '***',
      '',
      'Setext',
      '======',
    ].join('\n');
    const root = view(md);
    const range = document.createRange();
    range.setStart(...point(root, 'Título'));
    range.setEnd(...point(root, 'Setext', true));
    // Toda la vista: del primer título a la última línea.
    expect(selectionToFragment(md, root, range)?.text).toBe(md);
    // Y cada bloque por separado conserva su huella.
    for (const el of root.querySelectorAll('[data-md-lines]')) {
      if (el.hasAttribute('data-md-atomic')) continue;
      const lines = el.getAttribute('data-md-lines')!.split('-').map(Number) as [number, number];
      const children = [...el.querySelectorAll('[data-md-lines]')];
      if (children.length > 0) continue;
      const text = [...el.querySelectorAll('*'), el]
        .flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && !n.parentElement!.closest('.code-header, .code-gutter')))
        .map((n) => (n as Text).data)
        .join('');
      expect(projectLines(md, [lines]).length).toBe(fingerprint(text).length);
    }
  });
});

describe('marcadores: localizar y resaltar', () => {
  it('K-10 elige la aparición cuyo contexto coincide más', () => {
    const content = 'alfa uno beta\ngamma uno delta\n';
    const second = content.lastIndexOf('uno');
    const anchor = { fragment: 'uno', ...contextOf(content, second, second + 3) };
    expect(locate(content, anchor)).toEqual({ start: second, end: second + 3 });
    expect(locate('sin nada', anchor)).toBeNull();
  });

  it('K-10 envuelve en <mark> el texto que viene del fragmento', () => {
    const md = 'Intro.\n\nEl importe se **redondea** a dos decimales siempre.\n';
    const root = view(md);
    const start = md.indexOf('**redondea');
    expect(markRange(md, root, start, start + '**redondea** a dos'.length, 'm1', 'Marcador: Redondeo')).toBe(true);
    const marks = [...root.querySelectorAll('mark.marker-mark')];
    expect(marks.map((m) => m.textContent).join('|')).toBe('redondea| a dos');
    expect(marks[0].getAttribute('title')).toBe('Marcador: Redondeo');
    clearMarks(root);
    expect(root.querySelector('mark')).toBeNull();
    expect(root.querySelector('p:nth-child(2)')!.textContent).toBe('El importe se redondea a dos decimales siempre.');
  });

  it('K-10 resalta varias filas y bloques', () => {
    const md = '# A\n\n- uno\n- dos\n\nFin.\n';
    const root = view(md);
    markRange(md, root, md.indexOf('- uno'), md.indexOf('dos') + 3, 'm', 't');
    expect([...root.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['uno', 'dos']);
  });
});

describe('marcadores: utilidades', () => {
  it('K-20 bloque, ids e inserción en líneas propias', () => {
    expect(markerBlock('abc')).toBe('```marcador\nlitedd://marker/abc\n```');
    expect(markerIds('x\n```marcador\nlitedd://marker/a-1\n```\nlitedd://marker/a-1 litedd://marker/b')).toEqual(['a-1', 'b']);
    expect(blockInsert('', 0, 0, 'a')).toBe(markerBlock('a'));
    expect(blockInsert('texto {{zo', 6, 10, 'a')).toBe('\n' + markerBlock('a'));
    expect(blockInsert('ab', 1, 1, 'a')).toBe('\n' + markerBlock('a') + '\n');
  });

  it('K-03 propone el título del apartado', () => {
    const md = '# Análisis\n\n## Pagos **SEPA**\n\nTexto\n\n```\n# no es título\n```\nMás';
    expect(sectionTitle(md, md.indexOf('Texto'))).toBe('Pagos SEPA');
    expect(sectionTitle(md, md.indexOf('Más'))).toBe('Pagos SEPA');
    expect(sectionTitle('Sin títulos', 3)).toBe('');
  });

  it('K-02 equilibra enlaces y formato', () => {
    const s = 'a [b c](d) e **f g** h';
    expect(balance(s, s.indexOf('c'), s.indexOf('e') + 1, 0, s.length)).toEqual([s.indexOf('['), s.indexOf('e') + 1]);
    expect(balance(s, s.indexOf('**'), s.indexOf('f') + 1, 0, s.length)).toEqual([s.indexOf('**'), s.indexOf(' h')]);
  });
});

describe('marcadores: la caja', () => {
  it('K-30 caja con nombre, origen, botón y el fragmento dibujado', () => {
    const root = view(markerBlock('m1'), () => ({
      state: 'ready',
      name: 'Redondeo',
      origin: 'Análisis / Pagos',
      status: 'ok',
      fragment: '| a |\n| - |\n| 1 |\n\n- [x] hecho',
    }));
    const box = root.querySelector('.marker-embed')!;
    expect(box.querySelector('.marker-name')!.textContent).toBe('Redondeo');
    expect(box.querySelector('.marker-origin')!.textContent).toBe('Análisis / Pagos');
    expect(box.querySelector('[data-marker-go="m1"]')!.textContent).toBe('Ir al origen');
    expect(box.querySelector('.marker-body table')).not.toBeNull();
    // Sus casillas no se marcan y sus bloques no tienen líneas propias.
    const checkbox = box.querySelector('input')!;
    expect(checkbox.disabled).toBe(true);
    expect(checkbox.hasAttribute('data-task-line')).toBe(false);
    expect(box.querySelector('.marker-body [data-md-lines]')).toBeNull();
  });

  it('K-32 avisa si el texto cambió o el origen ya no existe', () => {
    const changed = view(markerBlock('m1'), () => ({ state: 'ready', name: '', origin: 'A', status: 'changed', fragment: 'copia' }));
    expect(changed.querySelector('.marker-name')!.textContent).toBe('Marcador');
    expect(changed.querySelector('.marker-warning')!.textContent).toBe('El texto ya no está igual en el origen');
    expect(changed.querySelector('.marker-body')!.textContent).toContain('copia');
    expect(changed.querySelector('.marker-go')).not.toBeNull();

    const gone = view(markerBlock('m1'), () => ({ state: 'ready', name: 'X', origin: '', status: 'missing', fragment: 'copia' }));
    expect(gone.querySelector('.marker-warning')!.textContent).toBe('El origen ya no existe');
    expect(gone.querySelector('.marker-go')).toBeNull();
  });

  it('K-33 un marcador que no existe se ve roto', () => {
    const root = view(markerBlock('m1'), () => ({ state: 'missing' }));
    expect(root.querySelector('.marker-embed.marker-broken')!.textContent).toBe('El marcador no existe');
  });

  it('K-35 una caja dentro del fragmento de otra solo muestra su cabecera', () => {
    const root = view(markerBlock('m1'), (id) =>
      id === 'm1'
        ? { state: 'ready', name: 'Fuera', origin: 'A', status: 'ok', fragment: 'Antes\n\n' + markerBlock('m2') }
        : { state: 'ready', name: 'Dentro', origin: 'B', status: 'ok', fragment: 'no se ve' },
    );
    const inner = root.querySelector('.marker-body .marker-embed')!;
    expect(inner.classList.contains('marker-nested')).toBe(true);
    expect(inner.querySelector('.marker-name')!.textContent).toBe('Dentro');
    expect(inner.textContent).not.toContain('no se ve');
  });

  it('K-30 sin datos aún, la caja dice que se carga', () => {
    expect(view(markerBlock('m1')).querySelector('.marker-body')!.textContent).toBe('Cargando…');
  });

  it('K-20 un bloque «marcador» sin dirección es un bloque de código normal', () => {
    expect(view('```marcador\nhola\n```').querySelector('.code-block')).not.toBeNull();
  });
});
