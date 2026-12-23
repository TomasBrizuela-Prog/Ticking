package com.ticking.shared.infrastructure;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Refuses JSON bodies above a limit with 413 before anything parses them. Venue layouts are the
 * only large bodies, so they have their own, higher limit. File uploads are not JSON and keep the
 * multipart limits.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
class BodyLimitFilter extends OncePerRequestFilter {

    private static final String VENUE_PATH = "/api/admin/venues/";

    private final long limit;
    private final long venueLimit;
    private final ProblemResponseWriter problems;

    BodyLimitFilter(
            @Value("${ticking.http.max-json-body:64KB}") DataSize limit,
            @Value("${ticking.http.max-venue-body:256KB}") DataSize venueLimit,
            ProblemResponseWriter problems) {
        this.limit = limit.toBytes();
        this.venueLimit = venueLimit.toBytes();
        this.problems = problems;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!isJson(request)) {
            chain.doFilter(request, response);
            return;
        }
        long max = request.getRequestURI().startsWith(VENUE_PATH) ? venueLimit : limit;
        if (request.getContentLengthLong() > max) {
            refuse(request, response, max);
            return;
        }
        // The declared length can be missing or false: only what is really read counts.
        byte[] body = request.getInputStream().readNBytes((int) max + 1);
        if (body.length > max) {
            refuse(request, response, max);
            return;
        }
        chain.doFilter(new CachedBodyRequest(request, body), response);
    }

    private static boolean isJson(HttpServletRequest request) {
        String type = request.getContentType();
        if (type == null) {
            return false;
        }
        MediaType media = MediaType.parseMediaType(type);
        return MediaType.APPLICATION_JSON.isCompatibleWith(media)
                || "json".equalsIgnoreCase(media.getSubtype())
                || (media.getSubtype() != null && media.getSubtype().endsWith("+json"));
    }

    private void refuse(HttpServletRequest request, HttpServletResponse response, long max)
            throws IOException {
        problems.write(
                request,
                response,
                HttpStatus.PAYLOAD_TOO_LARGE,
                "The request body is larger than " + max / 1024 + " KB.");
    }

    /** A request whose body was already read and is served again from memory. */
    private static final class CachedBodyRequest extends HttpServletRequestWrapper {

        private final byte[] body;

        CachedBodyRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream source = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public int read() {
                    return source.read();
                }

                @Override
                public int read(byte[] target, int offset, int length) {
                    return source.read(target, offset, length);
                }

                @Override
                public boolean isFinished() {
                    return source.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener listener) {
                    throw new UnsupportedOperationException();
                }
            };
        }

        @Override
        public BufferedReader getReader() {
            String encoding = getCharacterEncoding();
            Charset charset = encoding == null ? StandardCharsets.UTF_8 : Charset.forName(encoding);
            return new BufferedReader(new InputStreamReader(getInputStream(), charset));
        }
    }
}
