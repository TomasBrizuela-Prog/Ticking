package com.ticking.shared.infrastructure;

import com.ticking.shared.api.RateLimited;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.security.Principal;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Applies {@link RateLimited} before the endpoint runs. */
@Configuration
@RequiredArgsConstructor
class RateLimitInterceptor implements WebMvcConfigurer, HandlerInterceptor {

    private final RedisRateLimiter limiter;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (handler instanceof HandlerMethod method) {
            RateLimited limited = method.getMethodAnnotation(RateLimited.class);
            if (limited != null) {
                // The address of the connection: behind a proxy, set server.forward-headers-strategy.
                limiter.checkAddress(limited.value(), request.getRemoteAddr());
                Principal account = request.getUserPrincipal();
                if (account != null) {
                    limiter.checkAccount(limited.value(), account.getName());
                }
            }
        }
        return true;
    }
}
