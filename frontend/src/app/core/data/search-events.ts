import { EventSummary, SearchFilters } from './models';

/** Lower case without accents, so "cordoba" finds "Córdoba". */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es-AR')
    .trim();
}

function matchesText(event: EventSummary, text: string): boolean {
  const haystack = normalizeText(`${event.name} ${event.shortName} ${event.venue}`);
  return normalizeText(text)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/** Applies every given filter and sorts by date. Missing filters match everything. */
export function filterEvents(events: EventSummary[], filters: SearchFilters): EventSummary[] {
  const { text, city, category, from, to, maxPrice } = filters;
  return events
    .filter((event) => {
      const day = event.startsAt.slice(0, 10);
      return (
        (!text || matchesText(event, text)) &&
        (!city || event.city === city) &&
        (!category || event.category === category) &&
        (!from || day >= from) &&
        (!to || day <= to) &&
        (maxPrice === undefined || event.fromPrice <= maxPrice)
      );
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
