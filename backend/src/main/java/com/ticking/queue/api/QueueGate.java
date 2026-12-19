package com.ticking.queue.api;

import com.ticking.queue.domain.QueueAdmissions;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** What the buying endpoints ask of the queue. */
@Component
@RequiredArgsConstructor
public class QueueGate {

    /** The header buyers send their admissions in, separated by commas. */
    public static final String HEADER = "X-Queue-Token";

    private final QueueAdmissions admissions;

    /**
     * Refuses the request when the performance is behind the queue and none of the tokens is a
     * current admission of this user to it. Does nothing for the other performances.
     */
    public void requireAdmission(UUID userId, UUID performanceId, String tokens) {
        admissions.require(userId, performanceId, tokens);
    }

    /** The purchase is done: the slot goes to the next one, once the sale is committed. */
    public void completed(UUID userId, UUID performanceId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            admissions.release(userId, performanceId);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                admissions.release(userId, performanceId);
            }
        });
    }
}
