package com.ticking.catalog.api;

import com.ticking.auth.api.StaffDirectory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Who works the door of an event, managed by whoever manages the event. */
@RestController
@RequestMapping("/api/producer/events/{id}/staff")
@PreAuthorize("hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)")
@RequiredArgsConstructor
class EventStaffController {

    private final StaffDirectory staff;

    @GetMapping
    List<StaffDirectory.Person> list(@PathVariable("id") UUID id) {
        return staff.assignedTo(id);
    }

    /** Idempotent: assigning someone twice changes nothing. */
    @PutMapping
    List<StaffDirectory.Person> assign(@PathVariable("id") UUID id, @Valid @RequestBody AssignRequest request) {
        staff.assign(id, request.email());
        return staff.assignedTo(id);
    }

    @DeleteMapping("/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(@PathVariable("id") UUID id, @PathVariable("userId") UUID userId) {
        staff.unassign(id, userId);
    }

    record AssignRequest(@NotBlank @Email String email) {}
}
