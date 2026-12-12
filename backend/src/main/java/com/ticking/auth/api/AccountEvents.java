package com.ticking.auth.api;

import java.util.UUID;

/**
 * What an account asks to be told. Published inside the transaction that allows it, so listeners
 * that write to the database succeed or fail together with it.
 */
public final class AccountEvents {

    private AccountEvents() {}

    public record VerificationRequested(UUID userId, String email) {}

    public record PasswordResetRequested(UUID userId, String email) {}
}
