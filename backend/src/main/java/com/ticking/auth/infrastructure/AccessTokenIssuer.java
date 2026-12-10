package com.ticking.auth.infrastructure;

import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

/**
 * Issues short-lived access tokens. They carry roles, not permissions, so the mapping stays in
 * {@link Role}. A role change takes effect on the next refresh.
 */
@Component
public class AccessTokenIssuer {

    static final String ISSUER = "ticking";

    private final JwtEncoder encoder;
    private final Duration lifetime;

    AccessTokenIssuer(JwtEncoder encoder, @Value("${ticking.auth.access-token-ttl}") Duration lifetime) {
        this.encoder = encoder;
        this.lifetime = lifetime;
    }

    public Duration lifetime() {
        return lifetime;
    }

    public String issue(User user) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(ISSUER)
                .subject(user.getId().toString())
                .issuedAt(now)
                .expiresAt(now.plus(lifetime))
                .claim("roles", user.getRoles().stream().map(Role::name).sorted().toList())
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }
}
