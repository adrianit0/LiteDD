-- K-05 (ADR-0058): marcadores de una zona del texto de una nota Markdown o de un fichero .md de una fuente.
-- origin_id es el id de la nota o source:<idFuente>:<ruta>, sin clave ajena: al borrar el origen, la caja sigue
-- mostrando la copia guardada (K-32).
CREATE TABLE marker (
  id         TEXT PRIMARY KEY,
  origin_id  TEXT NOT NULL,
  name       TEXT NOT NULL DEFAULT '',
  fragment   TEXT NOT NULL,
  prefix     TEXT NOT NULL DEFAULT '',
  suffix     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX marker_origin ON marker (origin_id);
