package com.ticking.catalog.api;

import com.ticking.catalog.domain.HomeCuration;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/home/featured")
@PreAuthorize("hasAuthority('home:curate')")
@RequiredArgsConstructor
class HomeCurationController {

    private final HomeCuration curation;

    @GetMapping
    List<PublicEvent> picks() {
        return PublicEvent.of(curation.picks());
    }

    @PutMapping
    List<PublicEvent> pick(@Valid @RequestBody FeaturedRequest request) {
        return PublicEvent.of(curation.pick(request.eventIds()));
    }

    record FeaturedRequest(@NotNull @Size(max = HomeCuration.MAX_FEATURED) List<@NotNull UUID> eventIds) {}
}
