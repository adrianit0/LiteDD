package dev.litedd.markers;

import dev.litedd.http.ApiError;
import dev.litedd.markers.MarkerMapper.MarkerRow;
import dev.litedd.markers.MarkerMapper.Usage;
import dev.litedd.notes.Note;
import dev.litedd.notes.NoteService;
import dev.litedd.sources.SourceService;
import dev.litedd.store.Store;

import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

/**
 * Marcadores de una zona del texto de una nota Markdown o de un fichero .md de una fuente (K-01 a K-41, ADR-0058).
 * El servidor guarda el fragmento y calcula si el origen lo sigue teniendo; localizarlo en la vista es cosa de la
 * interfaz. Nunca escribe en una fuente.
 */
public final class MarkerService {

    /** K-03 */
    public static final int NAME_MAX = 200;
    /** K-05 */
    public static final int CONTEXT_MAX = 64;
    /** K-20: dirección de un marcador dentro de una nota. */
    public static final String ADDRESS = "litedd://marker/";

    private static final String SOURCE_PREFIX = "source:";

    /** K-32: ok, changed (el origen ya no incluye el fragmento) o missing (el origen ya no existe). */
    public record Marker(String id, String originId, String name, String fragment, String prefix, String suffix,
                         String createdAt, String status) {
    }

    public record CreateRequest(String originId, String name, String fragment, String prefix, String suffix) {
    }

    private final Store store;
    private final NoteService notes;
    private final SourceService sources;
    private final Clock clock;

    public MarkerService(Store store, NoteService notes, SourceService sources, Clock clock) {
        this.store = store;
        this.notes = notes;
        this.sources = sources;
        this.clock = clock;
    }

    /** K-21: los más recientes primero, sin estado. */
    public List<MarkerRow> list() {
        return store.read(s -> s.getMapper(MarkerMapper.class).selectAll());
    }

    /** K-32, K-34: el marcador con el estado de su origen en este momento. */
    public Marker get(String id) {
        MarkerRow row = store.read(s -> s.getMapper(MarkerMapper.class).select(id));
        if (row == null) {
            throw notFound();
        }
        String content = originContent(row.originId());
        String status = content == null ? "missing" : content.contains(row.fragment()) ? "ok" : "changed";
        return new Marker(row.id(), row.originId(), row.name(), row.fragment(), row.prefix(), row.suffix(), row.createdAt(), status);
    }

    /** K-05: solo si el origen existe, es Markdown y tiene el fragmento. */
    public Marker create(CreateRequest req) {
        if (req == null || req.originId() == null || req.fragment() == null || req.fragment().isBlank()) {
            throw new ApiError(400, "invalid_marker", "Falta el origen o el texto del marcador");
        }
        String name = name(req.name());
        String content = originContent(req.originId());
        if (content == null) {
            throw new ApiError(404, "not_found", "El origen del marcador no existe o no es Markdown");
        }
        if (!content.contains(req.fragment())) {
            throw new ApiError(400, "fragment_not_found", "El texto seleccionado no se encuentra en el origen");
        }
        MarkerRow row = new MarkerRow(UUID.randomUUID().toString(), req.originId(), name, req.fragment(),
                context(req.prefix(), true), context(req.suffix(), false),
                clock.instant().truncatedTo(ChronoUnit.MILLIS).toString());
        store.write(s -> {
            s.getMapper(MarkerMapper.class).insert(row);
            return null;
        });
        return new Marker(row.id(), row.originId(), row.name(), row.fragment(), row.prefix(), row.suffix(), row.createdAt(), "ok");
    }

    /** K-11 */
    public Marker rename(String id, String name) {
        String clean = name(name);
        int changed = store.write(s -> s.getMapper(MarkerMapper.class).rename(id, clean));
        if (changed == 0) {
            throw notFound();
        }
        return get(id);
    }

    /** K-11 */
    public void delete(String id) {
        int deleted = store.write(s -> s.getMapper(MarkerMapper.class).delete(id));
        if (deleted == 0) {
            throw notFound();
        }
    }

    /** K-11: notas que incluyen el marcador. */
    public List<Usage> usages(String id) {
        return store.read(s -> s.getMapper(MarkerMapper.class).selectUsages(ADDRESS + id));
    }

    /** Contenido Markdown del origen, o null si no existe, está en la papelera o no es Markdown. */
    private String originContent(String originId) {
        try {
            if (originId.startsWith(SOURCE_PREFIX)) {
                String rest = originId.substring(SOURCE_PREFIX.length());
                int colon = rest.indexOf(':');
                if (colon <= 0) {
                    return null;
                }
                SourceService.SourceFile file = sources.file(rest.substring(0, colon), rest.substring(colon + 1));
                return "md".equals(file.kind()) ? file.content() : null;
            }
            Note note = notes.get(originId);
            return "md".equals(note.type()) ? note.content() : null;
        } catch (ApiError e) {
            return null;
        }
    }

    private static String name(String raw) {
        String name = raw == null ? "" : raw.strip();
        if (name.length() > NAME_MAX) {
            throw new ApiError(400, "name_too_long", "El nombre no puede pasar de " + NAME_MAX + " caracteres");
        }
        return name;
    }

    /** K-05: el contexto anterior se queda con el final; el posterior, con el principio. */
    private static String context(String raw, boolean before) {
        if (raw == null) {
            return "";
        }
        if (raw.length() <= CONTEXT_MAX) {
            return raw;
        }
        return before ? raw.substring(raw.length() - CONTEXT_MAX) : raw.substring(0, CONTEXT_MAX);
    }

    private static ApiError notFound() {
        return new ApiError(404, "not_found", "El marcador no existe");
    }
}
