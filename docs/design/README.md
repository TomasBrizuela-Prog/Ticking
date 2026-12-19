# TICKING design reference

This folder is the visual and behavioral spec for the frontend. The mockups in `mockups/` are HTML files with inline styles and a small `DCLogic` script that generates their data. Port their layout, sizes, colors, typography, copy and interactions to Angular. Do not copy their runtime (`x-dc`, `sc-for`, `sc-if`, `support.js`).

| File | Screen |
| --- | --- |
| `mockups/Main.dc.html` | Home |
| `mockups/Selector.dc.html` | Seat selection in 3D |
| `mockups/Entrada.dc.html` | Ticket on mobile (QR) |

## Visual direction: "Maqueta + holograma"

The venue looks like a white architect's scale model resting on a pearl-grey table. Interface panels are plaster sheets with one soft shadow. The only shine is the iridescent foil of physical ticket holograms, and it marks only what belongs to the user.

### Principles

1. **Iridescent means yours.** The cyan → lilac → peach gradient appears only on the user's selected seats, their hold and their ticket. Never on buttons, backgrounds or decoration.
2. **Signage, not labels.** Big Shoulders Display, uppercase, is stadium signage: only for show, venue, sector and gate names. Everything else is Albert Sans in sentence case.
3. **The model leads.** The 3D scene is the protagonist. Panels are plaster on pearl with the model shadow; nothing else has a shadow.
4. **Final price always.** Every price includes all fees. The total uses the price style in ink; the breakdown is smaller and secondary.
5. **One orchestrated motion moment.** Entering a venue: a curtain with the venue name, the model flies in and tilts into place, the stands rise one by one. The rest of the UI only responds to the user. Respect `prefers-reduced-motion`.

### Tokens

| Token | Value | Use |
| --- | --- | --- |
| perla | #E8EBF0 | Page background |
| yeso | #F7F8FA | Raised surfaces, the 3D model material |
| tinta | #161B30 | Main text, primary button, available seats |
| grafito | #545B73 | Secondary text |
| niebla | #C5CBD8 | Borders, dividers, sold seats (never text) |
| holo-cian / holo-lila / holo-durazno | #7FDCEB / #B7A4FF / #FFBFA3 | Iridescent gradient, only for user-owned things |
| alerta | #B4372F | Errors, low availability, last minute of the hold |

Spacing 8 / 16 / 24 / 40 px. Radius 4 px (inputs, chips), 12 px (panels, ticket), 999 px (buttons, quantity stepper). Shadow: `0 1px 2px rgba(22,27,48,.08), 0 12px 32px rgba(22,27,48,.10)`.

Type: senal-xl 96/88, senal-l 56/52, senal-m 32/32 (Big Shoulders Display 700–900, uppercase); texto-l 18/28, texto 16/24, ui 14/20, precio 24/28 tabular (Albert Sans).

Event posters and category tiles use their own palettes as content data (in the real product they are producers' flyers).

### Voice

Spanish (Argentina), "vos", plain verbs: "Elegí cuántas entradas", "Pagar $224.000". Errors say what happened and what to do, without apologizing. No exclamation marks, no fake urgency.

## Función de noche

Venues with a 3D model of their own (Estadio Monumental first) are shown as they look during a
show: dark, lit from above and from the stage, everything else in shadow.

**Only the scene is dark.** The header, panels, buttons, labels and the 2D map keep "Maqueta +
holograma". The night palette is used by the 3D canvas, its floating labels and nothing else.

| Token | Value | Use |
|---|---|---|
| `--color-night-sky` | `#06080F` | Background |
| `--color-night-ground` | `#0B0E1B` | Ground |
| `--color-night-field` | `#1C2236` | Covered pitch |
| `--color-night-structure` | `#555D7C` | Concrete |
| `--color-night-steel` | `#8D95B5` | Trusses, towers |
| `--color-night-seat` | `#3F4A86` | Seats seen from far away |
| `--color-night-seat-closed` | `#262B45` | Stands not on sale |
| `--color-night-floor-lit` | `#AAB1C6` | House lights of the section being seated |
| `--color-night-chair-sold` | `#6A7191` | Sold chairs |
| `--color-night-light` | `#DFE5FF` | Light from above |
| `--color-night-beam` | `#8EA6FF` | Beams and haze |
| `--color-night-screen` | `#2C37A0` | Stage screens |
| `--color-night-led` | `#24177A` | LED ribbon background |
| `--color-night-led-text` | `#F7F8FA` | LED ribbon text |
| `--color-night-led-price` | `#FFB454` | LED ribbon prices |
| `--color-night-glow` | `#FFD27A` | Hovered or focused section |
| `--color-night-crowd` | `#CFD8FF` | Shimmer over sold seats |

Seat colors follow the usual rules. When a section is opened for seating, its house lights come
up so that the available chairs can be tinta; sold chairs are dimmed; yours are iridescent. The
hover glow is amber on purpose: the holographic gradient stays reserved for what is the buyer's.

Life in the scene is subtle: sweeping stage beams, glowing screens, haze, a faint shimmer over
sold seats and a slow camera drift. With `prefers-reduced-motion` there is no idle motion and
camera changes are instant cuts.

## 3D venue approach

- Each venue is a JSON `VenueSpec`: stage or screen, plus sectors defined by shape (ring, arc, straight block or free polygon), rows, seats per row, radius, angle, slope and tier height.
- A generator turns the spec into geometry: stands as simple meshes, seats as one `InstancedMesh` with per-instance color (available, sold, yours).
- Generators: `bowl` (stadium), `arena`, `theatre`, `cinema`. Cinema rooms inherit from 4–5 base templates plus a patch (removed seats, wheelchair spaces, premium rows).
- Seated sectors are seat by seat; standing zones (campo, popular) are capacity counters shown as volumes.
- "View from my seat": the camera animates to the seat position and looks at the stage. No photos or renders.
- Camera: general view and seat view with smooth animated transitions, orbit/rotate controls, render on demand (not a constant 60 fps loop), 2D top-down fallback for accessibility and low-end devices.
