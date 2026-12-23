package com.ticking.shared.infrastructure;

import com.ticking.shared.api.Schedulers;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/**
 * Three separate schedulers. Calls to the payment provider can hang until their timeout, so they
 * get their own pool; the queue pacer gets a thread that nobody else can take.
 */
@Configuration
class SchedulerConfig {

    @Bean(Schedulers.QUEUE)
    ThreadPoolTaskScheduler queueScheduler() {
        return scheduler("queue-", 1);
    }

    @Bean(Schedulers.PROVIDER)
    ThreadPoolTaskScheduler providerScheduler(
            @Value("${ticking.scheduling.provider-threads:3}") int threads) {
        return scheduler("provider-", threads);
    }

    @Bean(Schedulers.DEFAULT)
    ThreadPoolTaskScheduler taskScheduler(@Value("${ticking.scheduling.threads:3}") int threads) {
        return scheduler("scheduling-", threads);
    }

    private ThreadPoolTaskScheduler scheduler(String prefix, int threads) {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setThreadNamePrefix(prefix);
        scheduler.setPoolSize(threads);
        // On shutdown the running job finishes; it is not interrupted halfway through a payment.
        scheduler.setWaitForTasksToCompleteOnShutdown(true);
        scheduler.setAwaitTerminationSeconds(20);
        return scheduler;
    }
}
