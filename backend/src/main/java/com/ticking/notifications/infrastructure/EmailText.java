package com.ticking.notifications.infrastructure;

import com.ticking.notifications.domain.Email;
import com.ticking.ticketing.api.TicketDirectory.IssuedTicket;
import java.text.NumberFormat;
import java.time.Instant;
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
            case VERIFY_EMAIL -> "Verificá tu email en Ticking";
            case RESET_PASSWORD -> "Cambiá tu contraseña de Ticking";
            case CANCELLATION, HOLDER_CANCEL -> "Se canceló " + email.eventName();
            case RESCHEDULE, HOLDER_RESCHEDULE -> "Cambió la fecha de " + email.eventName();
            case TRANSFER_SENT -> "Transferiste una entrada para " + email.eventName();
            case TRANSFER_RECEIVED -> "Te pasaron una entrada para " + email.eventName();
            case TRANSFER_INVITE -> "Tenés una entrada esperándote para " + email.eventName();
            case SELLER_BROKEN -> "Volvé a conectar Mercado Pago en Ticking";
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
        } else if (email.kind() != Email.Kind.TICKETS) {
            body.append("<p>").append(escape(notice(email))).append("</p>")
                    .append("<p><a href=\"").append(escape(ticketsUrl)).append("\">Ver mis entradas</a></p>");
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
        if (email.kind() != Email.Kind.TICKETS) {
            return header + notice(email) + "\n\nVer mis entradas: " + ticketsUrl + "\n";
        }
        StringBuilder body = new StringBuilder(header);
        tickets.forEach(ticket ->
                body.append(seat(ticket)).append(", puerta ").append(ticket.gate()).append('\n'));
        return body.append("\nTotal pagado: ").append(money(email.total()))
                .append("\nTus códigos QR están en ").append(ticketsUrl).append('\n')
                .toString();
    }

    static String htmlLink(Email email, String link) {
        LinkText words = linkText(email);
        return "<div style=\"font-family:Arial,sans-serif;color:#161B30;max-width:480px;margin:0 auto\">"
                + "<h1 style=\"font-size:24px\">" + escape(subject(email)) + "</h1>"
                + "<p>" + escape(words.intro()) + "</p>"
                + "<p><a href=\"" + escape(link) + "\">" + escape(words.action()) + "</a></p>"
                + "<p>" + escape(words.otherwise()) + "</p></div>";
    }

    static String plainLink(Email email, String link) {
        LinkText words = linkText(email);
        return words.intro() + "\n\n" + words.action() + ": " + link + "\n\n" + words.otherwise() + "\n";
    }

    /** What changed, for the e-mails that are only a message. */
    private static String notice(Email email) {
        return switch (email.kind()) {
            case CANCELLATION -> "La función se canceló. Tus entradas ya no sirven y te vamos a devolver "
                    + money(email.total()) + " al medio de pago que usaste.";
            case RESCHEDULE -> "La función del " + format(email.previousStartsAt()) + " pasó al "
                    + format(email.startsAt()) + ". Tus entradas siguen valiendo. Si la fecha nueva no te sirve,"
                    + " podés pedir el reembolso desde Mis entradas hasta el " + format(email.refundUntil()) + ".";
            case HOLDER_CANCEL -> "La función se canceló y tu entrada ya no sirve. El reembolso lo recibe quien"
                    + " hizo la compra.";
            case HOLDER_RESCHEDULE -> "La función del " + format(email.previousStartsAt()) + " pasó al "
                    + format(email.startsAt()) + ". Tu entrada sigue valiendo.";
            case TRANSFER_SENT -> "La entrada quedó a nombre de otra cuenta. Tu código anterior ya no sirve.";
            case TRANSFER_RECEIVED -> "Ya está en tu cuenta, con un código nuevo.";
            case TRANSFER_INVITE -> "Creá tu cuenta de Ticking con este email y verificalo: la entrada aparece"
                    + " sola en Mis entradas. Tiene que ser antes de que empiece la función.";
            default -> throw new IllegalStateException("Not a notice: " + email.kind());
        };
    }

    private static LinkText linkText(Email email) {
        if (email.kind() == Email.Kind.SELLER_BROKEN) {
            return new LinkText(
                    "No pudimos renovar el acceso a tu cuenta de Mercado Pago. Hasta que la vuelvas a conectar no"
                            + " se pueden vender entradas ni publicar shows.",
                    "Conectar Mercado Pago",
                    "Si ya la conectaste de nuevo, ignorá este mensaje.");
        }
        return email.kind() == Email.Kind.VERIFY_EMAIL
                ? new LinkText(
                        "Confirmá que este email es tuyo para poder comprar entradas. El link dura 24 horas.",
                        "Verificar mi email",
                        "Si no creaste una cuenta en Ticking, no abras el link: ignorá este mensaje.")
                : new LinkText(
                        "Pediste cambiar tu contraseña. El link dura 1 hora y sirve una sola vez.",
                        "Elegir una contraseña nueva",
                        "Si no lo pediste, ignorá este mensaje: tu contraseña no cambia.");
    }

    private record LinkText(String intro, String action, String otherwise) {}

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
                ? ticket.sectorName() + ", entrada general"
                : ticket.sectorName() + ", fila " + ticket.row() + ", asiento " + ticket.number();
    }

    private static String format(Instant moment) {
        return WHEN.format(moment);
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
