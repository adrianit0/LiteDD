package dev.litedd.markers;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

/** Tabla marker: marcadores (K-05, ADR-0058). */
public interface MarkerMapper {

    record MarkerRow(String id, String originId, String name, String fragment, String prefix, String suffix, String createdAt) {
    }

    record Usage(String id, String title) {
    }

    String COLUMNS = "id, origin_id AS originId, name, fragment, prefix, suffix, created_at AS createdAt";

    @Select("SELECT " + COLUMNS + " FROM marker ORDER BY created_at DESC, rowid DESC")
    List<MarkerRow> selectAll();

    @Select("SELECT " + COLUMNS + " FROM marker WHERE id = #{id}")
    MarkerRow select(@Param("id") String id);

    @Insert("""
            INSERT INTO marker (id, origin_id, name, fragment, prefix, suffix, created_at)
            VALUES (#{id}, #{originId}, #{name}, #{fragment}, #{prefix}, #{suffix}, #{createdAt})""")
    void insert(MarkerRow row);

    @Update("UPDATE marker SET name = #{name} WHERE id = #{id}")
    int rename(@Param("id") String id, @Param("name") String name);

    @Delete("DELETE FROM marker WHERE id = #{id}")
    int delete(@Param("id") String id);

    @Delete("DELETE FROM marker")
    void deleteAll();

    /** K-11: notas Markdown activas cuyo contenido incluye la dirección del marcador. */
    @Select("""
            SELECT id, title FROM note
            WHERE deleted_at IS NULL AND type = 'md' AND instr(content, #{address}) > 0
            ORDER BY title COLLATE NOCASE, rid""")
    List<Usage> selectUsages(@Param("address") String address);
}
