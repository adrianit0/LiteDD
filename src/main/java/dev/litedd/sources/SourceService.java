package dev.litedd.sources;

import dev.litedd.http.ApiError;
import dev.litedd.sources.SourceMapper.SourceRow;
import dev.litedd.store.Store;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.text.Collator;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Fuentes de solo lectura (F-01 a F-50, ADR-0056): carpetas del equipo que se muestran como notas. Solo lee: no hay
 * ningún método que escriba, mueva o borre dentro de una fuente (F-50).
 */
public final class SourceService {

    /** F-23: un fichero mayor no se lee; se muestran solo sus datos. */
    public static final long MAX_FILE_BYTES = 10L * 1024 * 1024;
    /** F-17: entradas que se leen como mucho por fuente. */
    public static final int MAX_ENTRIES = 20_000;
    private static final Set<String> IMAGES = Set.of("png", "jpg", "jpeg", "gif", "webp", "svg");
    private static final LinkOption[] NO_FOLLOW = {LinkOption.NOFOLLOW_LINKS};

    /** Una fuente registrada. missing: la carpeta ya no existe o no se puede leer (F-15). */
    public record Source(String id, String path, String name, boolean missing) {
    }

    /**
     * Nodo del árbol de una fuente (F-10, F-11).
     *
     * @param id       source:&lt;idFuente&gt;:&lt;ruta relativa con /&gt;; la raíz, source:&lt;idFuente&gt;:
     * @param parentId null en la raíz
     * @param path     ruta relativa a la fuente, con /; vacía en la raíz
     * @param kind     source, folder, md o file
     * @param missing  F-15: solo en la raíz
     * @param truncated F-17: solo en la raíz, si tenía más entradas de las que se leen
     * @param location F-10: ruta absoluta de la carpeta, solo en la raíz; null en los demás
     */
    public record SourceNode(String id, String parentId, String sourceId, String path, String kind, String title,
                             boolean missing, boolean truncated, String location) {
    }

    /**
     * Un fichero leído (F-21, F-23).
     *
     * @param kind    md, text, image o binary
     * @param content texto en md y text; null en los demás
     */
    public record SourceFile(String id, String sourceId, String path, String title, String kind, long size,
                             String modifiedAt, String content) {
    }

    private final Store store;
    private final Clock clock;
    private final int maxEntries;
    private final Collator collator = Collator.getInstance(Locale.forLanguageTag("es"));

    public SourceService(Store store, Clock clock) {
        this(store, clock, MAX_ENTRIES);
    }

    SourceService(Store store, Clock clock, int maxEntries) {
        this.store = store;
        this.clock = clock;
        this.maxEntries = maxEntries;
        // Sin distinguir mayúsculas ni acentos (F-11).
        collator.setStrength(Collator.PRIMARY);
    }

    public List<Source> list() {
        return rows().stream().map(r -> {
            Path root = Path.of(r.path());
            return new Source(r.id(), r.path(), name(root), !Files.isDirectory(root, NO_FOLLOW));
        }).toList();
    }

    /** F-01: añade la carpeta al final; 409 si ya es una fuente. */
    public Source add(Path folder) {
        Path root;
        try {
            root = folder.toRealPath();
        } catch (IOException e) {
            throw new ApiError(400, "invalid_source", "La carpeta no existe: " + folder);
        }
        if (!Files.isDirectory(root)) {
            throw new ApiError(400, "invalid_source", "No es una carpeta: " + root);
        }
        String path = root.toString();
        return store.write(s -> {
            SourceMapper m = s.getMapper(SourceMapper.class);
            if (m.selectAll().stream().anyMatch(r -> r.path().equals(path))) {
                throw new ApiError(409, "source_exists", "La carpeta ya es una fuente: " + path);
            }
            SourceRow row = new SourceRow(UUID.randomUUID().toString(), path, m.nextPosition(), Instant.now(clock).toString());
            m.insert(row);
            return new Source(row.id(), path, name(root), false);
        });
    }

    /** F-02: quita la fuente de LiteDD sin tocar la carpeta. */
    public void remove(String id) {
        int deleted = store.write(s -> s.getMapper(SourceMapper.class).delete(id));
        if (deleted == 0) {
            throw notFound();
        }
    }

    /** F-10 a F-17: los nodos de todas las fuentes, leídos del disco. */
    public List<SourceNode> tree() {
        List<SourceNode> nodes = new ArrayList<>();
        for (SourceRow row : rows()) {
            Path root = Path.of(row.path());
            String rootId = nodeId(row.id(), "");
            int start = nodes.size();
            nodes.add(null);
            boolean missing = !Files.isDirectory(root, NO_FOLLOW);
            boolean truncated = !missing && walk(row.id(), root, nodes);
            nodes.set(start, new SourceNode(rootId, null, row.id(), "", "source", name(root), missing, truncated, row.path()));
        }
        return nodes;
    }

    /** Recorre la carpeta en anchura; true si se cortó en MAX_ENTRIES (F-17). */
    private boolean walk(String sourceId, Path root, List<SourceNode> out) {
        Deque<String> pending = new ArrayDeque<>();
        pending.add("");
        int count = 0;
        while (!pending.isEmpty()) {
            String dir = pending.poll();
            List<Entry> entries = entries(root.resolve(dir));
            for (Entry e : entries) {
                if (count++ >= maxEntries) {
                    return true;
                }
                String rel = dir.isEmpty() ? e.name : dir + "/" + e.name;
                String kind = e.folder ? "folder" : isMarkdown(e.name) ? "md" : "file";
                String title = "md".equals(kind) ? e.name.substring(0, e.name.length() - 3) : e.name;
                out.add(new SourceNode(nodeId(sourceId, rel), nodeId(sourceId, dir), sourceId, rel, kind, title, false, false, null));
                if (e.folder) {
                    pending.add(rel);
                }
            }
        }
        return false;
    }

    private record Entry(String name, boolean folder) {
    }

    /** F-11, F-12: carpetas primero y después ficheros, por nombre; sin ocultos ni enlaces simbólicos. */
    private List<Entry> entries(Path dir) {
        List<Entry> list = new ArrayList<>();
        try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir)) {
            for (Path p : stream) {
                String name = p.getFileName().toString();
                if (name.startsWith(".")) {
                    continue;
                }
                BasicFileAttributes a;
                try {
                    a = Files.readAttributes(p, BasicFileAttributes.class, NO_FOLLOW);
                } catch (IOException e) {
                    continue;
                }
                if (a.isSymbolicLink() || a.isOther()) {
                    continue;
                }
                list.add(new Entry(name, a.isDirectory()));
            }
        } catch (IOException | UncheckedIOException e) {
            return List.of();
        }
        Comparator<Entry> byName = (x, y) -> {
            int c = collator.compare(x.name, y.name);
            return c != 0 ? c : x.name.compareTo(y.name);
        };
        list.sort(Comparator.comparing((Entry e) -> !e.folder).thenComparing(byName));
        return list;
    }

    /** F-21, F-23: lee un fichero de la fuente. */
    public SourceFile file(String sourceId, String path) {
        Path file = resolve(sourceId, path);
        BasicFileAttributes a = attributes(file);
        if (!a.isRegularFile()) {
            throw notFound();
        }
        String name = file.getFileName().toString();
        String rel = clean(path);
        String id = nodeId(sourceId, rel);
        String modified = a.lastModifiedTime().toInstant().toString();
        boolean md = isMarkdown(name);
        String title = md ? name.substring(0, name.length() - 3) : name;
        if (!md && IMAGES.contains(extension(name))) {
            return new SourceFile(id, sourceId, rel, title, "image", a.size(), modified, null);
        }
        String text = a.size() > MAX_FILE_BYTES ? null : text(file);
        if (text == null) {
            return new SourceFile(id, sourceId, rel, title, "binary", a.size(), modified, null);
        }
        return new SourceFile(id, sourceId, rel, title, md ? "md" : "text", a.size(), modified, text);
    }

    /** F-22, F-23: la ruta de un fichero de la fuente para enviar sus bytes; 404 si es grande o no es un fichero. */
    public Path raw(String sourceId, String path) {
        Path file = resolve(sourceId, path);
        BasicFileAttributes a = attributes(file);
        if (!a.isRegularFile() || a.size() > MAX_FILE_BYTES) {
            throw notFound();
        }
        return file;
    }

    /** F-31: la carpeta o el fichero, que debe existir. */
    public Path existing(String sourceId, String path) {
        Path target = resolve(sourceId, path);
        attributes(target);
        return target;
    }

    /** Tipo MIME de una imagen por su extensión (F-23). */
    public static String mime(String name) {
        return switch (extension(name)) {
            case "png" -> "image/png";
            case "jpg", "jpeg" -> "image/jpeg";
            case "gif" -> "image/gif";
            case "webp" -> "image/webp";
            case "svg" -> "image/svg+xml";
            default -> "application/octet-stream";
        };
    }

    /**
     * F-50: la ruta dentro de la fuente. Se rechaza (404) si sale de ella, si algún nombre empieza por punto, si
     * algún tramo es un enlace simbólico o si no es una ruta relativa con /.
     */
    Path resolve(String sourceId, String path) {
        SourceRow row = rows().stream().filter(r -> r.id().equals(sourceId)).findFirst().orElseThrow(SourceService::notFound);
        Path root = Path.of(row.path());
        Path current = root;
        String rel = clean(path);
        if (!rel.isEmpty()) {
            for (String segment : rel.split("/", -1)) {
                if (segment.isEmpty() || segment.startsWith(".") || segment.indexOf('\\') >= 0 || segment.indexOf(':') >= 0
                        || segment.indexOf('\0') >= 0) {
                    throw notFound();
                }
                current = current.resolve(segment);
                if (Files.isSymbolicLink(current)) {
                    throw notFound();
                }
            }
        }
        Path normalized = current.normalize();
        if (!normalized.startsWith(root) || !Files.exists(normalized, NO_FOLLOW)) {
            throw notFound();
        }
        return normalized;
    }

    private static String clean(String path) {
        return path == null ? "" : path;
    }

    private static BasicFileAttributes attributes(Path p) {
        try {
            return Files.readAttributes(p, BasicFileAttributes.class, NO_FOLLOW);
        } catch (IOException e) {
            throw notFound();
        }
    }

    /** F-23: texto si es UTF-8 válido sin caracteres nulos; null si no. Sin la marca BOM. */
    private static String text(Path file) {
        byte[] bytes;
        try {
            bytes = Files.readAllBytes(file);
        } catch (IOException e) {
            throw notFound();
        }
        for (byte b : bytes) {
            if (b == 0) {
                return null;
            }
        }
        try {
            String s = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
            return s.startsWith("﻿") ? s.substring(1) : s;
        } catch (CharacterCodingException e) {
            return null;
        }
    }

    private List<SourceRow> rows() {
        return store.read(s -> s.getMapper(SourceMapper.class).selectAll());
    }

    static String nodeId(String sourceId, String rel) {
        return "source:" + sourceId + ":" + rel;
    }

    static boolean isMarkdown(String name) {
        return name.length() > 3 && name.toLowerCase(Locale.ROOT).endsWith(".md");
    }

    private static String extension(String name) {
        int dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static String name(Path root) {
        Path name = root.getFileName();
        return name == null ? root.toString() : name.toString();
    }

    private static ApiError notFound() {
        return new ApiError(404, "not_found", "El fichero no existe o no está en la fuente");
    }
}
