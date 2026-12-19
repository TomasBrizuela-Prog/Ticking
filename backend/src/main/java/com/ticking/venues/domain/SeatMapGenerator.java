package com.ticking.venues.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.venues.api.SeatMap;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Lists the places of a venue spec. It is the server side of the frontend's VenueGenerator and
 * must produce the same seat ids: the browser draws them, the server decides who owns them.
 * Positions are not needed here.
 */
public final class SeatMapGenerator {

    private SeatMapGenerator() {}

    public static SeatMap generate(String venueId, JsonNode spec) {
        return switch (spec.path("generator").asText()) {
            case "bowl" -> bowl(venueId, spec);
            case "stadium" -> stadium(venueId, spec);
            case "standing" -> new SeatMap(List.of(), standingAreas(spec));
            default -> rows(venueId, spec);
        };
    }

    /** A real stadium: every section lists how many seats each of its rows has. */
    private static SeatMap stadium(String venueId, JsonNode spec) {
        List<SeatMap.Seat> seats = new ArrayList<>();
        for (JsonNode sector : spec.path("sectors")) {
            int firstRow = sector.path("firstRow").asInt();
            for (int rowIndex = 0; rowIndex < sector.path("rowSeats").size(); rowIndex++) {
                String row = String.valueOf(firstRow + rowIndex);
                for (int number = 1; number <= sector.path("rowSeats").path(rowIndex).asInt(); number++) {
                    seats.add(seat(venueId, sector, row, number));
                }
            }
        }
        return new SeatMap(seats, standingAreas(spec));
    }

    /** A stadium or bowl has one field; an open-air venue lists its areas. */
    private static List<SeatMap.StandingArea> standingAreas(JsonNode spec) {
        List<SeatMap.StandingArea> areas = new ArrayList<>();
        if (spec.path("field").has("sectorId")) {
            areas.add(standingArea(spec.path("field")));
        }
        spec.path("areas").forEach(area -> areas.add(standingArea(area)));
        return areas;
    }

    private static SeatMap.StandingArea standingArea(JsonNode area) {
        return new SeatMap.StandingArea(
                area.path("sectorId").asText(),
                area.path("name").asText(),
                area.path("zoneId").asText(),
                area.path("gate").asText(),
                area.path("capacity").asInt());
    }

    private static SeatMap bowl(String venueId, JsonNode spec) {
        List<SeatMap.Seat> seats = new ArrayList<>();
        for (JsonNode sector : spec.path("sectors")) {
            for (int rowIndex = 0; rowIndex < sector.path("tiers").size(); rowIndex++) {
                addBowlRow(seats, venueId, spec, sector, rowIndex);
            }
        }
        return new SeatMap(seats, standingAreas(spec));
    }

    /** One tier of a sector: seats are numbered along its arcs, skipping aisles and the stage. */
    private static void addBowlRow(
            List<SeatMap.Seat> seats, String venueId, JsonNode spec, JsonNode sector, int rowIndex) {
        JsonNode tier = spec.path("tiers").path(sector.path("tiers").path(rowIndex).asInt());
        String row = String.valueOf(sector.path("firstRow").asInt() + rowIndex);
        int slots = tier.path("seatSlots").asInt();
        int number = 0;
        for (JsonNode arc : sector.path("arcs")) {
            double from = arc.path(0).asDouble();
            double to = arc.path(1).asDouble();
            for (int slot = 0; slot < slots; slot++) {
                double degrees = (slot * 360.0) / slots;
                if (degrees >= from && degrees < to && !isAisle(degrees, spec) && !isInStageGap(degrees, spec)) {
                    number++;
                    seats.add(seat(venueId, sector, row, number));
                }
            }
        }
    }

    private static boolean isAisle(double degrees, JsonNode spec) {
        JsonNode aisles = spec.path("aisles");
        return degrees % aisles.path("everyDegrees").asDouble() < aisles.path("widthDegrees").asDouble();
    }

    private static boolean isInStageGap(double degrees, JsonNode spec) {
        JsonNode gap = spec.path("stage").path("gap");
        return degrees > gap.path(0).asDouble() && degrees < gap.path(1).asDouble();
    }

    /** Cinema or theatre: numbered rows, minus the seats a room removes. */
    private static SeatMap rows(String venueId, JsonNode spec) {
        Set<String> removed = new HashSet<>();
        spec.path("patch").path("removed").forEach(seat -> removed.add(seat.asText()));
        List<SeatMap.Seat> seats = new ArrayList<>();
        for (JsonNode rowNode : spec.path("rows")) {
            String row = rowNode.asText();
            JsonNode sector = sectorOfRow(spec, row);
            for (int number = 1; number <= spec.path("seatsPerRow").asInt(); number++) {
                if (!removed.contains(row + "-" + number)) {
                    seats.add(seat(venueId, sector, row, number));
                }
            }
        }
        return new SeatMap(seats, List.of());
    }

    private static JsonNode sectorOfRow(JsonNode spec, String row) {
        for (JsonNode sector : spec.path("sectors")) {
            for (JsonNode candidate : sector.path("rows")) {
                if (candidate.asText().equals(row)) {
                    return sector;
                }
            }
        }
        throw new IllegalStateException("Row " + row + " does not belong to any sector");
    }

    private static SeatMap.Seat seat(String venueId, JsonNode sector, String row, int number) {
        String sectorId = sector.path("id").asText();
        return new SeatMap.Seat(
                venueId + ":" + sectorId + ":" + row + ":" + number,
                sectorId,
                sector.path("name").asText(),
                sector.path("zoneId").asText(),
                sector.path("gate").asText(),
                row,
                number);
    }
}
