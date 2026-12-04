# ADR-0058: Marcadores

- Estado: aceptada (2026-12-04)
- Requisitos: K-01 a K-41 (nuevos, `requisitos/marcadores.md`); cambia N-20 y X-02
- Relacionada: ADR-0016, ADR-0044, ADR-0056

## Contexto

El usuario empieza cada desarrollo con una nota Markdown (enlace a Jira, contexto) y sigue con notas hijas. Los desarrollos son casi siempre funcionalidades nuevas de una aplicación muy grande, con un análisis en ficheros Markdown enormes de las fuentes (ADR-0056). Buscar cada vez la parte del análisis que importa le hace perder tiempo.

Petición del usuario (2026-12-04): un marcador señala una zona del texto (una frase, un párrafo, una parte del análisis) en una nota Markdown o en un fichero `.md` de una fuente. Se puede incluir en otra nota, como una caja de código con el texto marcado y un botón para ir al origen. La caja y la zona marcada son naranjas.

Respuestas del usuario (2026-12-04):
- Si el texto cambia en el origen, la caja muestra la copia guardada con un aviso.
- La selección es exacta, ajustada a palabras.
- Se inserta de las tres formas: botón en la barra de formato, copia al crear y autocompletado al escribir.
- El nombre es opcional, con el título del apartado como propuesta.

Plan aprobado por el usuario (2026-12-04), que añade lo que la petición no decía: el bloque `marcador` con `litedd://marker/<id>`, el autocompletado con `{{`, el menú de la zona marcada y la exportación.

## Decisión

1. **Tabla `marker` (V011).** Los ficheros de las fuentes no se pueden escribir, así que el marcador vive en la base de datos y no en el texto. Así funciona igual en notas y en ficheros. `origin_id` es el id de la nota o `source:<idFuente>:<ruta>`, sin clave ajena, porque los ficheros no están en `note`. Al borrar el origen el marcador se queda: su caja sigue sirviendo por la copia (K-32).
2. **Se guarda el Markdown, no el texto visible.** La caja dibuja el fragmento con el mismo renderizador, así que conserva tablas, código y enlaces. Para pasar de la selección al Markdown, cada bloque dibujado lleva `data-md-lines` con sus líneas (el `map` de markdown-it). Del texto visible y del Markdown se toma la misma «huella»: sin espacios ni signos de formato (`*_~\`#>|\[]<>&"'-=+`), y quitando del Markdown las direcciones de enlaces e imágenes, las etiquetas HTML, las entidades, las marcas de lista numerada y de tarea, y las vallas y líneas de separación. Contar caracteres de la huella dentro del bloque da la posición en el Markdown. Después se amplía a palabras completas y, en los extremos de bloque, a la línea entera (K-02).
3. **Se localiza por coincidencia exacta y contexto.** Es lo que pidió el usuario: si el texto cambia, se avisa y se muestra la copia, sin buscar parecidos que podrían marcar un texto equivocado sin que se note. El servidor calcula el estado de cada marcador (`ok`, `changed`, `missing`) leyendo el origen, porque la nota que muestra la caja no tiene por qué tener cargado un análisis de miles de líneas. La interfaz solo localiza el fragmento en el origen que está mostrando, para resaltarlo.
4. **Resaltado con `<mark>`.** Después de dibujar el origen, los nodos de texto de la zona se envuelven en `<mark class="marker-mark">`, como hacen los diagramas con su bloque. Así el resaltado admite borde, título emergente y menú contextual, y se prueba con jsdom.
5. **Bloque `marcador` con `litedd://marker/<id>`.** Se lee como una caja de código, que es como lo describió el usuario. La dirección `litedd://` hace que la importación como rama la reasigne con la misma expresión que los enlaces a notas y adjuntos (X-05).
6. **Sin recursión.** Una caja dentro del fragmento de otra solo muestra su cabecera (K-35).
7. **API.** `GET /api/markers`, `POST /api/markers`, `GET /api/markers/{id}` (con `status`), `PUT /api/markers/{id}` (nombre), `DELETE /api/markers/{id}` y `GET /api/markers/{id}/usages` (notas activas cuyo contenido incluye la dirección del marcador).

## Alternativas descartadas

- **Marcas en el propio texto** (comentarios HTML o sintaxis propia). No sirven en los ficheros de las fuentes, que son de solo lectura.
- **Copia sin comparar con el origen, o solo el texto actual.** El usuario eligió la copia con aviso.
- **Localización aproximada** (diferencias o similitud). Puede marcar otro texto sin avisar.
- **CSS Custom Highlight API.** No admite borde ni título emergente, y jsdom no la tiene.
- **Ajustar la selección a bloques enteros.** El usuario quiere poder marcar una frase.

## Consecuencias

- Un marcador de un fichero de una fuente depende del id de la fuente en este equipo: si se quita la fuente y se vuelve a añadir, o se importa en otro equipo, su caja avisa «El origen ya no existe» y muestra la copia (K-41).
- Una selección en un Markdown con construcciones raras (enlaces por referencia, notas al pie) puede no traducirse; entonces se avisa y no se crea nada.
- La constitución no cambia: todo se queda en el equipo y las fuentes solo se leen.
