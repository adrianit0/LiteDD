# ADR-0055: Botón «Ticket de Jira» en la barra de formato

- Estado: aceptada (2026-11-29)
- Requisitos: N-103 (nuevo); cambia N-20
- Relacionada: ADR-0054

## Contexto

Desde ADR-0054, `[PA-7](cajonsastre://jira/ticket/PA-7)` en una nota Markdown abre la tarea en Cajón de sastre. Escribirlo a mano obliga a repetir la clave dos veces.

Petición del usuario (2026-11-29): una herramienta «ticket de Jira» que, con solo seleccionar la clave, genere `[PA-7](cajonsastre://jira/ticket/PA-7)`.

## Decisión

1. **Un botón más en la barra de formato (N-20)**, «Ticket de Jira», justo después de «Enlace a nota». No lleva atajo de teclado, porque no se pidió.
2. **Convierte la clave seleccionada.** Los espacios de los extremos de la selección se quedan fuera del enlace. Una clave es lo que Jira usa: empieza por letra, sigue con letras, cifras o `_`, un guion y cifras (`PA-7`, `ABC2_X-120`). La clave se escribe tal cual, sin pasarla a mayúsculas.
3. **Sin selección, usa la clave en la que está el cursor**, así basta con pulsar el botón sin seleccionar nada. El resto de botones inserta una plantilla en ese caso (N-21). Aquí no tiene sentido, porque la clave tendría que escribirse en dos sitios.
4. **Se quita como los demás formatos (N-21).** Con el enlace entero seleccionado, el botón deja solo la clave.
5. **Si el texto no es una clave, no cambia nada.** Así no se crean enlaces que Cajón de sastre rechazaría.

## Alternativas descartadas

- **Pasar la clave a mayúsculas.** Cambia lo que el usuario escribió y Jira no la necesita así para mostrarla.
- **Convertir todas las claves de una selección larga.** No se pidió, y un texto como `UTF-8` también tiene forma de clave.

## Consecuencias

- La barra de formato pasa de 18 a 19 botones.
