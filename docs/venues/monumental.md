# Estadio Más Monumental: model sources and assumptions

The model of the Monumental is an approximation built from public information. This page
separates what comes from a source from what was decided for the model. It was researched in
December 2026.

## Sources

| Key | Source |
|---|---|
| W | [Estadio Monumental (Buenos Aires), Spanish Wikipedia](https://es.wikipedia.org/wiki/Estadio_Monumental_(Buenos_Aires)) |
| M | [La Página Millonaria, capacity sector by sector (February 2023)](https://lapaginamillonaria.com/riverplate/Sector-por-sector-como-queda-la-distribuida-la-capacidad-del-Estadio-Monumental-20230201-0010.html) |
| R | [La Página Millonaria, concerts and the pitch](https://lapaginamillonaria.com/riverplate/recitales-en-el-monumental-como-se-recupera-el-campo-de-juego-de-river-y-que-otros-shows-se-vienen-20231127-LPM-34186.html) |

No satellite measurement or architectural plan was used: the footprint and heights are
estimates.

## What comes from a source

| Fact | Source |
|---|---|
| Four stands: Sívori and Centenario behind the goals, San Martín and Belgrano along the sides | W, M |
| Levels baja, media and alta in each stand; the lower one split in inferior and superior | M |
| Official capacity of 85,018 (March 2025) | W |
| Seated capacity by stand, about 26,900 Sívori, 17,800 San Martín, 25,200 Centenario, 13,400 Belgrano (2023) | M |
| Pitch of 105 × 70 m | W |
| A 360° LED ring on the middle level (January 2025) | W |
| No roof over the stands today; a roof over them is planned | W |
| Concert stage at the Centenario end, with the pitch covered for the standing audience | R |

## What was decided for the model

- **Footprint:** a superellipse of 72 × 54 m radii (exponent 2.2) as the inner edge; the outer
  wall ends about 55 m farther out. Levels rise from 1.2 m to about 40 m.
- **Which side is which:** San Martín is on the right of the stage looking from the Sívori end
  and Belgrano on the left. No source gave the compass orientation.
- **Sections:** each stand and level is cut in lettered blocks (A, B, C...), separated by
  aisles. The letters are ours, not the club's.
- **Seats:** one every 0.5 m, rows 0.75 to 0.8 m apart, no missing seats for structure or
  boxes. This gives 57,009 seats in the three stands on sale, against about 58,000 in the 2023
  figures for the same stands.
- **Centenario:** it stands behind the stage, so it is modeled but not sold.
- **Standing field:** 16,000 places. No source gave a concert figure.
- **Gates:** Sívori F, San Martín K, Belgrano C, field B. They are placeholders.
- **Stage:** end stage with runway, screens, line arrays and a truss roof. Its size is typical
  of stadium tours, not of a particular show.
- **Towers:** the four towers on the field are the delay towers of a concert. No permanent
  floodlight tower is modeled, because no source confirmed their number or place.
- **Roof:** only the stage has one. The stadium's own roof is not built yet, so it is not drawn.
- **LED ribbons:** the real ring is on the middle level. The product also puts a ribbon on the
  edge of the lower and upper levels, to show each level's "desde" price.

## Changing the model

The geometry lives in `tools/venue-builder/make-monumental-spec.mjs`; see that folder's
`README.md` to regenerate the spec and the 3D files.
