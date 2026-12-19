package com.ticking.auth.domain;

/** Everything a user can be allowed to do. The value is the authority name used in security rules. */
public enum Permission {
    EVENT_READ("event:read"),
    ORDER_CREATE("order:create"),
    TICKET_READ_OWN("ticket:read:own"),
    ACCOUNT_MANAGE_OWN("account:manage:own"),
    TICKET_VALIDATE("ticket:validate"),
    EVENT_CREATE("event:create"),
    EVENT_UPDATE_OWN("event:update:own"),
    PERFORMANCE_MANAGE_OWN("performance:manage:own"),
    PRICE_MANAGE_OWN("price:manage:own"),
    REPORT_READ_OWN("report:read:own"),
    ORDER_READ_OWN("order:read:own"),
    ORDER_RESEND_OWN("order:resend:own"),
    VENUE_READ("venue:read"),
    VENUE_MANAGE("venue:manage"),
    USER_MANAGE("user:manage"),
    ROLE_ASSIGN("role:assign"),
    ORDER_REFUND("order:refund"),
    REPORT_READ_ALL("report:read:all"),
    QUEUE_MANAGE("queue:manage"),
    HOME_CURATE("home:curate"),
    PAYMENT_CONNECT_OWN("payment:connect:own"),
    AUDIT_READ("audit:read");

    private final String value;

    Permission(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
