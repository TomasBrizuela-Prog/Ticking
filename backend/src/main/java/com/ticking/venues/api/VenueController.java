package com.ticking.venues.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.ticking.shared.api.ApiException;
import com.ticking.venues.domain.Venue;
import com.ticking.venues.domain.VenueChanges;
import com.ticking.venues.domain.VenueStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
class VenueController {

    private static final Pattern ID = Pattern.compile("[a-z0-9-]{1,60}");
    private static final Set<String> GENERATORS = Set.of("bowl", "stadium", "theatre", "cinema", "standing");
    private static final int MAX_SPEC_LENGTH = 100_000;

    private final VenueStore venues;
    private final VenueChanges changes;

    /** Public: buyers need venues to see the seat map. */
    @GetMapping("/api/venues")
    List<VenueDirectory.VenueInfo> list() {
        return venues.findAll().stream().map(VenueDirectory::describe).toList();
    }

    @GetMapping("/api/venues/{id}")
    VenueResponse get(@PathVariable("id") String id) {
        return venues.find(id)
                .map(VenueResponse::of)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no venue with that id."));
    }

    /** Creates or replaces a venue. */
    @PutMapping("/api/admin/venues/{id}")
    @PreAuthorize("hasAuthority('venue:manage')")
    VenueResponse save(@PathVariable("id") String id, @Valid @RequestBody VenueRequest request) {
        require(ID.matcher(id).matches(), "The venue id may only have lower case letters, numbers and dashes.");
        JsonNode spec = request.spec();
        require(spec.isObject() && spec.toString().length() <= MAX_SPEC_LENGTH, "The venue spec is not valid.");
        require(GENERATORS.contains(spec.path("generator").asText()), "Unknown kind of venue.");
        String name = spec.path("name").asText().strip();
        require(!name.isEmpty() && name.length() <= 160, "The venue needs a name.");
        require(spec.path("zones").isArray() && !spec.path("zones").isEmpty(), "The venue needs price zones.");
        for (JsonNode zone : spec.path("zones")) {
            require(
                    !zone.path("id").asText().isBlank() && !zone.path("name").asText().isBlank(),
                    "Every zone needs an id and a name.");
        }
        ObjectNode stored = ((ObjectNode) spec).deepCopy();
        stored.put("id", id);
        changes.requireKeepsTaken(id, stored);
        Venue venue = new Venue(id, name, request.city().strip(), stored);
        venues.save(venue);
        return VenueResponse.of(venue);
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, message);
        }
    }

    record VenueRequest(@NotBlank @Size(max = 60) String city, @NotNull JsonNode spec) {}

    record VenueResponse(String id, String name, String city, JsonNode spec) {

        static VenueResponse of(Venue venue) {
            return new VenueResponse(venue.id(), venue.name(), venue.city(), venue.spec());
        }
    }
}
