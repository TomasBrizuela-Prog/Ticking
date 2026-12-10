package com.ticking.catalog.infrastructure;

import com.ticking.auth.api.LocalSeedIds;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** One event per seeded organization, for local development. */
@Component
@Profile("local")
@RequiredArgsConstructor
class LocalCatalogSeeder implements ApplicationRunner {

    private final EventRepository events;

    @Override
    public void run(ApplicationArguments args) {
        seed(LocalSeedIds.NORTH_EVENT, LocalSeedIds.NORTH_ORGANIZATION,
                "Bad Bunny: World Tour", "Estadio Más Monumental", "2027-03-14T00:00:00Z");
        seed(LocalSeedIds.SOUTH_EVENT, LocalSeedIds.SOUTH_ORGANIZATION,
                "Cosquín Rock", "Aeródromo Santa María", "2027-02-13T17:00:00Z");
    }

    private void seed(UUID id, UUID organizationId, String name, String venue, String startsAt) {
        if (!events.existsById(id)) {
            events.save(new Event(id, organizationId, name, venue, Instant.parse(startsAt)));
        }
    }
}
