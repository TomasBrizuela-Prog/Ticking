package com.ticking.payments.api;

import java.util.UUID;

/**
 * Whether an organization still has money in motion: payments in process and refunds not made.
 * Implemented by the orders module; the payments module asks before letting a seller disconnect.
 */
public interface OpenSales {

    boolean hasMoneyInMotion(UUID organizationId);
}
