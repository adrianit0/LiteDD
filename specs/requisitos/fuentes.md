# Requisitos de fuentes de solo lectura

> Añadido por ADR-0056. Si este fichero y `ESPECIFICACION.md` difieren, manda este.

Una fuente es una carpeta del equipo que LiteDD muestra en el árbol, con sus subcarpetas y ficheros, como notas de solo lectura. Sirve para consultar documentación en Markdown que vive fuera de LiteDD, como un repositorio que se actualiza con `git pull`. LiteDD nunca escribe, mueve ni borra nada dentro de una fuente.

## Añadir y quitar

| ID | Requisito |
|---|---|
| F-01 | «Añadir fuente…», al final del menú «+ Nuevo» del panel y separado del resto, abre el selector de carpetas del sistema: zenity en Ubuntu y el diálogo de carpetas de Windows en desarrollo. Cancelar no hace nada. La carpeta elegida se añade como fuente al final de las demás. La interfaz nunca envía una ruta: el servidor añade la carpeta que devuelve el selector. Si la carpeta ya es una fuente, lo avisa y no la repite. Si el selector no está disponible, lo avisa (ADR-0056). |
| F-02 | Puede haber varias fuentes. El menú contextual de una fuente ofrece «Quitar fuente», que tras confirmar la quita de LiteDD sin tocar la carpeta, y cierra las pestañas de sus ficheros. |
| F-03 | Las fuentes se guardan en la tabla `source` de la base de datos local. No entran en la exportación (X-01) ni las cambia la importación, porque son rutas de este equipo. |

## Árbol

| ID | Requisito |
|---|---|
| F-10 | Cada fuente es un nodo raíz del árbol, arriba del todo y antes de las notas, en el orden en que se añadieron, con el nombre de la carpeta y la ruta completa en el título emergente. El bloque de las fuentes lleva una franja naranja a la izquierda y un fondo naranja suave, que indican que es de solo lectura. |
| F-11 | Dentro de una fuente, las carpetas son nodos de tipo «folder», los ficheros `.md` (sin distinguir mayúsculas) son notas Markdown y el resto de ficheros son de tipo «file». Primero van las carpetas y después los ficheros, cada grupo por nombre sin distinguir mayúsculas ni acentos. El título es el nombre del fichero; el de un `.md` va sin la extensión. |
| F-12 | Se omiten los ficheros y carpetas cuyo nombre empieza por punto, como `.git`, y los enlaces simbólicos. |
| F-13 | Las carpetas y las fuentes empiezan plegadas, y su plegado se recuerda como el de las notas (N-01). «Contraer todo» (N-09) también las pliega. |
| F-14 | El árbol de las fuentes se lee del disco al cargar la aplicación, cada vez que la ventana recupera el foco y con «Actualizar» en el menú contextual de la fuente. Así aparecen los ficheros nuevos tras un `git pull` sin hacer nada más. |
| F-15 | Si la carpeta de una fuente ya no existe o no se puede leer, la fuente se ve atenuada, sin hijas, y su título emergente lo dice. |
| F-16 | Los nodos de una fuente no se arrastran, no se renombran, no se eliminan ni se mueven con el teclado, y no se puede soltar una nota sobre ellos. Su menú contextual solo ofrece: en la fuente, «Actualizar», «Mostrar en carpeta» y «Quitar fuente»; en una carpeta, «Mostrar en carpeta»; en un fichero `.md`, «Crear copia en…» y «Mostrar en carpeta»; en otro fichero, «Mostrar en carpeta». |
| F-17 | De cada fuente se leen como mucho 20 000 carpetas y ficheros, por niveles. Si tiene más, el resto no se muestra y el título emergente de la fuente lo avisa, para que elegir por error una carpeta enorme no bloquee el árbol. |

## Abrir un fichero

| ID | Requisito |
|---|---|
| F-20 | Clic en un fichero lo abre en una pestaña como una nota (P-02, P-03, P-14): provisional, en el panel con el foco (P-17) y restaurada con la sesión (P-09). Cada vez que se abre o se pulsa «Actualizar», se lee del disco. Clic en una carpeta o en una fuente solo la despliega o la pliega. |
| F-21 | Un fichero `.md` se ve como una nota Markdown en consulta (N-30, N-34, N-35). Sus casillas de tareas no se pueden marcar. No hay modo edición: Ctrl+E no hace nada. |
| F-22 | En un fichero `.md`, un enlace relativo a otro fichero de la misma fuente lo abre en LiteDD (con clic central, en pestaña nueva), y una imagen relativa de la misma fuente se ve. Un enlace o imagen relativo que sale de la fuente o no existe se muestra roto (N-91). |
| F-23 | Un fichero de tipo «file» se ve según su contenido: una imagen PNG, JPEG, GIF, WebP o SVG se ve como imagen y se amplía en el visor (N-35); un fichero de texto (UTF-8 válido, sin caracteres nulos) se ve como texto plano en letra monoespaciada; cualquier otro, o un fichero de más de 10 MB, muestra solo su nombre, tamaño y fecha de modificación. |
| F-24 | La cabecera de un fichero muestra la ruta (la fuente y sus carpetas), el nombre, la fecha de modificación y una marca «Solo lectura», y solo los botones «Actualizar», «Crear copia en…» (solo en los `.md`) y «Mostrar en carpeta». No hay «Editar», «Guardar», «Historial», «Eliminar», favorita, «Importante», «Obsoleta», etiquetas ni descripción. |
| F-25 | Si el fichero ya no existe al abrirlo o actualizarlo, se avisa y se cierra su pestaña. |

## Acciones

| ID | Requisito |
|---|---|
| F-30 | «Crear copia en…» abre un selector de destino con búsqueda, como «Mover a…» (N-64), que incluye la raíz. Crea, al final de la madre elegida, una nota Markdown con el nombre del fichero sin `.md` como título y el contenido del fichero en ese momento, y la abre en una pestaña. La nota es independiente del fichero: los enlaces e imágenes relativos se copian como texto (ADR-0056). |
| F-31 | «Mostrar en carpeta» abre el gestor de ficheros del sistema en la carpeta que contiene el fichero o la carpeta, con él seleccionado si el gestor lo permite; en una fuente, su carpeta se muestra así en la que la contiene. |

## Búsqueda

| ID | Requisito |
|---|---|
| F-40 | La búsqueda del panel (N-70) y la búsqueda rápida (N-73) encuentran los ficheros de las fuentes por su nombre, por prefijo de palabra, sin distinguir mayúsculas ni acentos, con su ruta en la fuente. No se busca en su contenido. En la búsqueda del panel van antes de las notas y desaparecen si hay algún filtro activo (N-72). |
| F-41 | Los ficheros de las fuentes no se ofrecen en el autocompletado `[[` (N-90), en «Mover a…» (N-64) ni en los selectores de nota de los workflows. |

## Seguridad

| ID | Requisito |
|---|---|
| F-50 | Ninguna ruta de la API escribe, mueve ni borra en una fuente. El servidor solo lee ficheros que estén dentro de una fuente registrada: la ruta pedida se normaliza, se rechaza si sale de la fuente, si pasa por un nombre que empieza por punto o si es un enlace simbólico (404). |
