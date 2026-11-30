package dev.litedd.sources;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.litedd.http.ApiError;
import dev.litedd.http.HttpServer;
import dev.litedd.notes.NoteService;
import dev.litedd.notes.NotesApi;
import dev.litedd.session.SessionApi;
import dev.litedd.store.Store;
import dev.litedd.transfer.Backups;
import dev.litedd.transfer.Exporter;
import dev.litedd.transfer.Importer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.ServerSocket;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assumptions.assumeThat;

/** Fuentes de solo lectura (F-01 a F-50, ADR-0056). */
class SourcesApiTest {

    private static final String TOKEN = "test-token-0123456789abcdefghijklmnop";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 0};

    @TempDir
    Path dir;
    Path docs;
    Store store;
    HttpServer server;
    HttpClient client = HttpClient.newHttpClient();
    int port;
    /** Lo que devolverá el selector en la próxima llamada; null = cancelar. */
    Path picked;
    RuntimeException pickerError;
    final List<Path> revealed = new ArrayList<>();

    @BeforeEach
    void start() throws IOException {
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort();
        }
        docs = Files.createDirectories(dir.resolve("docs"));
        store = Store.open(dir.resolve("litedd.db"), dir.resolve("backups"));
        NoteService notes = new NoteService(store);
        FolderPicker picker = () -> {
            if (pickerError != null) {
                throw pickerError;
            }
            return Optional.ofNullable(picked);
        };
        server = new HttpServer(port, TOKEN, List.of(new NotesApi(notes), new SessionApi(store),
                new SourcesApi(new SourceService(store, Clock.systemUTC(), 50), notes, picker, revealed::add))).start();
    }

    @AfterEach
    void stop() {
        server.stop();
        store.close();
    }

    private String addSource(Path folder) throws Exception {
        picked = folder;
        Res r = call("POST", "/api/sources/pick", null);
        assertThat(r.status).isEqualTo(201);
        return r.json.get("id").asText();
    }

    private static void write(Path file, String text) throws IOException {
        Files.createDirectories(file.getParent());
        Files.writeString(file, text);
    }

    private static String q(String path) {
        return URLEncoder.encode(path, StandardCharsets.UTF_8);
    }

    @Test
    void f01_pick_adds_the_folder_and_cancel_does_nothing() throws Exception {
        String id = addSource(docs);
        JsonNode list = call("GET", "/api/sources", null).json;
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("id").asText()).isEqualTo(id);
        assertThat(list.get(0).get("name").asText()).isEqualTo("docs");
        assertThat(list.get(0).get("path").asText()).isEqualTo(docs.toRealPath().toString());

        picked = null;
        assertThat(call("POST", "/api/sources/pick", null).status).isEqualTo(204);
        assertThat(call("GET", "/api/sources", null).json).hasSize(1);
    }

    @Test
    void f01_the_same_folder_is_not_added_twice() throws Exception {
        addSource(docs);
        picked = docs;
        Res again = call("POST", "/api/sources/pick", null);
        assertThat(again.status).isEqualTo(409);
        assertThat(again.json.get("code").asText()).isEqualTo("source_exists");
    }

    @Test
    void f01_without_picker_reports_it() throws Exception {
        pickerError = new ApiError(500, "picker_unavailable", "No se pudo abrir el selector de carpetas");
        Res r = call("POST", "/api/sources/pick", null);
        assertThat(r.status).isEqualTo(500);
        assertThat(r.json.get("code").asText()).isEqualTo("picker_unavailable");
    }

    @Test
    void f01_the_picker_commands_do_not_take_a_path() {
        assertThat(FolderPicker.zenityCommand()).containsSubsequence("zenity", "--file-selection", "--directory");
        assertThat(FolderPicker.powershellCommand().getLast()).contains("FolderBrowserDialog");
    }

    @Test
    void f02_remove_leaves_the_folder_untouched() throws Exception {
        write(docs.resolve("a.md"), "# A");
        String id = addSource(docs);
        assertThat(call("DELETE", "/api/sources/" + id, null).status).isEqualTo(204);
        assertThat(call("GET", "/api/sources", null).json).isEmpty();
        assertThat(Files.readString(docs.resolve("a.md"))).isEqualTo("# A");
        assertThat(call("DELETE", "/api/sources/" + id, null).status).isEqualTo(404);
    }

    @Test
    void f03_sources_are_not_exported_nor_replaced_by_an_import() throws Exception {
        addSource(docs);
        Clock clock = Clock.systemUTC();
        byte[] zip = new Exporter(store, clock).export();
        assertThat(new String(zip, StandardCharsets.ISO_8859_1)).doesNotContain(docs.toRealPath().toString());
        new Importer(store, new Backups(store, dir.resolve("backups"), clock), clock, Importer.MAX_BYTES)
                .importZip(new ByteArrayInputStream(zip), Importer.Mode.REPLACE);
        assertThat(call("GET", "/api/sources", null).json).hasSize(1);
    }

    @Test
    void f10_f11_f12_tree_with_folders_first_by_name_without_hidden_entries() throws Exception {
        write(docs.resolve("zeta.md"), "z");
        write(docs.resolve("Álamo.MD"), "a");
        write(docs.resolve("build.gradle"), "x");
        write(docs.resolve("guías/intro.md"), "i");
        write(docs.resolve("anexos/img.png"), "p");
        write(docs.resolve(".git/config"), "c");
        write(docs.resolve(".oculto.md"), "o");
        String id = addSource(docs);

        JsonNode tree = call("GET", "/api/sources/tree", null).json;
        List<String> rows = new ArrayList<>();
        tree.forEach(n -> rows.add(n.get("kind").asText() + " " + n.get("path").asText() + " «" + n.get("title").asText() + "»"));
        assertThat(rows).containsExactly(
                "source  «docs»",
                "folder anexos «anexos»",
                "folder guías «guías»",
                "md Álamo.MD «Álamo»",
                "file build.gradle «build.gradle»",
                "md zeta.md «zeta»",
                "file anexos/img.png «img.png»",
                "md guías/intro.md «intro»");
        JsonNode root = tree.get(0);
        assertThat(root.get("id").asText()).isEqualTo("source:" + id + ":");
        assertThat(root.get("parentId").isNull()).isTrue();
        assertThat(root.get("location").asText()).isEqualTo(docs.toRealPath().toString());
        assertThat(tree.get(1).get("location").isNull()).isTrue();
        assertThat(tree.get(7).get("id").asText()).isEqualTo("source:" + id + ":guías/intro.md");
        assertThat(tree.get(7).get("parentId").asText()).isEqualTo("source:" + id + ":guías");
        assertThat(tree.get(1).get("parentId").asText()).isEqualTo("source:" + id + ":");
    }

    @Test
    void f12_symbolic_links_are_skipped() throws Exception {
        write(dir.resolve("fuera/secreto.md"), "s");
        try {
            Files.createSymbolicLink(docs.resolve("enlace"), dir.resolve("fuera"));
        } catch (IOException | UnsupportedOperationException e) {
            assumeThat(false).as("el sistema no permite crear enlaces simbólicos").isTrue();
        }
        String id = addSource(docs);
        assertThat(call("GET", "/api/sources/tree", null).json).hasSize(1);
        assertThat(call("GET", "/api/sources/" + id + "/file?path=" + q("enlace/secreto.md"), null).status).isEqualTo(404);
    }

    @Test
    void f14_the_tree_is_read_from_disk_on_every_request() throws Exception {
        addSource(docs);
        assertThat(call("GET", "/api/sources/tree", null).json).hasSize(1);
        write(docs.resolve("nuevo.md"), "n");
        assertThat(call("GET", "/api/sources/tree", null).json).hasSize(2);
    }

    @Test
    void f15_a_missing_folder_is_marked() throws Exception {
        Path gone = Files.createDirectories(dir.resolve("gone"));
        addSource(gone);
        Files.delete(gone);
        JsonNode tree = call("GET", "/api/sources/tree", null).json;
        assertThat(tree).hasSize(1);
        assertThat(tree.get(0).get("missing").asBoolean()).isTrue();
        assertThat(call("GET", "/api/sources", null).json.get(0).get("missing").asBoolean()).isTrue();
    }

    @Test
    void f17_at_most_the_entry_limit_is_read() throws Exception {
        for (int i = 0; i < 60; i++) {
            write(docs.resolve("f" + i + ".txt"), "x");
        }
        addSource(docs);
        JsonNode tree = call("GET", "/api/sources/tree", null).json;
        assertThat(tree).hasSize(51);
        assertThat(tree.get(0).get("truncated").asBoolean()).isTrue();
    }

    @Test
    void f20_tabs_of_source_files_are_kept_in_the_session_while_the_source_exists() throws Exception {
        write(docs.resolve("a.md"), "a");
        String id = addSource(docs);
        String body = "{\"tabs\":[{\"id\":\"t1\",\"noteId\":\"source:" + id + ":a.md\",\"mode\":\"view\",\"active\":true},"
                + "{\"id\":\"t2\",\"noteId\":\"source:otra:a.md\",\"mode\":\"view\",\"active\":false}]}";
        JsonNode tabs = call("PUT", "/api/session", body).json.get("tabs");
        assertThat(tabs).hasSize(1);
        assertThat(tabs.get(0).get("noteId").asText()).isEqualTo("source:" + id + ":a.md");
        call("DELETE", "/api/sources/" + id, null);
        assertThat(call("GET", "/api/session", null).json.get("tabs")).isEmpty();
    }

    @Test
    void f21_f23_file_kinds() throws Exception {
        write(docs.resolve("guía.md"), "﻿# Guía\n");
        write(docs.resolve("conf.yml"), "clave: valor ñ\n");
        Files.write(docs.resolve("logo.png"), PNG);
        Files.write(docs.resolve("datos.bin"), new byte[] {1, 0, 2});
        Files.write(docs.resolve("latin1.txt"), new byte[] {'c', 'a', (byte) 0xF1, 'a'});
        String id = addSource(docs);

        JsonNode md = call("GET", "/api/sources/" + id + "/file?path=" + q("guía.md"), null).json;
        assertThat(md.get("kind").asText()).isEqualTo("md");
        assertThat(md.get("title").asText()).isEqualTo("guía");
        assertThat(md.get("content").asText()).isEqualTo("# Guía\n");
        assertThat(md.get("id").asText()).isEqualTo("source:" + id + ":guía.md");
        assertThat(md.get("modifiedAt").asText()).isNotEmpty();

        JsonNode text = call("GET", "/api/sources/" + id + "/file?path=conf.yml", null).json;
        assertThat(text.get("kind").asText()).isEqualTo("text");
        assertThat(text.get("content").asText()).isEqualTo("clave: valor ñ\n");

        JsonNode image = call("GET", "/api/sources/" + id + "/file?path=logo.png", null).json;
        assertThat(image.get("kind").asText()).isEqualTo("image");
        assertThat(image.get("content").isNull()).isTrue();
        HttpResponse<byte[]> raw = raw("/api/sources/" + id + "/raw?path=logo.png");
        assertThat(raw.statusCode()).isEqualTo(200);
        assertThat(raw.headers().firstValue("Content-Type")).hasValueSatisfying(v -> assertThat(v).startsWith("image/png"));
        assertThat(raw.body()).isEqualTo(PNG);

        assertThat(call("GET", "/api/sources/" + id + "/file?path=datos.bin", null).json.get("kind").asText()).isEqualTo("binary");
        JsonNode latin = call("GET", "/api/sources/" + id + "/file?path=latin1.txt", null).json;
        assertThat(latin.get("kind").asText()).isEqualTo("binary");
        assertThat(latin.get("size").asLong()).isEqualTo(4);
    }

    @Test
    void f25_a_file_that_no_longer_exists_is_404() throws Exception {
        write(docs.resolve("a.md"), "a");
        String id = addSource(docs);
        Files.delete(docs.resolve("a.md"));
        assertThat(call("GET", "/api/sources/" + id + "/file?path=a.md", null).status).isEqualTo(404);
        assertThat(call("GET", "/api/sources/" + id + "/file?path=", null).status).isEqualTo(404);
    }

    @Test
    void f30_copy_creates_an_independent_markdown_note() throws Exception {
        write(docs.resolve("guías/Despliegue.md"), "# Pasos\n\n![](img/a.png)\n");
        write(docs.resolve("conf.yml"), "a: 1");
        String id = addSource(docs);
        String parent = call("POST", "/api/notes", "{\"parentId\":null,\"type\":\"md\",\"title\":\"Docs\"}").json.get("id").asText();

        Res copy = call("POST", "/api/sources/" + id + "/copy", "{\"path\":\"guías/Despliegue.md\",\"parentId\":\"" + parent + "\"}");
        assertThat(copy.status).isEqualTo(201);
        assertThat(copy.json.get("title").asText()).isEqualTo("Despliegue");
        assertThat(copy.json.get("type").asText()).isEqualTo("md");
        assertThat(copy.json.get("parentId").asText()).isEqualTo(parent);
        assertThat(copy.json.get("content").asText()).isEqualTo("# Pasos\n\n![](img/a.png)\n");

        Files.writeString(docs.resolve("guías/Despliegue.md"), "cambiado");
        String noteId = copy.json.get("id").asText();
        assertThat(call("GET", "/api/notes/" + noteId, null).json.get("content").asText()).startsWith("# Pasos");

        Res root = call("POST", "/api/sources/" + id + "/copy", "{\"path\":\"guías/Despliegue.md\",\"parentId\":null}");
        assertThat(root.json.get("parentId").isNull()).isTrue();

        Res notMd = call("POST", "/api/sources/" + id + "/copy", "{\"path\":\"conf.yml\",\"parentId\":null}");
        assertThat(notMd.status).isEqualTo(400);
        assertThat(notMd.json.get("code").asText()).isEqualTo("not_markdown");
    }

    @Test
    void f31_reveal_shows_the_file_or_the_source() throws Exception {
        write(docs.resolve("guías/a.md"), "a");
        String id = addSource(docs);
        assertThat(call("POST", "/api/sources/" + id + "/reveal", "{\"path\":\"guías/a.md\"}").status).isEqualTo(204);
        assertThat(call("POST", "/api/sources/" + id + "/reveal", "{\"path\":\"\"}").status).isEqualTo(204);
        assertThat(revealed).containsExactly(docs.toRealPath().resolve("guías").resolve("a.md"), docs.toRealPath());
        assertThat(call("POST", "/api/sources/" + id + "/reveal", "{\"path\":\"no.md\"}").status).isEqualTo(404);
    }

    @Test
    void f50_paths_outside_the_source_are_refused() throws Exception {
        write(dir.resolve("secreto.md"), "s");
        write(docs.resolve(".git/config"), "c");
        write(docs.resolve("a.md"), "a");
        String id = addSource(docs);
        for (String path : List.of("../secreto.md", "a.md/../../secreto.md", ".git/config", "./a.md", "guías//a.md",
                docs.getParent().resolve("secreto.md").toString(), "..\\secreto.md", "/etc/passwd")) {
            assertThat(call("GET", "/api/sources/" + id + "/file?path=" + q(path), null).status).as(path).isEqualTo(404);
            assertThat(raw("/api/sources/" + id + "/raw?path=" + q(path)).statusCode()).as(path).isEqualTo(404);
            assertThat(call("POST", "/api/sources/" + id + "/copy", "{\"path\":" + JSON.writeValueAsString(path) + ",\"parentId\":null}")
                    .status).as(path).isEqualTo(404);
        }
        assertThat(call("GET", "/api/sources/otra/file?path=a.md", null).status).isEqualTo(404);
        assertThat(revealed).isEmpty();
    }

    @Test
    void f50_no_route_writes_into_a_source() throws Exception {
        write(docs.resolve("a.md"), "a");
        String id = addSource(docs);
        for (String method : List.of("PUT", "DELETE", "PATCH")) {
            call(method, "/api/sources/" + id + "/file?path=a.md", "{\"content\":\"x\"}");
        }
        call("POST", "/api/sources/" + id + "/file?path=a.md", "{\"content\":\"x\"}");
        assertThat(Files.readString(docs.resolve("a.md"))).isEqualTo("a");
        try (var files = Files.list(docs)) {
            assertThat(files.toList()).containsExactly(docs.resolve("a.md"));
        }
    }

    private record Res(int status, JsonNode json) {
    }

    private Res call(String method, String path, String body) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("X-LiteDD-Token", TOKEN)
                .header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        HttpResponse<String> r = client.send(b.build(), HttpResponse.BodyHandlers.ofString());
        JsonNode json = null;
        if (!r.body().isEmpty()) {
            try {
                json = JSON.readTree(r.body());
            } catch (IOException e) {
                json = null;
            }
        }
        return new Res(r.statusCode(), json);
    }

    private HttpResponse<byte[]> raw(String path) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).header("X-LiteDD-Token", TOKEN).GET().build();
        return client.send(req, HttpResponse.BodyHandlers.ofByteArray());
    }
}
