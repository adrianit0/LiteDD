package dev.litedd.transfer;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/** manifest.json del ZIP exportado (X-02). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record Manifest(int formatVersion, String appVersion, String exportedAt, List<Note> notes, List<Attachment> attachments,
                       @JsonInclude(JsonInclude.Include.NON_EMPTY) List<Constant> constants,
                       @JsonInclude(JsonInclude.Include.NON_EMPTY) List<Marker> markers) {

    public static final int FORMAT_VERSION = 1;

    /**
     * description (N-07) falta en los archivos anteriores; se importa como vacía. statementId y statementKind solo
     * aparecen en las hijas de una nota XML MyBatis (M-50). obsolete, replacedBy y lastRunAt (N-82, N-86, N-88) faltan en
     * los archivos anteriores a ADR-0046, e importantUntil (N-89) en los anteriores a ADR-0047.
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Note(String id, String parentId, int position, String type, String title, String description, List<String> tags,
                       boolean favorite, String createdAt, String updatedAt, String file,
                       @JsonInclude(JsonInclude.Include.NON_NULL) String statementId,
                       @JsonInclude(JsonInclude.Include.NON_NULL) String statementKind,
                       boolean obsolete,
                       @JsonInclude(JsonInclude.Include.NON_NULL) String replacedBy,
                       @JsonInclude(JsonInclude.Include.NON_NULL) String lastRunAt,
                       @JsonInclude(JsonInclude.Include.NON_NULL) String importantUntil) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Attachment(String id, String noteId, String name, String mime, String file) {
    }

    /** K-40: marcador; falta en los archivos anteriores a ADR-0058. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Marker(String id, String originId, String name, String fragment, String prefix, String suffix, String createdAt) {
    }

    /** M-68: constante Java con valor; falta en los archivos anteriores. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Constant(String name, String value) {
    }
}
