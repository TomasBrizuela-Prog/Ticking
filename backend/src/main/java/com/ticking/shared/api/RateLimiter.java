package com.ticking.shared.api;

/** For limits that {@link RateLimited} cannot see, like the address typed in a sign-in form. */
public interface RateLimiter {

    /** Counts one attempt for the account and throws {@link TooManyRequestsException} past it. */
    void checkAccount(String rule, String account);
}
