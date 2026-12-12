package com.ticking.notifications.infrastructure;

import com.ticking.notifications.domain.Email;
import com.ticking.ticketing.api.TicketDirectory.IssuedTicket;
import java.text.NumberFormat;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.springframework.web.util.HtmlUtils;

/** The words of the e-mails, in the language of the interface. */
final class EmailText {

    private static final Locale ARGENTINA = Locale.of("es", "AR");
    private static final DateTimeFormatter WHEN = DateTimeFormatter
            .ofPattern("EEEE d 'de' MMMM 'de' yyyy, HH:mm 'h'", ARGENTINA)
            .withZone(ZoneId.of("America/Argentina/Cordoba"));

    private EmailText() {}

    static String subject(Email email) {
        return switch (email.kind()) {
            case TICKETS -> "Tus entradas para " + email.eventName();
            case REFUND, LATE_REFUND -> "Reembolsamos tu compra de " + email.eventName();
        };
    }

    /** Each ticket's QR is referenced as {@code cid:ticket<n>}, from 0. */
    static String html(Email email, List<IssuedTicket> tickets, String ticketsUrl) {
        StringBuilder body = new StringBuilder()
                .append("<div style=\"font-family:Arial,sans-serif;color:#161B30;max-width:480px;margin:0 auto\">")
                .append("<h1 style=\"font-size:24px\">").append(escape(email.eventName())).append("</h1>")
                .append("<p>").append(escape(when(email))).append("<br>")
                .append(escape(email.venueLabel())).append("</p>");
        if (isRefund(email)) {
            body.append("<p>Te devolvimos <strong>").append(money(email.total()))
                    .append("</strong>. ").append(refundReason(email)).append("</p>");
        } else {
            body.append("<p>Mostrá el código de cada entrada en la puerta. Cada uno sirve para ingresar una vez.</p>");
            for (int index = 0; index < tickets.size(); index++) {
                IssuedTicket ticket = tickets.get(index);
                body.append("<div style=\"border:1px solid #C5CBD8;border-radius:12px;padding:16px;")
                        .append("margin-bottom:16px;text-align:center\">")
                        .append("<p><strong>").append(escape(seat(ticket))).append("</strong><br>Puerta ")
                        .append(escape(ticket.gate())).append("</p>")
                        .append("<img src=\"cid:ticket").append(index)
                        .append("\" width=\"240\" height=\"240\" alt=\"Código QR de la entrada\">")
                        .append("</div>");
            }
            body.append("<p>Total pagado: <strong>").append(money(email.total())).append("</strong></p>")
                    .append("<p><a href=\"").append(escape(ticketsUrl)).append("\">Ver mis entradas</a></p>");
        }
        return body.append("</div>").toString();
    }

    /** For mail clients that do not show HTML. */
    static String plain(Email email, List<IssuedTicket> tickets, String ticketsUrl) {
        String header = email.eventName() + "\n" + when(email) + "\n" + email.venueLabel() + "\n\n";
        if (isRefund(email)) {
            return header + "Te devolvimos " + money(email.total()) + ". " + refundReason(email) + "\n";
        }
        StringBuilder body = new StringBuilder(header);
        tickets.forEach(ticket ->
                body.append(seat(ticket)).append(", puerta ").append(ticket.gate()).append('\n'));
        return body.append("\nTotal pagado: ").append(money(email.total()))
                .append("\nTus códigos QR están en ").append(ticketsUrl).append('\n')
                .toString();
    }

    private static boolean isRefund(Email email) {
        return email.kind() == Email.Kind.REFUND || email.kind() == Email.Kind.LATE_REFUND;
    }

    private static String refundReason(Email email) {
        return email.kind() == Email.Kind.LATE_REFUND
                ? "El pago se acreditó cuando tu reserva ya había vencido, así que no emitimos las entradas."
                : "Las entradas de esta compra ya no sirven para ingresar.";
    }

    private static String seat(IssuedTicket ticket) {
        return ticket.row() == null
                ? ticket.sectorName()
                : ticket.sectorName() + ", fila " + ticket.row() + ", asiento " + ticket.number();
    }

    private static String when(Email email) {
        String text = WHEN.format(email.startsAt());
        return text.substring(0, 1).toUpperCase(ARGENTINA) + text.substring(1);
    }

    private static String money(long cents) {
        NumberFormat format = NumberFormat.getIntegerInstance(ARGENTINA);
        return "$" + format.format(cents / 100);
    }

    private static String escape(String text) {
        return HtmlUtils.htmlEscape(text, "UTF-8");
    }
}
