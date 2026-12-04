# Requisitos de marcadores

> Añadido por ADR-0058. Si este fichero y `ESPECIFICACION.md` difieren, manda este.

Un marcador señala una zona del texto de una nota Markdown o de un fichero `.md` de una fuente (F-21): una frase, un párrafo o un apartado entero. Se puede incluir en otras notas Markdown, donde se ve como una caja naranja con el texto marcado y un botón para ir al origen. Sirve para enlazar, desde la nota de seguimiento de un desarrollo, la parte exacta del análisis que importa.

## Crear

| ID | Requisito |
|---|---|
| K-01 | En consulta, en una nota Markdown o en un fichero `.md` de una fuente, al seleccionar texto aparece junto a la selección un botón «Marcar». El menú contextual sobre una selección también ofrece «Marcar». |
| K-02 | La selección se amplía a palabras completas y se guarda el fragmento del Markdown original que la produce, con su formato. Si empieza al principio de un bloque (párrafo, título, elemento de lista, fila de tabla, bloque de código), el fragmento incluye su marca (`#`, `-`, `|`, la valla del código); si termina al final de un bloque, llega hasta su final. Tampoco deja a medias un enlace ni un formato (`**`, `__`, `~~`, `` ` ``). Una fila de tabla va entera y con el principio de su tabla, para que se vea como tabla. Una selección que empieza o termina dentro de un diagrama o de una caja de marcador (K-30) abarca ese bloque entero. |
| K-03 | «Marcar» abre un diálogo con el nombre del marcador, que es opcional (hasta 200 caracteres). Se propone el título del apartado donde empieza el fragmento, el último título anterior en el Markdown; sin título anterior, va vacío. «Crear» lo crea y «Cancelar» o Escape no hacen nada. |
| K-04 | Al crearlo, el bloque que lo incluye en una nota (K-20) se copia al portapapeles y se avisa «Marcador creado y copiado». |
| K-05 | El marcador se guarda en la tabla `marker` de la base de datos local con su origen, su nombre, el fragmento, hasta 64 caracteres del Markdown antes y después de él (su contexto) y la fecha. El servidor solo lo crea si el origen es una nota Markdown que no está en la papelera, o un fichero `.md` de una fuente, y su contenido incluye el fragmento. El fichero de la fuente no se toca (F-50). |

## En el origen

| ID | Requisito |
|---|---|
| K-10 | En consulta, la zona marcada se ve con fondo naranja suave y borde naranja, y su título emergente dice «Marcador» y el nombre. El fragmento se busca exacto en el contenido actual; si aparece varias veces, se elige la aparición cuyo contexto coincide más. Si no aparece, no se resalta nada. En edición no hay resaltado. |
| K-11 | El menú contextual sobre una zona marcada ofrece «Copiar marcador» (copia el bloque de K-20), «Renombrar…» y «Quitar marcador». Quitar pide confirmación; si alguna nota incluye el marcador, la confirmación dice cuántas y nombra hasta cinco. |

## Incluir en una nota

| ID | Requisito |
|---|---|
| K-20 | Una nota Markdown incluye un marcador con un bloque de código de lenguaje `marcador` cuyo contenido es su dirección: <code>```marcador</code>, `litedd://marker/<id>` y <code>```</code>, cada uno en su línea. |
| K-21 | El botón «Marcador» de la barra de formato (N-20) abre un selector con búsqueda, sin distinguir mayúsculas ni acentos, por nombre, por título del origen y por texto, con los más recientes primero. Elegir uno inserta el bloque en el cursor, en líneas propias. |
| K-22 | Escribir `{{` en el editor Markdown abre un autocompletado de marcadores, filtrado por lo que se escribe después, que sustituye el `{{` y lo escrito por el bloque, en líneas propias. |
| K-23 | El bloque copiado al crear el marcador (K-04) o con «Copiar marcador» (K-11) se pega como cualquier texto. |

## La caja

| ID | Requisito |
|---|---|
| K-30 | En consulta, el bloque de K-20 se ve como una caja naranja con una cabecera, que lleva el nombre del marcador (o «Marcador» si no tiene), el origen (las madres y el título de la nota; en una fuente, la fuente, sus carpetas y el nombre del fichero) y un botón «Ir al origen». Dentro va el fragmento guardado, dibujado como Markdown (N-30): tablas, código, diagramas y enlaces. Sus casillas de tareas no se marcan, y los enlaces e imágenes relativos de un fichero de una fuente se resuelven contra ese fichero (F-22). |
| K-31 | «Ir al origen» abre el origen como un enlace a nota (N-32): con clic en la pestaña actual y con clic central en una pestaña nueva. Lo muestra en consulta, se desplaza hasta la zona marcada y la hace parpadear. Si la zona ya no se encuentra, lo abre arriba y lo avisa. |
| K-32 | Si el fragmento ya no está en el contenido actual del origen, la caja sigue mostrando la copia guardada y la cabecera avisa «El texto ya no está igual en el origen». Si el origen ya no existe (nota eliminada o en la papelera, fichero o fuente que ya no están), avisa «El origen ya no existe» y no muestra «Ir al origen». |
| K-33 | Si el marcador no existe, la caja se ve rota, en gris, con el aviso «El marcador no existe». |
| K-34 | Cada vez que se muestra la nota se pide el estado actual de sus marcadores, así que un `git pull` o un cambio en la nota de origen se ven al volver a ella. |
| K-35 | Una caja dentro del fragmento de otra muestra solo su cabecera, sin contenido. |

## Exportación

| ID | Requisito |
|---|---|
| K-40 | La exportación (X-01) incluye los marcadores cuyo origen es una nota exportada o un fichero de una fuente. Al importar reemplazando, sustituyen a los actuales. Al importar como rama, reciben identificadores nuevos, y su origen, si es una nota del archivo, y los bloques de K-20 de las notas importadas pasan a los nuevos. |
| K-41 | Un marcador de un fichero de una fuente apunta a la fuente de este equipo. Si la fuente se quita, o el marcador se importa en otro equipo, su caja avisa «El origen ya no existe» y sigue mostrando la copia guardada (K-32). |
