package com.ticking.catalog.infrastructure;

import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.domain.FlyerImages;
import java.util.Base64;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * Moves flyers that earlier versions kept in the database as data URLs to the file storage. It
 * runs at startup because SQL cannot write files; what is already moved is left alone.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class FlyerMigration implements ApplicationRunner {

    private final EventRepository events;
    private final FlyerImages images;

    @Override
    public void run(ApplicationArguments args) {
        for (Event event : events.findByFlyerStartingWith("data:")) {
            try {
                String data = event.getFlyer().substring(event.getFlyer().indexOf(',') + 1);
                event.useFlyer(images.store(Base64.getDecoder().decode(data)));
                events.save(event);
            } catch (RuntimeException exception) {
                // Kept as it is, to be tried again: a flyer must not stop the application.
                log.warn("Could not move the flyer of event {} to storage", event.getId(), exception);
            }
        }
    }
}
