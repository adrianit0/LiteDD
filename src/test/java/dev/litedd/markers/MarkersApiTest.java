package dev.litedd.markers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.litedd.http.HttpServer;
import dev.litedd.notes.Note;
import dev.litedd.notes.NoteService;
import dev.litedd.notes.NotesApi;
import dev.litedd.sources.FolderPicker;
import dev.litedd.sources.SourceService;
import dev.litedd.sources.SourcesApi;
import dev.litedd.store.Store;
import dev.litedd.transfer.Backups;
import dev.litedd.transfer.Exporter;
import dev.litedd.transfer.Importer;
import dev.litedd.transfer.Importer.Mode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/** Marcadores (K-01 a K-41, ADR-0058). */
class MarkersApiTest {

    private static final String TOKEN = "test-token-0123456789abcdefghijklmnop";
    private static final ObjectMapper JSON = new ObjectMapper();

    @TempDir
    Path dir;
    Path docs;
    Store store;
    NoteService notes;
    HttpServer server;
    HttpClient client = HttpClient.newHttpClient();
    int port;
    Path picked;

    @BeforeEach
    void start() throws IOException {
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort();
        }
        docs = Files.createDirectories(dir.resolve("docs"));
        store = Store.open(dir.resolve("litedd.db"), dir.resolve("backups"));
        notes = new NoteService(store);
        SourceService sources = new SourceService(store, Clock.systemUTC());
        FolderPicker picker = () -> Optional.ofNullable(picked);
        server = new HttpServer(port, TOKEN, List.of(new NotesApi(notes), new SourcesApi(sources, notes, picker, p -> { }),
                new MarkersApi(new MarkerService(store, notes, sources, Clock.systemUTC())))).start();
    }

    @AfterEach
    void stop() {
        server.stop();
        store.close();
    }

    private Note mdNote(String title, String content) {
        Note n = notes.create(null, "md", title);
        return notes.save(n.id(), title, content, n.version());
    }

    private JsonNode create(String originId, String name, String fragment) throws Exception {
        ObjectNode body = JSON.createObjectNode().put("originId", originId).put("name", name).put("fragment", fragment)
                .put("prefix", "").put("suffix", "");
        Res r = call("POST", "/api/markers", body.toString());
        assertThat(r.status).as(String.valueOf(r.json)).isEqualTo(201);
        return r.json;
    }

    @Test
    void k05_creates_a_marker_of_a_markdown_note_and_lists_it() throws Exception {
        Note origin = mdNote("Análisis", "# Pagos\n\nEl importe se **redondea** a dos decimales.\n");
        JsonNode m = create(origin.id(), " Redondeo ", "se **redondea** a dos");
        assertThat(m.get("name").asText()).isEqualTo("Redondeo");
        assertThat(m.get("status").asText()).isEqualTo("ok");

        JsonNode list = call("GET", "/api/markers", null).json;
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("originId").asText()).isEqualTo(origin.id());
        assertThat(list.get(0).get("fragment").asText()).isEqualTo("se **redondea** a dos");
    }

    @Test
    void k05_rejects_a_fragment_that_is_not_in_the_origin() throws Exception {
        Note origin = mdNote("Análisis", "Texto");
        Res r = call("POST", "/api/markers", JSON.createObjectNode().put("originId", origin.id()).put("fragment", "otro").toString());
        assertThat(r.status).isEqualTo(400);
        assertThat(r.json.get("code").asText()).isEqualTo("fragment_not_found");
    }

    @Test
    void k05_rejects_an_origin_that_is_not_an_active_markdown_note() throws Exception {
        Note sql = notes.create(null, "sql", "Consulta");
        sql = notes.save(sql.id(), "Consulta", "SELECT 1", sql.version());
        Res r = call("POST", "/api/markers", JSON.createObjectNode().put("originId", sql.id()).put("fragment", "SELECT").toString());
        assertThat(r.status).isEqualTo(404);

        Note trashed = mdNote("Vieja", "Texto");
        notes.delete(trashed.id(), false);
        r = call("POST", "/api/markers", JSON.createObjectNode().put("originId", trashed.id()).put("fragment", "Texto").toString());
        assertThat(r.status).isEqualTo(404);
    }

    @Test
    void k05_keeps_only_64_characters_of_context() throws Exception {
        Note origin = mdNote("A", "x");
        String longText = "a".repeat(100) + "b";
        Res r = call("POST", "/api/markers", JSON.createObjectNode().put("originId", origin.id()).put("fragment", "x")
                .put("prefix", longText).put("suffix", "c" + "d".repeat(100)).toString());
        assertThat(r.json.get("prefix").asText()).hasSize(64).endsWith("ab");
        assertThat(r.json.get("suffix").asText()).hasSize(64).startsWith("cd");
    }

    @Test
    void k03_the_name_is_optional_and_has_a_maximum() throws Exception {
        Note origin = mdNote("A", "texto");
        assertThat(create(origin.id(), "", "texto").get("name").asText()).isEmpty();
        Res r = call("POST", "/api/markers", JSON.createObjectNode().put("originId", origin.id()).put("fragment", "texto")
                .put("name", "n".repeat(201)).toString());
        assertThat(r.status).isEqualTo(400);
    }

    @Test
    void k05_k32_markers_of_a_source_file_and_their_status() throws Exception {
        Files.writeString(docs.resolve("analisis.md"), "# Pedidos\n\nUn pedido tiene líneas.\n");
        picked = docs;
        String sourceId = call("POST", "/api/sources/pick", null).json.get("id").asText();
        String origin = "source:" + sourceId + ":analisis.md";
        JsonNode m = create(origin, "Pedidos", "Un pedido tiene líneas.");
        String id = m.get("id").asText();

        assertThat(call("GET", "/api/markers/" + id, null).json.get("status").asText()).isEqualTo("ok");
        // F-50: el fichero no se toca.
        assertThat(Files.readString(docs.resolve("analisis.md"))).isEqualTo("# Pedidos\n\nUn pedido tiene líneas.\n");

        // K-34: tras un git pull que cambia el texto, la caja avisa y guarda la copia.
        Files.writeString(docs.resolve("analisis.md"), "# Pedidos\n\nUn pedido tiene varias líneas.\n");
        JsonNode changed = call("GET", "/api/markers/" + id, null).json;
        assertThat(changed.get("status").asText()).isEqualTo("changed");
        assertThat(changed.get("fragment").asText()).isEqualTo("Un pedido tiene líneas.");

        Files.delete(docs.resolve("analisis.md"));
        assertThat(call("GET", "/api/markers/" + id, null).json.get("status").asText()).isEqualTo("missing");

        // K-41: la fuente quitada deja el origen sin existir.
        Files.writeString(docs.resolve("analisis.md"), "Un pedido tiene líneas.");
        call("DELETE", "/api/sources/" + sourceId, null);
        assertThat(call("GET", "/api/markers/" + id, null).json.get("status").asText()).isEqualTo("missing");
    }

    @Test
    void k32_status_of_a_note_origin_that_changes_or_goes_to_the_trash() throws Exception {
        Note origin = mdNote("A", "uno dos tres");
        String id = create(origin.id(), "", "dos").get("id").asText();
        notes.save(origin.id(), "A", "uno tres", notes.get(origin.id()).version());
        assertThat(call("GET", "/api/markers/" + id, null).json.get("status").asText()).isEqualTo("changed");
        notes.delete(origin.id(), false);
        assertThat(call("GET", "/api/markers/" + id, null).json.get("status").asText()).isEqualTo("missing");
    }

    @Test
    void k33_unknown_marker_is_404() throws Exception {
        assertThat(call("GET", "/api/markers/no-existe", null).status).isEqualTo(404);
    }

    @Test
    void k11_rename_usages_and_delete() throws Exception {
        Note origin = mdNote("Análisis", "texto marcado");
        String id = create(origin.id(), "Antes", "marcado").get("id").asText();
        Res renamed = call("PUT", "/api/markers/" + id, JSON.createObjectNode().put("name", "Después").toString());
        assertThat(renamed.json.get("name").asText()).isEqualTo("Después");

        mdNote("Seguimiento", "Ver:\n\n```marcador\nlitedd://marker/" + id + "\n```\n");
        mdNote("Otra", "sin marcador");
        JsonNode usages = call("GET", "/api/markers/" + id + "/usages", null).json;
        assertThat(usages).hasSize(1);
        assertThat(usages.get(0).get("title").asText()).isEqualTo("Seguimiento");

        assertThat(call("DELETE", "/api/markers/" + id, null).status).isEqualTo(204);
        assertThat(call("GET", "/api/markers/" + id, null).status).isEqualTo(404);
        assertThat(call("DELETE", "/api/markers/" + id, null).status).isEqualTo(404);
    }

    @Test
    void k40_markers_are_exported_and_imported_as_a_branch_with_new_ids() throws Exception {
        Note origin = mdNote("Análisis", "texto marcado");
        String id = create(origin.id(), "Zona", "marcado").get("id").asText();
        String sourceMarker = "source:otra:doc.md";
        store.write(s -> {
            s.getMapper(MarkerMapper.class).insert(new MarkerMapper.MarkerRow("m-fuente", sourceMarker, "", "x", "", "", "2026-12-04T00:00:00Z"));
            s.getMapper(MarkerMapper.class).insert(new MarkerMapper.MarkerRow("m-huerfano", "nota-borrada", "", "x", "", "", "2026-12-04T00:00:00Z"));
            return null;
        });
        mdNote("Seguimiento", "```marcador\nlitedd://marker/" + id + "\n```\n");

        byte[] zip = new Exporter(store, Clock.systemUTC()).export();
        Importer importer = new Importer(store, new Backups(store, dir.resolve("backups"), Clock.systemUTC()), Clock.systemUTC(),
                Importer.MAX_BYTES);
        importer.importZip(new ByteArrayInputStream(zip), Mode.BRANCH);

        List<MarkerMapper.MarkerRow> all = store.read(s -> s.getMapper(MarkerMapper.class).selectAll());
        // Los dos originales, el huérfano (no se exporta) y dos importados.
        assertThat(all).hasSize(5);
        MarkerMapper.MarkerRow imported = all.stream().filter(m -> m.name().equals("Zona") && !m.id().equals(id)).findFirst().orElseThrow();
        assertThat(imported.originId()).isNotEqualTo(origin.id());
        assertThat(notes.get(imported.originId()).title()).isEqualTo("Análisis");
        assertThat(all.stream().filter(m -> m.originId().equals(sourceMarker))).hasSize(2);

        String follow = notes.tree().stream().filter(n -> n.title().equals("Seguimiento")).map(n -> notes.get(n.id()).content())
                .filter(c -> !c.contains(id)).findFirst().orElseThrow();
        assertThat(follow).contains("litedd://marker/" + imported.id());

        // Reemplazar: solo quedan los del archivo.
        importer.importZip(new ByteArrayInputStream(zip), Mode.REPLACE);
        List<MarkerMapper.MarkerRow> replaced = store.read(s -> s.getMapper(MarkerMapper.class).selectAll());
        assertThat(replaced).extracting(MarkerMapper.MarkerRow::id)
                .containsExactlyInAnyOrder(id, "m-fuente");
    }

    private record Res(int status, JsonNode json) {
    }

    private Res call(String method, String path, String body) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("X-LiteDD-Token", TOKEN)
                .header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        HttpResponse<String> r = client.send(b.build(), HttpResponse.BodyHandlers.ofString());
        JsonNode json = r.body().isEmpty() ? null : JSON.readTree(r.body());
        return new Res(r.statusCode(), json);
    }
}
