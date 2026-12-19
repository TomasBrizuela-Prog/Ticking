package com.ticking.queue.domain;

import com.ticking.shared.api.ApiException;
import org.springframework.http.HttpStatus;

/** The line cannot be read. Performances behind the queue stay closed until it can. */
public class QueueUnavailableException extends ApiException {

    public QueueUnavailableException(Throwable cause) {
        super(
                HttpStatus.SERVICE_UNAVAILABLE,
                "The virtual queue is not available right now, so sales of this performance are paused.",
                "QUEUE_UNAVAILABLE");
        initCause(cause);
    }
}
