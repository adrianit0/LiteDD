# ADR-0057: Funciones count, length y exists en las condiciones

- Estado: aceptada (2026-12-03)
- Requisitos: W-91 y W-92 (cambian), W-43 (cambia)
- Relacionada: ADR-0041

## Contexto

La condición del nodo Condición (ADR-0041) no sabe cuántos elementos tiene una lista. Para ir por «Sí» con una lista de un solo elemento había que escribir `$Query1[0] != null && $Query1[1] == null`, que con «Parar si no existe input» marcada detiene el flujo en lugar de ir por «No», porque `$Query1[1]` no existe.

Petición del usuario (2026-12-03): añadir `count(array): int`, `exists(value): boolean` y `length(array): int`.

Respuestas del usuario (2026-12-03):

- `count` y `length` son sinónimos: cuentan los elementos de una lista.
- `exists` devuelve true si la referencia existe, aunque valga null.
- `count` de algo que no es una lista se comporta como el Bucle (W-93): null o una referencia que no existe cuentan 0 y cualquier otro valor cuenta 1, también un objeto.

## Decisión

1. **Tres funciones, en minúsculas:** `count(…)`, `length(…)` y `exists(…)`. Entre el nombre y el paréntesis puede haber espacios. Son un valor más de la condición, así que se comparan y se combinan como cualquier otro: `count($Query1) == 1`, `exists($Conn1.data.id) && $Conn1.data.id > 0`.
2. **`count` y `length` llevan dentro un valor o una expresión** y devuelven un número: los elementos de una lista, 0 con null y 1 con cualquier otro valor.
3. **`exists` lleva dentro una referencia sola** (W-30) y devuelve `true` si existe (W-35), aunque valga null, y `false` si no. Con otra cosa dentro, la condición está mal escrita.
4. **La referencia de `exists` no detiene el flujo.** Con «Parar si no existe input» marcada, que no exista es justo lo que se pregunta, así que no cuenta como referencia que no existe (W-43) ni se marca como tal en el resultado (W-76). Las referencias dentro de `count` y `length` sí cuentan, como en el resto de la condición.

## Alternativas descartadas

- **`length` también cuenta los caracteres de un texto.** El usuario prefirió que fueran sinónimos.
- **`exists` falso con null.** Para eso ya está `$X == null`, y el caso que no se podía resolver era distinguir «no existe» de «vale null».
- **Contar las claves de un objeto.** El Bucle trata un objeto como un único elemento, y `count` sigue la misma regla.

## Consecuencias

- `count`, `length` y `exists` seguidos de `(` dejan de ser un error de escritura. Un texto suelto sin comillas sigue siéndolo.
- El servidor y la interfaz comprueban la condición con los mismos mensajes, también para las funciones.
