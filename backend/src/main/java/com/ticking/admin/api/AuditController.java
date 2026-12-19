package com.ticking.admin.api;

import com.ticking.auth.api.AccountDirectory;
import com.ticking.shared.api.AuditLog;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Who did what and when. */
@RestController
@RequiredArgsConstructor
class AuditController {

    private static final ZoneId ARGENTINA = ZoneId.of("America/Argentina/Buenos_Aires");

    private final AuditLog audit;
    private final AccountDirectory accounts;

    /** Every filter is optional; the dates are days in Argentina, both included. */
    @GetMapping("/api/admin/audit")
    @PreAuthorize("hasAuthority('audit:read')")
    AuditPage search(
            @RequestParam(name = "action", required = false) AuditLog.Action action,
            @RequestParam(name = "actor", required = false) String actorEmail,
            @RequestParam(name = "subject", required = false) String subjectId,
            @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate from,
            @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate to,
            @RequestParam(name = "page", defaultValue = "0") @Min(0) @Max(10_000) int page,
            @RequestParam(name = "size", defaultValue = "20") @Min(1) @Max(100) int size) {
        UUID actorId = null;
        if (actorEmail != null && !actorEmail.isBlank()) {
            actorId = accounts.verifiedIdOf(actorEmail).orElse(null);
            if (actorId == null) {
                return new AuditPage(List.of(), page, size, 0);
            }
        }
        AuditLog.Page found = audit.search(
                new AuditLog.Filter(
                        action, actorId, subjectId, startOf(from), to == null ? null : startOf(to.plusDays(1))),
                page,
                size);
        Map<UUID, String> emails = accounts.emailsOf(
                found.items().stream().map(AuditLog.Line::actorId).filter(Objects::nonNull).distinct().toList());
        List<Item> items = found.items().stream()
                .map(line -> new Item(
                        line.id(),
                        line.occurredAt(),
                        line.actorId() == null ? null : emails.get(line.actorId()),
                        line.action(),
                        line.subjectType(),
                        line.subjectId(),
                        line.detail()))
                .toList();
        return new AuditPage(items, page, size, found.total());
    }

    private static Instant startOf(LocalDate day) {
        return day == null ? null : day.atStartOfDay(ARGENTINA).toInstant();
    }

    /** {@code actorEmail} is null for what the system did on its own. */
    record Item(
            UUID id, Instant occurredAt, String actorEmail, AuditLog.Action action, String subjectType,
            String subjectId, String detail) {}

    record AuditPage(List<Item> items, int page, int size, long total) {}
}
