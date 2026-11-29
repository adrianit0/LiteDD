# ADR-0054: Enlaces a Cajón de sastre en las notas Markdown

- Estado: aceptada (2026-11-29, con la aprobación del plan del usuario)
- Requisitos: N-101 y N-102 (nuevos); cambian N-32 y `POST /api/open-link`
- Relacionada: ADR-0036, ADR-0045
- No cambia la lista de destinos autorizados (principio 4): el enlace se entrega a otra aplicación de la misma máquina y LiteDD no se conecta a nada

## Contexto

El usuario tiene otra aplicación propia, Cajón de sastre, con mini apps que no caben en LiteDD, entre ellas una de tableros Jira. Cajón de sastre registra en el escritorio el esquema `cajonsastre://`: `cajonsastre://jira/ticket/PA-7` abre la aplicación, o trae al frente la ventana abierta, con ese ticket a la vista.

Petición del usuario (2026-11-29): poner en las notas Markdown enlaces a esas tareas y que al pulsarlos se abra Cajón de sastre con la tarea.

Hasta ahora LiteDD solo abría enlaces `http`, `https` y `mailto` (N-32, ADR-0036). DOMPurify quitaba el `href` de un enlace con otro esquema y `POST /api/open-link` lo rechazaba.

## Decisión

Plan aprobado por el usuario:

1. **Solo `cajonsastre://`, sin distinguir mayúsculas.** Es una lista cerrada, como la de destinos (principio 4). Otra aplicación que necesite lo mismo se añade con su propio ADR.
2. **Se abre con la aplicación que tiene registrado el esquema (N-32).** En Linux, `xdg-open`, como `mailto:`. No pasa por Chrome, que preguntaría antes de entregarlo a una aplicación externa.
3. **Se ve y se pulsa como cualquier enlace externo (N-101).** `[PA-7](cajonsastre://jira/ticket/PA-7)` y `<cajonsastre://jira/ticket/PA-7>` son enlaces; clic y clic central los abren. Antes de sanear, el enlace pasa a `href="#"` con la dirección en `data-app-link` y en el título emergente, como los enlaces a notas (N-93).
4. **El texto suelto también es enlace (N-102).** `cajonsastre://jira/ticket/PA-7` escrito tal cual se convierte en enlace, como los autoenlaces web (N-30), para que baste con pegar la dirección. El enlace termina en el primer espacio, comilla o `<>`, y se le quita la puntuación final (`.`, `,`, `;`, `:`, `!`, `?`, `)`, `]`), para que «(ver cajonsastre://jira/ticket/PA-7).» no se lleve el paréntesis ni el punto.
5. **El servidor valida el enlace.** `POST /api/open-link` acepta `cajonsastre://` seguido de caracteres sin espacios ni de control; el resto de esquemas sigue rechazándose con 400. LiteDD no interpreta la ruta: Cajón de sastre la valida al recibirla.

## Alternativas descartadas

- **Cualquier esquema propio.** Una nota pegada de fuera podría lanzar cualquier aplicación registrada en el escritorio con un clic.
- **La URL `http://127.0.0.1:<puerto>/#/apps/…` de Cajón de sastre.** Ya funcionaría, pero abre una pestaña del Chrome habitual sin la ventana de la aplicación (ADR-0036 de Cajón de sastre).

## Consecuencias

- En Windows, donde solo se desarrolla (ADR-0004), el enlace se entrega al sistema, que decide qué hacer con un esquema que no tiene registrado; LiteDD no lo sabe. Cuando abrir falla de verdad, el aviso es «No se pudo abrir el enlace», el mensaje que ahora da `POST /api/open-link` para cualquier enlace.
- Si Cajón de sastre no está instalado, `xdg-open` falla en su propio proceso y LiteDD no lo sabe: el clic no hace nada visible.
