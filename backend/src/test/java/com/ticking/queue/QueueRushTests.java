package com.ticking.queue;

import static org.assertj.core.api.Assertions.assertThat;

import com.ticking.PurchaseFlowTest;
import com.ticking.queue.domain.QueueLine;
import com.ticking.queue.domain.QueueService;
import com.ticking.queue.domain.QueueSettings;
import com.ticking.queue.domain.QueueSettingsStore;
import com.ticking.queue.domain.QueueState;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** A thousand buyers joining at the moment the sale opens. */
class QueueRushTests extends PurchaseFlowTest {

    private static final int BUYERS = 1000;
    private static final int LIMIT = 250;

    @Autowired
    private QueueSettingsStore settings;

    @Autowired
    private QueueService queue;

    @Autowired
    private QueueLine line;

    @Test
    void allAreAdmittedInOrderWithoutDuplicatesOrExceedingTheLimit() throws Exception {
        List<UUID> buyers = verifiedAccounts();
        QueueSettings rules = new QueueSettings(
                performanceId, eventId, true, Instant.now().plusSeconds(3), LIMIT, 1, LIMIT, 900);
        settings.save(rules);

        joinAllAtOnce(buyers, rules.opensAt());
        Map<UUID, Long> order = line.positions(performanceId);
        assertThat(order.keySet()).containsExactlyInAnyOrderElementsOf(buyers);
        assertThat(order.values()).doesNotHaveDuplicates();

        Thread.sleep(Math.max(0, rules.opensAt().toEpochMilli() - System.currentTimeMillis()) + 200);
        List<UUID> admitted = new ArrayList<>();
        while (admitted.size() < BUYERS) {
            assertThat(line.admit(rules)).isEqualTo(LIMIT);
            // Running the pacer again, as another instance would, lets nobody else in.
            assertThat(line.admit(rules)).isZero();
            assertThat(line.figures(performanceId).activeBuyers()).isEqualTo(LIMIT);
            List<UUID> turn = order.keySet().stream()
                    .filter(buyer -> line.admissionEnd(performanceId, buyer) != null)
                    .sorted(Comparator.comparing(order::get))
                    .toList();
            admitted.addAll(turn);
            turn.forEach(buyer -> queue.leave(buyer, performanceId));
            Thread.sleep(1100);
        }

        assertThat(admitted)
                .doesNotHaveDuplicates()
                .containsExactlyElementsOf(order.keySet().stream()
                        .sorted(Comparator.comparing(order::get))
                        .toList());
    }

    /** Everyone asks twice, so both the draw and the repeated request happen under load. */
    private void joinAllAtOnce(List<UUID> buyers, Instant opensAt) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService threads = Executors.newFixedThreadPool(64)) {
            List<Future<QueueState>> answers = new ArrayList<>();
            for (int round = 0; round < 2; round++) {
                buyers.forEach(buyer -> answers.add(threads.submit(() -> {
                    start.await();
                    return queue.join(buyer, eventId, performanceId);
                })));
            }
            start.countDown();
            for (Future<QueueState> answer : answers) {
                assertThat(answer.get().status())
                        .isIn(QueueState.Status.WAITING_ROOM, QueueState.Status.WAITING);
            }
        }
    }

    private List<UUID> verifiedAccounts() {
        List<UUID> ids = IntStream.range(0, BUYERS).mapToObj(index -> UUID.randomUUID()).toList();
        Map<UUID, String> emails = new HashMap<>();
        ids.forEach(id -> emails.put(id, "rush-" + id + "@example.com"));
        ids.forEach(id -> jdbc.sql("""
                        insert into users (id, email, display_name, password_hash, created_at, email_verified_at)
                        values (?, ?, 'Rush', 'x', now(), now())
                        """)
                .params(id, emails.get(id))
                .update());
        return ids;
    }
}
