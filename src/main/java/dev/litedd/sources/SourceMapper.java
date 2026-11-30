package dev.litedd.sources;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** Tabla source: fuentes de solo lectura (F-01, ADR-0056). */
public interface SourceMapper {

    record SourceRow(String id, String path, int position, String createdAt) {
    }

    @Select("SELECT id, path, position, created_at AS createdAt FROM source ORDER BY position")
    List<SourceRow> selectAll();

    @Select("SELECT COALESCE(MAX(position) + 1, 0) FROM source")
    int nextPosition();

    @Insert("INSERT INTO source (id, path, position, created_at) VALUES (#{id}, #{path}, #{position}, #{createdAt})")
    void insert(SourceRow row);

    @Delete("DELETE FROM source WHERE id = #{id}")
    int delete(@Param("id") String id);
}
