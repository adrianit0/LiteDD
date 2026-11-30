# ADR-0056: Fuentes de solo lectura

- Estado: aceptada (2026-11-30)
- Requisitos: F-01 a F-50 (nuevos, `requisitos/fuentes.md`)
- Relacionada: ADR-0016, ADR-0017, ADR-0036, ADR-0053

## Contexto

En el trabajo del usuario la documentación del proyecto se ha pasado de Confluence a un repositorio de Bitbucket en Markdown, que el usuario clona y actualiza cada día con `git pull`. Quiere consultarla desde LiteDD como si fueran notas, sin poder modificarla.

Petición del usuario (2026-11-30): «Añadir fuente» elige una carpeta del equipo y la muestra con sus carpetas y documentos en el árbol, siempre arriba y con una barra naranja que indica que es de solo lectura. Las carpetas son de tipo «folder» y los ficheros que no son `.md`, de tipo «file». Un fichero abierto no tiene «Editar», «Eliminar» ni nada que lo modifique a él o a sus metadatos (etiquetas, obsoleta, importante, mover). Sí tiene «Crear copia en…», que crea una nota Markdown en LiteDD con su contenido, y «Mostrar en carpeta».

Respuestas del usuario (2026-11-30):
- La carpeta se elige con el diálogo nativo del sistema.
- Puede haber varias fuentes.
- Un fichero que no es `.md` se ve como texto si es de texto, como imagen si es una imagen y, si no, solo con sus datos.
- La búsqueda encuentra los ficheros de las fuentes solo por su nombre.

Plan aprobado por el usuario (2026-11-30), que añade lo que la petición no decía: enlaces e imágenes relativos, refresco al recuperar el foco y que las fuentes no se exporten.

## Decisión

1. **Selector nativo en el servidor.** La ventana es una página de Chrome y no puede dar la ruta completa de una carpeta. `POST /api/sources/pick` abre `zenity --file-selection --directory` en Linux y, en Windows (solo desarrollo, ADR-0004), un `FolderBrowserDialog` con PowerShell. La carpeta que devuelve se añade directamente: la API nunca recibe una ruta, así que nadie puede registrar por ella una carpeta cualquiera.
2. **Tabla `source` (V010).** Guarda id, ruta absoluta, posición y fecha. Son rutas de este equipo, así que no viajan en la exportación ni las toca la importación (F-03). V010 también reconstruye `tab` sin la clave ajena a `note`, para que la sesión pueda guardar pestañas de ficheros (F-20). La sesión devuelve solo las de notas activas o de fuentes que siguen registradas, así que una nota eliminada sigue sin volver (N-54).
3. **Nada se indexa ni se copia.** El árbol se recorre del disco en cada `GET /api/sources/tree` y cada fichero se lee al abrirlo. No hay caché que se quede vieja tras un `git pull`. La interfaz pide el árbol al cargar, al recuperar la ventana el foco y con «Actualizar» (F-14). Una carpeta de documentación tiene cientos de ficheros, no millones, y recorrerla es inmediato.
4. **Identidad de los nodos.** `source:<idFuente>:<ruta relativa con />`. La raíz es `source:<idFuente>:`. Con ella el fichero se abre en las pestañas como una nota, se guarda en la sesión (P-09) y su plegado en `ui.collapsed`. Las fuentes empiezan plegadas, así que su plegado se guarda al revés, en `ui.sourcesExpanded`.
5. **El árbol de notas no cambia.** Los nodos de las fuentes viven en un almacén aparte y se pintan como primeras filas del mismo árbol virtualizado. Así no llegan a la búsqueda del servidor, a `[[`, a «Mover a…», a los workflows ni a las operaciones de mover (F-41).
6. **Contención de rutas (F-50).** El servidor resuelve la ruta relativa contra la carpeta de la fuente, la normaliza y comprueba que sigue dentro. Rechaza `..`, los nombres que empiezan por punto y los enlaces simbólicos, con `NOFOLLOW_LINKS`. Todo es de lectura: no hay ruta de escritura sobre una fuente.
7. **Contenido de un fichero.** `GET /api/sources/{id}/file?path=` devuelve `kind`: `md`, `text`, `image` o `binary`, con su tamaño y fecha y, en `md` y `text`, el texto. Las imágenes se piden por `GET /api/sources/{id}/raw?path=` con el token y se muestran como URL `data:` (ADR-0016). Un fichero de más de 10 MB es `binary`.
8. **Enlaces relativos (F-22).** En un `.md` de una fuente, `render.ts` resuelve las direcciones relativas contra la carpeta del fichero. Un enlace a un fichero de la fuente se convierte en enlace a ese nodo y se abre como una nota. Una imagen se carga por `raw`. Lo que sale de la fuente se marca roto.
9. **Crear copia en… (F-30).** `POST /api/sources/{id}/copy` con `path` y `parentId` crea la nota con título y contenido en una sola transacción (`NoteService.createWithContent`). Solo para `.md`. Los enlaces relativos se quedan como texto, porque la nota ya no está junto a los ficheros.
10. **Mostrar en carpeta (F-31).** En Linux, la interfaz D-Bus `org.freedesktop.FileManager1.ShowItems` (`dbus-send`), que Nautilus atiende seleccionando el fichero. Si falla, `xdg-open` de la carpeta que lo contiene. En Windows, `explorer /select,`.
11. **Búsqueda por nombre (F-40).** La hace la interfaz sobre los nodos que ya tiene, con la misma normalización de mayúsculas y acentos que el resto de búsquedas por título.

## Alternativas descartadas

- **Escribir o pegar la ruta, o un explorador propio.** El usuario prefirió el diálogo nativo. Además, cualquiera de las dos obligaría a aceptar rutas por la API.
- **Indexar los ficheros en FTS5.** El usuario solo quiere buscar por nombre, e indexar exige reindexar tras cada `git pull`.
- **Vigilar la carpeta con `WatchService`.** Releer al recuperar el foco cubre el caso del `git pull` sin hilos ni recursos abiertos.
- **Copiar las imágenes relativas como adjuntos al crear la copia.** No se pidió.

## Consecuencias

- En Ubuntu, «Añadir fuente…» necesita zenity, que viene con el escritorio GNOME. Si falta, se avisa.
- La constitución no cambia: LiteDD solo lee ficheros del propio equipo, y nada sale de él.
