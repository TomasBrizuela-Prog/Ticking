package com.ticking.shared;

import static org.assertj.core.api.Assertions.assertThat;

import com.ticking.ApiTest;
import com.ticking.orders.domain.PaymentReconciliation;
import com.ticking.orders.domain.RefundQueue;
import com.ticking.payments.domain.SellerConnections;
import com.ticking.queue.domain.QueuePacer;
import com.ticking.shared.api.Schedulers;
import java.lang.reflect.Method;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

class SchedulingTests extends ApiTest {

    @Autowired
    @Qualifier(Schedulers.QUEUE)
    private ThreadPoolTaskScheduler queue;

    @Autowired
    @Qualifier(Schedulers.PROVIDER)
    private ThreadPoolTaskScheduler provider;

    @Test
    void theQueuePacerAndTheProviderJobsRunOnTheirOwnSchedulers() throws Exception {
        assertThat(schedulerOf(QueuePacer.class, "tick")).isEqualTo(Schedulers.QUEUE);
        assertThat(schedulerOf(RefundQueue.class, "run")).isEqualTo(Schedulers.PROVIDER);
        assertThat(schedulerOf(PaymentReconciliation.class, "reconcile")).isEqualTo(Schedulers.PROVIDER);
        assertThat(schedulerOf(SellerConnections.class, "refreshExpiring")).isEqualTo(Schedulers.PROVIDER);
    }

    @Test
    void aProviderJobThatNeverAnswersDoesNotDelayThePacer() throws Exception {
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch pacerRan = new CountDownLatch(1);
        int threads = provider.getPoolSize() > 0 ? provider.getPoolSize() : provider.getScheduledThreadPoolExecutor().getCorePoolSize();
        try {
            // Every thread of the provider pool is stuck, as if the provider did not answer.
            for (int i = 0; i < threads; i++) {
                provider.execute(() -> await(release));
            }
            queue.execute(pacerRan::countDown);
            assertThat(pacerRan.await(2, TimeUnit.SECONDS)).isTrue();
        } finally {
            release.countDown();
        }
    }

    private static String schedulerOf(Class<?> type, String method) throws Exception {
        Method job = type.getMethod(method);
        return job.getAnnotation(Scheduled.class).scheduler();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(30, TimeUnit.SECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }
}
