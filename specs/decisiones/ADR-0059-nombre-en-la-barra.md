# ADR-0059: Nombre «LiteDD» en la barra superior

- Estado: aceptada (2026-12-15)
- Requisitos: U-14
- Modifica: ADR-0034 (logotipo en la barra superior)

## Contexto

La barra superior mostraba el logotipo `frontend/public/litedd-logo.svg`, que dibujaba el nombre largo de la aplicación con «Lite» debajo (ADR-0034).

## Decisión

Respuesta del usuario (2026-12-15): el logotipo se cambia por «LiteDD» a secas y la imagen se elimina del proyecto.

- La barra muestra «LiteDD» como texto, en negrita, igual que antes de ADR-0034. La barra conserva sus 48 px.
- `frontend/public/litedd-logo.svg` se borra del repositorio.
- El favicon (`litedd-icon.svg`) y el icono del lanzador (`packaging/litedd.png`) no cambian, porque no llevan texto.

## Consecuencias

- La prueba de U-14 comprueba el texto y que no haya imagen en la barra. Las pruebas del favicon se mantienen sin compararlo con el logotipo.
