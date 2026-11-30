-- F-01, F-03 (ADR-0056): fuentes de solo lectura, carpetas de este equipo. No se exportan.
CREATE TABLE source (
  id         TEXT PRIMARY KEY,
  path       TEXT NOT NULL UNIQUE,
  position   INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- F-20: las pestañas de la sesión (P-09) pueden ser de ficheros de una fuente (source:<id>:<ruta>), que no están
-- en note. Se reconstruye tab sin la clave ajena; la sesión solo devuelve las de notas activas o fuentes existentes.
CREATE TABLE tab_new (
  id       TEXT PRIMARY KEY,
  note_id  TEXT NOT NULL,
  position INTEGER NOT NULL,
  active   INTEGER NOT NULL DEFAULT 0,
  mode     TEXT NOT NULL CHECK (mode IN ('view','edit')),
  state    TEXT
);
INSERT INTO tab_new (id, note_id, position, active, mode, state)
  SELECT id, note_id, position, active, mode, state FROM tab;
DROP TABLE tab;
ALTER TABLE tab_new RENAME TO tab;
