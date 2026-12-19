import { GENERATED_POSTER_PALETTE } from '../generated-poster';
import { CategoryId, CityName, EventSummary, HeroContent, Performance, PosterArt } from '../models';

/** How the site shows an event. Events created by organizers have none yet. */
export interface EventPresentation {
  shortName?: string;
  poster?: PosterArt;
  hero?: HeroContent;
  highDemand?: boolean;
  movie?: { genreLabel: string; showtimes: string[] };
}

/** A published event as `/api/events` returns it. Prices are final, in cents. */
export interface PublishedEvent {
  id: string;
  name: string;
  category: CategoryId;
  description: string;
  flyerUrl: string | null;
  thumbnailUrl?: string | null;
  doorsOpen?: string | null;
  address?: string | null;
  minimumAge?: number | null;
  venueId: string;
  venueName: string;
  city: CityName;
  /** Soonest first. */
  performances: Performance[];
  prices: { zoneId: string; zoneName: string; price: number }[];
  presentation?: EventPresentation | null;
  cancelled?: boolean;
  purchaseLimit?: number;
}

const DAY = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** "Sáb 1 may" */
export function shortDate(instant: string): string {
  const text = DAY.format(new Date(instant)).replace(/[.,]/g, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function toEventSummary(event: PublishedEvent): EventSummary {
  // The dates shown are those that still happen, unless none does.
  const next = event.performances.find((performance) => !performance.cancelled);
  const startsAt = (next ?? event.performances[0]).startsAt;
  const presentation = event.presentation ?? {};
  const poster = presentation.poster ?? {
    palette: GENERATED_POSTER_PALETTE,
    shape: 'stripes' as const,
  };
  return {
    id: event.id,
    name: event.name,
    shortName: presentation.shortName ?? event.name,
    category: event.category,
    city: event.city,
    venue: `${event.venueName}, ${event.city}`,
    venueId: event.venueId,
    dateLabel: shortDate(startsAt),
    startsAt,
    performances: event.performances,
    fromPrice: Math.min(...event.prices.map((price) => price.price)),
    availability: { label: 'Lugares disponibles', level: 'available' },
    poster: {
      ...poster,
      imageUrl: event.flyerUrl ?? undefined,
      thumbnailUrl: event.thumbnailUrl ?? undefined,
    },
    doorsOpen: event.doorsOpen ?? undefined,
    address: event.address ?? undefined,
    minimumAge: event.minimumAge ?? undefined,
    cancelled: event.cancelled,
    purchaseLimit: event.purchaseLimit,
    hero: presentation.hero,
    highDemand: presentation.highDemand,
    description: event.description || undefined,
    zonePrices: event.prices.map(({ zoneId, zoneName, price }) => ({
      id: zoneId,
      name: zoneName,
      price,
    })),
  };
}
