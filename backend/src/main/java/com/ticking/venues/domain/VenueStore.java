package com.ticking.venues.domain;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class VenueStore {

    private final JdbcClient jdbc;
    private final ObjectMapper objectMapper;

    public List<Venue> findAll() {
        return jdbc.sql("select id, name, city, spec from venues order by name")
                .query((row, index) -> map(row))
                .list();
    }

    public Optional<Venue> find(String id) {
        return jdbc.sql("select id, name, city, spec from venues where id = ?")
                .param(id)
                .query((row, index) -> map(row))
                .optional();
    }

    /** Idempotent: the id is the key, so saving twice leaves one venue. */
    public void save(Venue venue) {
        jdbc.sql("""
                        insert into venues (id, name, city, spec) values (?, ?, ?, cast(? as jsonb))
                        on conflict (id) do update
                        set name = excluded.name, city = excluded.city, spec = excluded.spec, updated_at = now()
                        """)
                .params(venue.id(), venue.name(), venue.city(), venue.spec().toString())
                .update();
    }

    private Venue map(ResultSet row) throws SQLException {
        try {
            return new Venue(
                    row.getString("id"),
                    row.getString("name"),
                    row.getString("city"),
                    objectMapper.readTree(row.getString("spec")));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Stored venue spec is not valid JSON", exception);
        }
    }
}
