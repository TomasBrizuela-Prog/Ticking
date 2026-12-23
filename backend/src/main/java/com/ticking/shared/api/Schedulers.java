package com.ticking.shared.api;

/**
 * Names of the schedulers that run the {@code @Scheduled} jobs, so that a slow job can only delay
 * the jobs that share its scheduler. A job without a name runs on {@link #DEFAULT}.
 */
public final class Schedulers {

    /** Only the virtual queue pacer: it must keep its rhythm whatever the other jobs do. */
    public static final String QUEUE = "queueScheduler";

    /** Jobs that call the payment provider and can wait on it for a long time. */
    public static final String PROVIDER = "providerScheduler";

    /** Everything else: mail, transfers, expired holds, stuck orders. */
    public static final String DEFAULT = "taskScheduler";

    private Schedulers() {}
}
