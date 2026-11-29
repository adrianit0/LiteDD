import { renderMarkdown } from './render';

function dom(markdown: string): HTMLElement {
  const div = document.createElement('div');
  div.innerHTML = renderMarkdown(markdown);
  return div;
}

describe('renderMarkdown', () => {
  it('N-30 GFM: tablas, tachado y autoenlaces', () => {
    const el = dom('| a | b |\n| :-: | --- |\n| 1 | 2 |\n\n~~fuera~~ https://example.org');
    expect(el.querySelectorAll('table td')).toHaveLength(2);
    expect(el.querySelector('th')!.className).toBe('align-center');
    expect(el.querySelector('s')!.textContent).toBe('fuera');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('https://example.org');
  });

  it('N-30 resalta los bloques de código', () => {
    const el = dom('```sql\nSELECT id FROM book\n```');
    expect(el.querySelector('pre.hljs .hljs-keyword')!.textContent).toBe('SELECT');
  });

  it('N-30 un bloque sin lenguaje conocido se escapa', () => {
    const el = dom('```\n<b>no</b>\n```');
    expect(el.querySelector('pre code')!.textContent).toBe('<b>no</b>\n');
    expect(el.querySelector('pre b')).toBeNull();
  });

  it('N-34 cabecera con el lenguaje y «Copiar», y números de línea aparte', () => {
    const el = dom('```sql\nSELECT id\nFROM book\nWHERE id = 1\n```');
    const block = el.querySelector('.code-block')!;
    expect(block.querySelector('.code-header .code-lang')!.textContent).toBe('sql');
    const copy = block.querySelector<HTMLButtonElement>('.code-header button.code-copy')!;
    expect(copy.textContent).toBe('Copiar');
    expect(copy.type).toBe('button');
    const gutter = block.querySelector('.code-body pre.code-gutter')!;
    expect(gutter.textContent).toBe('1\n2\n3');
    expect(gutter.getAttribute('aria-hidden')).toBe('true');
    expect(block.querySelector('.code-body pre.hljs code')!.textContent).toBe('SELECT id\nFROM book\nWHERE id = 1\n');
  });

  it('N-34 sin lenguaje la cabecera no muestra nombre; el lenguaje se escapa', () => {
    expect(dom('```\nuno\n```').querySelector('.code-lang')!.textContent).toBe('');
    expect(dom('    sangrado\n').querySelector('.code-block .code-gutter')!.textContent).toBe('1');
    const el = dom('```<img>\nx\n```');
    expect(el.querySelector('img')).toBeNull();
  });

  it('N-30 los bloques mermaid no llevan cabecera', () => {
    const el = dom('```mermaid\ngraph TD; A-->B\n```');
    expect(el.querySelector('.mermaid-block')).toBeTruthy();
    expect(el.querySelector('.code-block')).toBeNull();
  });

  it('N-30 N-31 listas de tareas con casillas que saben su línea del Markdown', () => {
    const el = dom('- [ ] pendiente\n- [x] hecha\n- normal\n\n> 1. [ ] citada\n>    - [ ] anidada');
    const boxes = el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes).toHaveLength(4);
    expect([...boxes].some((b) => b.disabled)).toBe(false);
    expect([...boxes].map((b) => b.dataset.taskLine)).toEqual(['0', '1', '4', '5']);
    expect(boxes[0].checked).toBe(false);
    expect(boxes[1].checked).toBe(true);
    expect(boxes[0].getAttribute('aria-label')).toBe('pendiente');
    expect(el.querySelectorAll('li.task-list-item')).toHaveLength(4);
    expect(el.textContent).toContain('pendiente');
    expect(el.textContent).not.toContain('[ ]');
  });

  it('N-33 una tabla copiada de un resultado SQL se ve como tabla', () => {
    // Formato de Q-66: barras escapadas, saltos como <br> y nulos como NULL.
    const el = dom('| id | title |\n| --- | --- |\n| 1 | a \\| b |\n| 2 | uno<br>dos |\n| 3 | NULL |');
    const cells = [...el.querySelectorAll('td')].map((td) => td.innerHTML);
    expect(cells).toEqual(['1', 'a | b', '2', 'uno<br>dos', '3', 'NULL']);
  });

  it('N-32 N-93 los enlaces a notas se resuelven antes de sanear', () => {
    const el = dom('[Libros](litedd://note/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90)');
    const a = el.querySelector('a')!;
    expect(a.dataset.noteId).toBe('3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90');
    expect(a.getAttribute('href')).toBe('#');
  });

  it('N-101 los enlaces cajonsastre:// se resuelven antes de sanear, con la dirección en el título', () => {
    const el = dom('[PA-7](cajonsastre://jira/ticket/PA-7) y <CajonSastre://gestask/new?ticket=PA-7&title=Cobro>');
    const links = [...el.querySelectorAll('a')];
    expect(links.map((a) => a.dataset.appLink)).toEqual([
      'cajonsastre://jira/ticket/PA-7',
      'CajonSastre://gestask/new?ticket=PA-7&title=Cobro',
    ]);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#', '#']);
    expect(links[0].title).toBe('cajonsastre://jira/ticket/PA-7');
    expect(links[0].className).toBe('app-link');
    expect(links[0].textContent).toBe('PA-7');
  });

  it('N-101 ningún otro esquema de aplicación se convierte en enlace', () => {
    const el = dom('[a](vscode://file/etc/hosts) [b](otra://x) <cajonsastrex://jira>');
    el.querySelectorAll('a').forEach((a) => {
      expect(a.dataset.appLink).toBeUndefined();
      expect(a.getAttribute('href') ?? '').not.toMatch(/:\/\//);
    });
  });

  it('N-102 un cajonsastre:// escrito tal cual es un enlace hasta el primer espacio, comilla o <>', () => {
    const el = dom('Ver cajonsastre://jira/ticket/PA-7 y "cajonsastre://jira/board/12" o (cajonsastre://repos/repo/demo).');
    const links = [...el.querySelectorAll('a')];
    expect(links.map((a) => a.dataset.appLink)).toEqual([
      'cajonsastre://jira/ticket/PA-7',
      'cajonsastre://jira/board/12',
      'cajonsastre://repos/repo/demo',
    ]);
    expect(links.map((a) => a.textContent)).toEqual(links.map((a) => a.dataset.appLink));
    // Dentro de código no es enlace.
    expect(dom('`cajonsastre://jira/ticket/PA-7`').querySelector('a')).toBeNull();
  });

  it('S-15 elimina scripts, manejadores y javascript:', () => {
    const el = dom('<script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">x</a>\n\n[y](javascript:alert(1))');
    expect(el.querySelector('script')).toBeNull();
    expect(el.querySelector('img')!.getAttribute('onerror')).toBeNull();
    el.querySelectorAll('a').forEach((a) => expect(a.getAttribute('href') ?? '').not.toContain('javascript'));
  });

  it('S-14 no genera atributos style', () => {
    expect(renderMarkdown('| a |\n| --: |\n| 1 |')).not.toContain('style=');
  });
});
