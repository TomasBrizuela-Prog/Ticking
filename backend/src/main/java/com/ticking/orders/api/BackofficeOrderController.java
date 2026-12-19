package com.ticking.orders.api;

import com.ticking.auth.api.UserScope;
import com.ticking.catalog.api.EventDirectory;
import com.ticking.catalog.api.EventDirectory.ManagedEvent;
import com.ticking.orders.domain.OrderPayments;
import com.ticking.orders.domain.OrderService;
import com.ticking.orders.domain.SalesReports;
import com.ticking.orders.domain.SalesStore;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Orders and sales for the people who run the events. */
@RestController
@RequiredArgsConstructor
class BackofficeOrderController {

    private final SalesStore sales;
    private final SalesReports reports;
    private final OrderService orders;
    private final OrderPayments payments;
    private final EventDirectory events;
    private final UserScope scope;

    @GetMapping("/api/admin/orders")
    @PreAuthorize("hasAuthority('report:read:all')")
    List<SalesStore.OrderRow> allOrders() {
        return rows(events.all());
    }

    @PostMapping("/api/admin/orders/{id}/refund")
    @PreAuthorize("hasAuthority('order:refund')")
    RefundResponse refund(@PathVariable("id") UUID id, Authentication authentication) {
        orders.refund(id, scope.userId(authentication));
        // The money goes back after the tickets are voided; if it cannot yet, it is retried.
        payments.settle(id);
        return new RefundResponse(id, orders.statusOf(id).name().toLowerCase(Locale.ROOT));
    }

    @GetMapping("/api/admin/sales")
    @PreAuthorize("hasAuthority('report:read:all')")
    SalesReports.Report allSales() {
        return reports.report(events.all());
    }

    @GetMapping("/api/producer/orders")
    @PreAuthorize("hasAuthority('order:read:own')")
    List<SalesStore.OrderRow> ownOrders(Authentication authentication) {
        return rows(visibleTo(authentication));
    }

    @GetMapping("/api/producer/sales")
    @PreAuthorize("hasAuthority('report:read:own')")
    SalesReports.Report ownSales(Authentication authentication) {
        return reports.report(visibleTo(authentication));
    }

    @PostMapping("/api/producer/orders/{id}/resend")
    @PreAuthorize("hasAuthority('order:resend:own')")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void resend(
            @PathVariable("id") UUID id,
            @Valid @RequestBody ResendRequest request,
            Authentication authentication) {
        Set<UUID> visible = visibleTo(authentication).stream()
                .map(ManagedEvent::id)
                .collect(Collectors.toSet());
        orders.resendForEvents(visible, id, request.idempotencyKey());
    }

    /** What cancelling an event, or one of its performances, would refund. */
    @GetMapping("/api/producer/events/{eventId}/impact")
    @PreAuthorize("hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #eventId)")
    SalesStore.Impact impact(
            @PathVariable("eventId") UUID eventId,
            @RequestParam(name = "performanceId", required = false) UUID performanceId) {
        return sales.impact(eventId, performanceId);
    }

    /** A producer sees the events of their organizations; an admin sees every one. */
    private List<ManagedEvent> visibleTo(Authentication authentication) {
        if (scope.isAdmin(authentication)) {
            return events.all();
        }
        Set<UUID> organizations = scope.organizationIds(authentication);
        return organizations.isEmpty() ? List.of() : events.ofOrganizations(organizations);
    }

    private List<SalesStore.OrderRow> rows(List<ManagedEvent> visible) {
        List<SalesStore.OrderRow> rows =
                sales.recentOrders(visible.stream().map(ManagedEvent::id).toList());
        Map<UUID, String> places = sales.placesOf(rows.stream().map(SalesStore.OrderRow::id).toList());
        return rows.stream()
                .map(row -> new SalesStore.OrderRow(
                        row.id(), row.eventName(), row.startsAt(), row.buyerEmail(), row.tickets(), row.total(),
                        row.status().toLowerCase(Locale.ROOT), row.paidAt(), places.getOrDefault(row.id(), ""),
                        row.serviceFee(), row.paymentId()))
                .toList();
    }

    record RefundResponse(UUID id, String status) {}
}
