package com.ticking.reservations.api;

import com.ticking.reservations.domain.Hold;
import com.ticking.reservations.domain.HoldStore;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** What the orders module needs from a hold. */
@Component
@RequiredArgsConstructor
public class SeatHolds {

    private final HoldStore holds;

    /** The user's hold, if it can still be paid. */
    @Transactional(readOnly = true)
    public Optional<HeldPurchase> findActive(UUID holdId, UUID userId) {
        return holds.find(holdId)
                .filter(hold -> hold.userId().equals(userId) && hold.isActiveAt(Instant.now()))
                .map(SeatHolds::describe);
    }

    /** Like {@link #findActive}, and keeps the hold locked until the caller's transaction ends. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<HeldPurchase> lockActive(UUID holdId, UUID userId) {
        return holds.findForUpdate(holdId)
                .filter(hold -> hold.userId().equals(userId) && hold.isActiveAt(Instant.now()))
                .map(SeatHolds::describe);
    }

    /** The seats become sold for good. Call after {@link #lockActive} in the same transaction. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void sell(UUID holdId) {
        holds.markSold(holdId);
    }

    /** Puts sold seats back on sale, after a refund. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void cancelSale(UUID holdId) {
        holds.cancelSale(holdId);
    }

    private static HeldPurchase describe(Hold hold) {
        List<Seat> seats = hold.seats().stream()
                .map(seat -> new Seat(
                        seat.seatId(), seat.sectorName(), seat.row(), seat.number(), seat.gate(), seat.price()))
                .toList();
        return new HeldPurchase(
                hold.id(), hold.eventId(), hold.performanceId(), hold.expiresAt(), hold.total(), seats);
    }

    public record HeldPurchase(
            UUID holdId, UUID eventId, UUID performanceId, Instant expiresAt, long total, List<Seat> seats) {}

    public record Seat(String seatId, String sectorName, String row, Integer number, String gate, long price) {}
}
