package com.ticking.payments.domain;

import com.ticking.shared.api.Schedulers;
import com.ticking.payments.api.OpenSales;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.api.SellerEvents;
import com.ticking.shared.api.ApiException;
import com.ticking.shared.api.AuditLog;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Connecting, renewing and disconnecting the accounts of the sellers. */
@Slf4j
@Service
public class SellerConnections {

    private static final Duration AUTHORIZATION_LIFE = Duration.ofMinutes(10);
    /** Tokens are renewed this long before they expire. */
    private static final Duration RENEW_BEFORE = Duration.ofDays(30);
    /** A provider that does not answer breaks the connection only this close to expiry. */
    private static final Duration LAST_RESORT = Duration.ofDays(3);
    private static final String SUBJECT = "organization";

    private final SellerStore sellers;
    private final SecretCipher cipher;
    private final ObjectProvider<MarketplaceOAuth> oauth;
    private final ObjectProvider<PaymentGateway> gateway;
    private final ApplicationEventPublisher events;
    private final AuditLog audit;
    private final TransactionTemplate transaction;
    private final ObjectProvider<OpenSales> openSales;

    SellerConnections(
            SellerStore sellers,
            SecretCipher cipher,
            ObjectProvider<MarketplaceOAuth> oauth,
            ObjectProvider<PaymentGateway> gateway,
            ApplicationEventPublisher events,
            AuditLog audit,
            TransactionTemplate transaction,
            ObjectProvider<OpenSales> openSales) {
        this.openSales = openSales;
        this.sellers = sellers;
        this.cipher = cipher;
        this.oauth = oauth;
        this.gateway = gateway;
        this.events = events;
        this.audit = audit;
        this.transaction = transaction;
    }

    public Optional<SellerConnection> find(UUID organizationId) {
        return sellers.find(organizationId);
    }

    public boolean accountRequired() {
        PaymentGateway payments = gateway.getIfAvailable();
        return payments == null || payments.requiresSellerAccount();
    }

    /** The URL the member is sent to. */
    public String startAuthorization(UUID organizationId, UUID userId) {
        MarketplaceOAuth provider = provider();
        String state = cipher.newSignedToken();
        String verifier = cipher.randomToken();
        transaction.executeWithoutResult(status -> sellers.startAuthorization(
                SecretCipher.sha256Hex(state),
                organizationId,
                userId,
                cipher.encrypt(verifier, organizationId.toString()),
                Instant.now().plus(AUTHORIZATION_LIFE)));
        return provider.authorizationUrl(state, SecretCipher.challengeOf(verifier));
    }

    /**
     * Exchanges the code for the seller's tokens. The state works once, only for who started it
     * and only while they still belong to the organization.
     */
    public UUID completeAuthorization(String state, String code, UUID userId, Set<UUID> memberOf) {
        MarketplaceOAuth provider = provider();
        SellerStore.Authorization authorization = Optional.of(state)
                .filter(cipher::isSigned)
                .flatMap(signed -> sellers.consume(SecretCipher.sha256Hex(signed), userId))
                .filter(found -> memberOf.contains(found.organizationId()))
                .orElseThrow(() -> new ApiException(
                        HttpStatus.BAD_REQUEST, "That authorization is not valid any more. Start again."));
        UUID organizationId = authorization.organizationId();
        String owner = organizationId.toString();
        MarketplaceOAuth.Tokens tokens;
        try {
            tokens = provider.exchange(code, cipher.decrypt(authorization.encryptedVerifier(), owner));
        } catch (MarketplaceOAuth.RejectedException exception) {
            log.warn("The authorization of organization {} was rejected: {}", organizationId, exception.getMessage());
            throw new ApiException(HttpStatus.BAD_REQUEST, "Mercado Pago did not accept the authorization.");
        } catch (PaymentUnavailableException exception) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Mercado Pago did not answer. Start again.");
        }
        transaction.executeWithoutResult(status -> {
            sellers.save(new SellerConnection(
                    organizationId,
                    tokens.userId(),
                    cipher.encrypt(tokens.accessToken(), owner),
                    cipher.encrypt(tokens.refreshToken(), owner),
                    tokens.publicKey(),
                    SellerConnection.Status.CONNECTED,
                    Instant.now().plus(tokens.expiresIn()),
                    userId,
                    Instant.now()));
            audit.record(new AuditLog.Entry(
                    userId, AuditLog.Action.SELLER_CONNECTED, SUBJECT, organizationId,
                    "Mercado Pago account " + tokens.userId()));
        });
        return organizationId;
    }

    public void disconnect(UUID organizationId, UUID userId) {
        OpenSales open = openSales.getIfAvailable();
        if (open != null && open.hasMoneyInMotion(organizationId)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "This account cannot be disconnected while payments are in process or refunds are pending.");
        }
        transaction.executeWithoutResult(status -> {
            if (sellers.delete(organizationId)) {
                audit.record(new AuditLog.Entry(
                        userId, AuditLog.Action.SELLER_DISCONNECTED, SUBJECT, organizationId, null));
            }
        });
    }

    /** The token payments of an organization are made with; empty if it is not connected. */
    public Optional<String> accessToken(UUID organizationId) {
        if (organizationId == null) {
            return Optional.empty();
        }
        return sellers.find(organizationId)
                .map(connection -> cipher.decrypt(connection.encryptedAccessToken(), organizationId.toString()));
    }

    @Scheduled(
            scheduler = Schedulers.PROVIDER,
            fixedDelayString = "${ticking.payments.token-refresh-interval}",
            initialDelayString = "${ticking.payments.token-refresh-interval}")
    public void refreshExpiring() {
        MarketplaceOAuth provider = oauth.getIfAvailable();
        if (provider == null) {
            return;
        }
        Instant deadline = Instant.now().plus(RENEW_BEFORE);
        for (UUID organizationId : sellers.expiringBefore(deadline)) {
            try {
                // The row stays locked meanwhile: the refresh token it holds can be used only once.
                transaction.executeWithoutResult(status -> sellers.lockExpiring(organizationId, deadline)
                        .ifPresent(connection -> refresh(provider, connection)));
            } catch (RuntimeException failure) {
                log.warn("Could not renew the tokens of organization {}: {}", organizationId, failure.getMessage());
            }
        }
    }

    private void refresh(MarketplaceOAuth provider, SellerConnection connection) {
        String owner = connection.organizationId().toString();
        try {
            MarketplaceOAuth.Tokens tokens =
                    provider.refresh(cipher.decrypt(connection.encryptedRefreshToken(), owner));
            sellers.renew(
                    connection.organizationId(),
                    cipher.encrypt(tokens.accessToken(), owner),
                    cipher.encrypt(tokens.refreshToken(), owner),
                    Instant.now().plus(tokens.expiresIn()));
        } catch (MarketplaceOAuth.RejectedException exception) {
            markBroken(connection.organizationId(), exception.getMessage());
        } catch (PaymentUnavailableException exception) {
            if (connection.expiresAt().isBefore(Instant.now().plus(LAST_RESORT))) {
                markBroken(connection.organizationId(), exception.getMessage());
            } else {
                log.warn("Could not renew the tokens of organization {}, will retry", connection.organizationId());
            }
        }
    }

    private void markBroken(UUID organizationId, String reason) {
        sellers.markBroken(organizationId);
        audit.record(new AuditLog.Entry(null, AuditLog.Action.SELLER_BROKEN, SUBJECT, organizationId, reason));
        events.publishEvent(new SellerEvents.ConnectionBroken(organizationId));
    }

    private MarketplaceOAuth provider() {
        MarketplaceOAuth provider = oauth.getIfAvailable();
        if (provider == null || !cipher.isConfigured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Connecting accounts is not available yet.");
        }
        return provider;
    }
}
