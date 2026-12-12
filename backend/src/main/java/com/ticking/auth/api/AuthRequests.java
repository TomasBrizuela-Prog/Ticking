package com.ticking.auth.api;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthRequests {

    private AuthRequests() {}

    public record Register(
            @NotBlank @Email @Size(max = 254) String email,
            // BCrypt only reads the first 72 bytes of a password.
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotBlank @Size(max = 120) String displayName) {}

    public record Login(@NotBlank @Email String email, @NotBlank @Size(max = 72) String password) {}

    public record Verification(@NotBlank @Size(max = 200) String token) {}

    public record ResetRequest(@NotBlank @Email @Size(max = 254) String email) {}

    public record NewPassword(
            @NotBlank @Size(max = 200) String token, @NotBlank @Size(min = 8, max = 72) String password) {}
}
