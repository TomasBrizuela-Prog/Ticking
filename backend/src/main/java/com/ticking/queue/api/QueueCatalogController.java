package com.ticking.queue.api;

import com.ticking.queue.domain.QueueManagement;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Which performances are sold through the queue, for the public pages. */
@RestController
@RequiredArgsConstructor
class QueueCatalogController {

    private final QueueManagement queues;

    @GetMapping("/api/queues")
    List<QueueManagement.PublicQueue> list() {
        return queues.onSale();
    }
}
