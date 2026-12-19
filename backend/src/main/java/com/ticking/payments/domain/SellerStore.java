package com.ticking.payments.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Seller connections and the authorizations waiting to come back. */
@Repository
@RequiredArgsConstructor
public class SellerStore {

    private static final String SELECT = """
            select organization_id, mp_user_id, access_token, refresh_token, public_key, status, expires_at,
                   connected_by, connected_at
            from seller_connections
            """;

    private final JdbcClient jdbc;

    public Optional<SellerConnection> find(UUID organizationId) {
        return jdbc.sql(SELECT + "where organization_id = ?")
                .param(organizationId)
                .query(SellerStore::map)
                .optional();
    }

    /** The organization of a Mercado Pago account, if exactly one is connected to it. */
    public Optional<UUID> organizationOfAccount(String mpUserId) {
        List<UUID> found = jdbc.sql("select organization_id from seller_connections where mp_user_id = ?")
                .param(mpUserId)
                .query(UUID.class)
                .list();
        return found.size() == 1 ? Optional.of(found.getFirst()) : Optional.empty();
    }

    public void save(SellerConnection connection) {
        jdbc.sql("""
                        insert into seller_connections (organization_id, mp_user_id, access_token, refresh_token,
                            public_key, status, expires_at, connected_by)
                        values (?, ?, ?, ?, ?, 'CONNECTED', ?, ?)
                        on conflict (organization_id) do update set
                            mp_user_id = excluded.mp_user_id, access_token = excluded.access_token,
                            refresh_token = excluded.refresh_token, public_key = excluded.public_key,
                            status = 'CONNECTED', expires_at = excluded.expires_at,
                            connected_by = excluded.connected_by, connected_at = now(), updated_at = now()
                        """)
                .params(connection.organizationId(), connection.mpUserId(), connection.encryptedAccessToken(),
                        connection.encryptedRefreshToken(), connection.publicKey(),
                        Timestamp.from(connection.expiresAt()), connection.connectedBy())
                .update();
    }

    public boolean delete(UUID organizationId) {
        return jdbc.sql("delete from seller_connections where organization_id = ?")
                        .param(organizationId)
                        .update()
                == 1;
    }

    /** Working connections that expire before a moment. */
    public List<UUID> expiringBefore(Instant moment) {
        return jdbc.sql("""
                        select organization_id from seller_connections
                        where status = 'CONNECTED' and expires_at < ? order by expires_at
                        """)
                .param(Timestamp.from(moment))
                .query(UUID.class)
                .list();
    }

    /** Locks a connection that still expires before a moment, unless someone else is renewing it. */
    public Optional<SellerConnection> lockExpiring(UUID organizationId, Instant moment) {
        return jdbc.sql(SELECT + """
                        where organization_id = ? and status = 'CONNECTED' and expires_at < ?
                        for update skip locked
                        """)
                .params(organizationId, Timestamp.from(moment))
                .query(SellerStore::map)
                .optional();
    }

    public void renew(UUID organizationId, String accessToken, String refreshToken, Instant expiresAt) {
        jdbc.sql("""
                        update seller_connections
                        set access_token = ?, refresh_token = ?, expires_at = ?, updated_at = now()
                        where organization_id = ?
                        """)
                .params(accessToken, refreshToken, Timestamp.from(expiresAt), organizationId)
                .update();
    }

    public void markBroken(UUID organizationId) {
        jdbc.sql("update seller_connections set status = 'BROKEN', updated_at = now() where organization_id = ?")
                .param(organizationId)
                .update();
    }

    public void startAuthorization(
            String stateHash, UUID organizationId, UUID userId, String encryptedVerifier, Instant expiresAt) {
        jdbc.sql("delete from seller_authorizations where expires_at < now()").update();
        jdbc.sql("""
                        insert into seller_authorizations
                            (state_hash, organization_id, user_id, code_verifier, expires_at)
                        values (?, ?, ?, ?, ?)
                        """)
                .params(stateHash, organizationId, userId, encryptedVerifier, Timestamp.from(expiresAt))
                .update();
    }

    /** Uses up the authorization of a state: empty if it is unknown, expired, used or someone else's. */
    public Optional<Authorization> consume(String stateHash, UUID userId) {
        return jdbc.sql("""
                        update seller_authorizations set used_at = now()
                        where state_hash = ? and user_id = ? and used_at is null and expires_at > now()
                        returning organization_id, code_verifier
                        """)
                .params(stateHash, userId)
                .query((row, index) -> new Authorization(
                        row.getObject("organization_id", UUID.class), row.getString("code_verifier")))
                .optional();
    }

    public record Authorization(UUID organizationId, String encryptedVerifier) {}

    private static SellerConnection map(ResultSet row, int index) throws SQLException {
        return new SellerConnection(
                row.getObject("organization_id", UUID.class),
                row.getString("mp_user_id"),
                row.getString("access_token"),
                row.getString("refresh_token"),
                row.getString("public_key"),
                SellerConnection.Status.valueOf(row.getString("status")),
                row.getTimestamp("expires_at").toInstant(),
                row.getObject("connected_by", UUID.class),
                row.getTimestamp("connected_at").toInstant());
    }
}
