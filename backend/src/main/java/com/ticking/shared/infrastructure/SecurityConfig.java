package com.ticking.shared.infrastructure;

import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;

/**
 * Stateless API security: requests carry a JWT bearer token and permissions are checked per
 * method. How a token becomes authorities is provided by the auth module through the injected
 * converter.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            Converter<Jwt, AbstractAuthenticationToken> jwtAuthenticationConverter,
            ProblemResponseWriter problems)
            throws Exception {
        AuthenticationEntryPoint unauthorized = (request, response, exception) ->
                problems.write(request, response, HttpStatus.UNAUTHORIZED, "Sign in to continue.");
        AccessDeniedHandler forbidden = (request, response, exception) ->
                problems.write(request, response, HttpStatus.FORBIDDEN, "You do not have access to this.");
        return http
                // No session cookie authenticates API calls. The only cookie is the refresh
                // token, which is SameSite=Strict and therefore never sent cross-site.
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(requests -> requests
                        .requestMatchers(HttpMethod.GET, "/api/health", "/actuator/health", "/actuator/health/**")
                        .permitAll()
                        // The later dispatches of an event stream, authorized when it started.
                        .dispatcherTypeMatchers(DispatcherType.ASYNC)
                        .permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/queues")
                        .permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/auth/providers")
                        .permitAll()
                        // The public catalog.
                        .requestMatchers(HttpMethod.GET, "/api/events", "/api/events/*", "/api/events/*/inventory", "/api/events/*/availability", "/api/venues", "/api/venues/*", "/api/files/**")
                        .permitAll()
                        .requestMatchers(
                                HttpMethod.POST,
                                "/api/auth/register",
                                "/api/auth/login",
                                "/api/auth/refresh",
                                "/api/auth/logout",
                                "/api/auth/verification/confirm",
                                "/api/auth/password-reset",
                                "/api/auth/password-reset/confirm")
                        .permitAll()
                        // Called by Mercado Pago; the request is authenticated by its signature.
                        .requestMatchers(HttpMethod.POST, "/api/payments/webhooks/mercadopago")
                        .permitAll()
                        .requestMatchers("/error")
                        .permitAll()
                        .requestMatchers("/api/**")
                        .authenticated()
                        .anyRequest()
                        .denyAll())
                .oauth2ResourceServer(server -> server
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
                        .authenticationEntryPoint(unauthorized)
                        .accessDeniedHandler(forbidden))
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint(unauthorized)
                        .accessDeniedHandler(forbidden))
                .build();
    }
}
