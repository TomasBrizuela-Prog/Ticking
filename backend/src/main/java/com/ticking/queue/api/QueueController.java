package com.ticking.queue.api;

import com.ticking.auth.api.UserScope;
import com.ticking.queue.domain.QueueBroadcaster;
import com.ticking.queue.domain.QueueService;
import com.ticking.queue.domain.QueueState;
import java.io.IOException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** A buyer's own place in a queue. */
@RestController
@RequestMapping("/api/queue/{eventId}/{performanceId}")
@PreAuthorize("hasAuthority('order:create')")
@RequiredArgsConstructor
class QueueController {

    private final QueueService queue;
    private final QueueBroadcaster broadcaster;
    private final UserScope scope;

    @PostMapping
    QueueState join(
            @PathVariable("eventId") UUID eventId,
            @PathVariable("performanceId") UUID performanceId,
            Authentication authentication) {
        return queue.join(scope.userId(authentication), eventId, performanceId);
    }

    @GetMapping
    QueueState view(
            @PathVariable("eventId") UUID eventId,
            @PathVariable("performanceId") UUID performanceId,
            Authentication authentication) {
        return queue.view(scope.userId(authentication), eventId, performanceId);
    }

    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    SseEmitter stream(
            @PathVariable("eventId") UUID eventId,
            @PathVariable("performanceId") UUID performanceId,
            Authentication authentication) {
        return broadcaster.subscribe(scope.userId(authentication), eventId, performanceId);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void leave(@PathVariable("performanceId") UUID performanceId, Authentication authentication) {
        queue.leave(scope.userId(authentication), performanceId);
    }

    /** A buyer closing the page breaks the stream: there is nobody to answer and nothing to log. */
    @ExceptionHandler(IOException.class)
    void streamClosed() {}
}
