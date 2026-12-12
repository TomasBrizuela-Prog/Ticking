package com.ticking;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** What was sold before performances existed still belongs to the right one afterwards. */
@Testcontainers
class PerformanceMigrationTests {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    private static final String EVENT = "'00000000-0000-0000-0000-000000000001'";
    private static final String HOLD = "'00000000-0000-0000-0000-000000000002'";
    private static final String ORDER = "'00000000-0000-0000-0000-000000000003'";
    private static final String USER = "'00000000-0000-0000-0000-000000000004'";

    @Test
    void movesExistingSalesToTheirPerformance() throws SQLException {
        migrateTo("11");
        try (Connection connection = DriverManager.getConnection(
                        POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
                Statement sql = connection.createStatement()) {
            sql.execute("insert into events (id, organization_id, name, venue_name, starts_at) values ("
                    + EVENT + ", " + USER + ", 'Show', 'Hall', '2027-01-01T00:00:00Z')");
            sql.execute("insert into event_performances (event_id, starts_at) values ("
                    + EVENT + ", '2027-01-02T00:00:00Z'), (" + EVENT + ", '2027-01-01T00:00:00Z')");
            sql.execute("insert into holds (id, user_id, event_id, idempotency_key, status, expires_at) values ("
                    + HOLD + ", " + USER + ", " + EVENT + ", 'key', 'SOLD', now())");
            sql.execute("insert into seat_claims (event_id, seat_id, hold_id, sector_id, sector_name, gate, price)"
                    + " values (" + EVENT + ", 'seat', " + HOLD + ", 'north', 'North', 'A', 100)");
            sql.execute("insert into orders (id, user_id, event_id, hold_id, status, total, service_fee,"
                    + " event_name, venue_label, starts_at, expires_at) values (" + ORDER + ", " + USER + ", "
                    + EVENT + ", " + HOLD + ", 'PAID', 100, 9, 'Show', 'Hall', '2027-01-01T00:00:00Z', now())");

            migrateTo("latest");

            String first = "(select id from event_performances where starts_at = '2027-01-01T00:00:00Z')";
            assertThat(count(sql, "seat_claims where performance_id = " + first)).isOne();
            assertThat(count(sql, "holds where performance_id = " + first)).isOne();
            assertThat(count(sql, "orders where performance_id = " + first)).isOne();
        }
    }

    private static void migrateTo(String version) {
        Flyway.configure()
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .target(MigrationVersion.fromVersion(version))
                .load()
                .migrate();
    }

    private static int count(Statement sql, String from) throws SQLException {
        try (ResultSet rows = sql.executeQuery("select count(*) from " + from)) {
            rows.next();
            return rows.getInt(1);
        }
    }
}
