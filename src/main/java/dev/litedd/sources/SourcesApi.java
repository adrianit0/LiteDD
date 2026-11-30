package dev.litedd.sources;

import dev.litedd.http.ApiError;
import dev.litedd.http.ApiRoutes;
import dev.litedd.notes.NoteService;
import io.javalin.config.RoutesConfig;
import io.javalin.http.Context;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.function.Consumer;

/** Rutas /api/sources: fuentes de solo lectura (F-01 a F-50, ADR-0056). Ninguna escribe en una fuente. */
public final class SourcesApi implements ApiRoutes {

    record CopyRequest(String path, String parentId) {
    }

    record PathRequest(String path) {
    }

    private final SourceService sources;
    private final NoteService notes;
    private final FolderPicker picker;
    private final Consumer<Path> reveal;

    public SourcesApi(SourceService sources, NoteService notes, FolderPicker picker, Consumer<Path> reveal) {
        this.sources = sources;
        this.notes = notes;
        this.picker = picker;
        this.reveal = reveal;
    }

    @Override
    public void register(RoutesConfig routes) {
        routes.get("/api/sources", ctx -> ctx.json(sources.list()));

        // F-01: la ruta la da el selector del sistema, nunca la petición.
        routes.post("/api/sources/pick", ctx -> {
            var folder = picker.pick();
            if (folder.isEmpty()) {
                ctx.status(204);
                return;
            }
            ctx.status(201).json(sources.add(folder.get()));
        });

        routes.get("/api/sources/tree", ctx -> ctx.json(sources.tree()));

        routes.delete("/api/sources/{id}", ctx -> {
            sources.remove(ctx.pathParam("id"));
            ctx.status(204);
        });

        routes.get("/api/sources/{id}/file", ctx -> ctx.json(sources.file(ctx.pathParam("id"), path(ctx))));

        routes.get("/api/sources/{id}/raw", ctx -> {
            Path file = sources.raw(ctx.pathParam("id"), path(ctx));
            byte[] bytes;
            try {
                bytes = Files.readAllBytes(file);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
            ctx.header("Cache-Control", "no-store").contentType(SourceService.mime(file.getFileName().toString())).result(bytes);
        });

        // F-30: solo de un .md; la nota es independiente del fichero.
        routes.post("/api/sources/{id}/copy", ctx -> {
            CopyRequest req = ctx.bodyAsClass(CopyRequest.class);
            SourceService.SourceFile file = sources.file(ctx.pathParam("id"), req.path());
            if (!"md".equals(file.kind())) {
                throw new ApiError(400, "not_markdown", "Solo se puede copiar un fichero Markdown");
            }
            ctx.status(201).json(notes.createWithContent(req.parentId(), "md", file.title(), file.content()));
        });

        routes.post("/api/sources/{id}/reveal", ctx -> {
            PathRequest req = ctx.bodyAsClass(PathRequest.class);
            Path target = sources.existing(ctx.pathParam("id"), req.path());
            try {
                reveal.accept(target);
            } catch (RuntimeException e) {
                throw new ApiError(500, "open_failed", "No se pudo abrir el gestor de ficheros");
            }
            ctx.status(204);
        });
    }

    private static String path(Context ctx) {
        String path = ctx.queryParam("path");
        return path == null ? "" : path;
    }
}
