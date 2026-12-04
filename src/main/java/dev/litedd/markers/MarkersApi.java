package dev.litedd.markers;

import dev.litedd.http.ApiRoutes;
import io.javalin.config.RoutesConfig;

/** Rutas /api/markers: marcadores (K-01 a K-41, ADR-0058). */
public final class MarkersApi implements ApiRoutes {

    record RenameRequest(String name) {
    }

    private final MarkerService markers;

    public MarkersApi(MarkerService markers) {
        this.markers = markers;
    }

    @Override
    public void register(RoutesConfig routes) {
        routes.get("/api/markers", ctx -> ctx.json(markers.list()));
        routes.post("/api/markers", ctx -> ctx.status(201).json(markers.create(ctx.bodyAsClass(MarkerService.CreateRequest.class))));
        routes.get("/api/markers/{id}", ctx -> ctx.json(markers.get(ctx.pathParam("id"))));
        routes.put("/api/markers/{id}", ctx -> ctx.json(markers.rename(ctx.pathParam("id"), ctx.bodyAsClass(RenameRequest.class).name())));
        routes.delete("/api/markers/{id}", ctx -> {
            markers.delete(ctx.pathParam("id"));
            ctx.status(204);
        });
        routes.get("/api/markers/{id}/usages", ctx -> ctx.json(markers.usages(ctx.pathParam("id"))));
    }
}
