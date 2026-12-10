import { Category, CityName, EventSummary, Movie, PosterShape } from '../models';

// Content ported from docs/design/mockups/Main.dc.html.

function art(bg: string, fg: string, accent: string, shape: PosterShape) {
  return { palette: { bg, fg, accent }, shape };
}

const AVAILABLE = { label: 'Lugares disponibles', level: 'available' } as const;

export const EVENTS: EventSummary[] = [
  {
    id: 'lumbre',
    name: 'Lumbre: Marea alta',
    shortName: 'Lumbre',
    category: 'recitales',
    city: 'CABA',
    venue: 'Estadio Más Monumental, CABA',
    venueId: 'monumental',
    dateLabel: 'Sáb 13 mar',
    startsAt: '2027-03-13T21:00:00-03:00',
    fromPrice: 9_240_000,
    availability: { label: 'Quedan pocas en campo', level: 'low' },
    poster: art('#FF5A1F', '#161B30', '#FFD23F', 'disc'),
    hero: {
      tag: 'Recital',
      description:
        'La banda cordobesa cierra su gira en River con su show más grande: dos horas y media, escenario con pasarela al campo y los invitados de Marea alta.',
      whenLabel: 'Sábado 13 de marzo de 2027, 21 h. Estadio Más Monumental, CABA',
      bandColor: '#3A1607',
      titleColor: '#FFB38F',
    },
  },
  {
    id: 'noche',
    name: 'Noche Eléctrica',
    shortName: 'Noche Eléctrica',
    category: 'recitales',
    city: 'CABA',
    venue: 'Movistar Arena, CABA',
    venueId: 'movistar-arena',
    dateLabel: 'Vie 5 mar',
    startsAt: '2027-03-05T22:00:00-03:00',
    fromPrice: 7_190_000,
    availability: { label: 'Campo agotado', level: 'low' },
    poster: art('#1B1F5E', '#F7F8FA', '#7FDCEB', 'stripes'),
    hero: {
      tag: 'Electrónica',
      description:
        'Seis horas de electrónica con escenario 360 en el centro de la arena. Cuatro artistas, un solo set continuo.',
      whenLabel: 'Viernes 5 de marzo de 2027, 22 h. Movistar Arena, CABA',
      bandColor: '#10133A',
      titleColor: '#9DE6F2',
    },
  },
  {
    id: 'vera',
    name: 'Vera Solís',
    shortName: 'Vera Solís',
    category: 'recitales',
    city: 'Córdoba',
    venue: 'Quality Arena, Córdoba',
    venueId: 'quality-arena',
    dateLabel: 'Sáb 6 mar',
    startsAt: '2027-03-06T21:00:00-03:00',
    fromPrice: 5_430_000,
    availability: { label: 'Plateas disponibles', level: 'available' },
    poster: art('#F2C9D6', '#6B1033', '#E8577E', 'arc'),
    hero: {
      tag: 'Pop',
      description:
        'Presenta su segundo disco en Córdoba con banda completa, cuerdas y un bloque acústico en el centro de la arena.',
      whenLabel: 'Sábado 6 de marzo de 2027, 21 h. Quality Arena, Córdoba',
      bandColor: '#4A0E25',
      titleColor: '#F6B8CB',
    },
  },
  {
    id: 'clasico',
    name: 'Talleres vs. Belgrano',
    shortName: 'El clásico',
    category: 'deportes',
    city: 'Córdoba',
    venue: 'Estadio Mario A. Kempes, Córdoba',
    venueId: 'kempes',
    dateLabel: 'Sáb 27 feb',
    startsAt: '2027-02-27T19:00:00-03:00',
    fromPrice: 2_650_000,
    availability: { label: 'Quedan 320 en platea alta', level: 'low' },
    poster: art('#0B3D91', '#F7F8FA', '#F7F8FA', 'stripes'),
    hero: {
      tag: 'Fútbol',
      description:
        'El clásico cordobés por la fecha 6. Elegí platea con vista a todo el campo y mirá la cancha desde tu butaca antes de comprar.',
      whenLabel: 'Sábado 27 de febrero de 2027, 19 h. Estadio Kempes, Córdoba',
      bandColor: '#07224F',
      titleColor: '#9FC0F5',
    },
  },
  {
    id: 'tango',
    name: 'La Ruta del Tango',
    shortName: 'Ruta del Tango',
    category: 'teatro',
    city: 'CABA',
    venue: 'Teatro Gran Rex, CABA',
    venueId: 'gran-rex',
    dateLabel: 'Sáb 20 feb',
    startsAt: '2027-02-20T20:30:00-03:00',
    fromPrice: 4_800_000,
    availability: { label: 'Plateas disponibles', level: 'available' },
    poster: art('#141414', '#F2E8D5', '#D7263D', 'block'),
    hero: {
      tag: 'Teatro',
      description:
        'Orquesta típica, doce bailarines y un recorrido por cien años de tango porteño en una sola noche.',
      whenLabel: 'Sábado 20 de febrero de 2027, 20.30 h. Teatro Gran Rex, CABA',
      bandColor: '#240A0E',
      titleColor: '#F0A0AA',
    },
  },
  {
    id: 'sierras',
    name: 'Festival Sierras',
    shortName: 'Festival Sierras',
    category: 'festivales',
    city: 'Córdoba',
    venue: 'Aeródromo Santa María, Córdoba',
    venueId: 'aerodromo',
    dateLabel: '12 al 14 feb',
    startsAt: '2027-02-12T16:00:00-03:00',
    fromPrice: 6_500_000,
    availability: { label: 'Abono 3 días disponible', level: 'available' },
    poster: art('#2E5E3A', '#FFF3B0', '#F2A541', 'disc'),
    hero: {
      tag: 'Festival',
      description:
        'Tres días, tres escenarios y más de cuarenta bandas al pie de las sierras. Abono completo o entrada por día.',
      whenLabel: 'Del 12 al 14 de febrero de 2027. Aeródromo Santa María de Punilla, Córdoba',
      bandColor: '#14301C',
      titleColor: '#FFE38A',
    },
  },
  {
    id: 'risa',
    name: 'Risa Federal',
    shortName: 'Risa Federal',
    category: 'teatro',
    city: 'Córdoba',
    venue: 'Teatro del Libertador, Córdoba',
    venueId: 'libertador',
    dateLabel: 'Jue 25 feb',
    startsAt: '2027-02-25T21:00:00-03:00',
    fromPrice: 2_200_000,
    availability: AVAILABLE,
    poster: art('#FFE14D', '#161B30', '#161B30', 'arc'),
  },
  {
    id: 'lago',
    name: 'El lago de los cisnes',
    shortName: 'El lago',
    category: 'teatro',
    city: 'CABA',
    venue: 'Teatro Ópera, CABA',
    venueId: 'opera',
    dateLabel: 'Dom 7 mar',
    startsAt: '2027-03-07T19:00:00-03:00',
    fromPrice: 5_800_000,
    availability: { label: 'Últimas filas de pullman', level: 'low' },
    poster: art('#DDE6F5', '#23305C', '#9DB1DE', 'disc'),
  },
  {
    id: 'puerto',
    name: 'Jazz en el Puerto',
    shortName: 'Jazz Puerto',
    category: 'recitales',
    city: 'Rosario',
    venue: 'Teatro El Círculo, Rosario',
    venueId: 'circulo',
    dateLabel: 'Vie 26 feb',
    startsAt: '2027-02-26T21:00:00-03:00',
    fromPrice: 3_100_000,
    availability: AVAILABLE,
    poster: art('#13294B', '#F4D58D', '#2B4C7E', 'arc'),
  },
  {
    id: 'rio',
    name: 'Noche de Cumbia',
    shortName: 'Cumbia',
    category: 'recitales',
    city: 'Rosario',
    venue: 'Metropolitano, Rosario',
    venueId: 'metropolitano',
    dateLabel: 'Sáb 27 feb',
    startsAt: '2027-02-27T23:00:00-03:00',
    fromPrice: 2_850_000,
    availability: AVAILABLE,
    poster: art('#E83F6F', '#FFF2F5', '#FFBF00', 'stripes'),
  },
  {
    id: 'andes',
    name: 'Cordillera Rock',
    shortName: 'Cordillera',
    category: 'recitales',
    city: 'Mendoza',
    venue: 'Arena Maipú, Mendoza',
    venueId: 'arena-maipu',
    dateLabel: 'Sáb 27 feb',
    startsAt: '2027-02-27T21:00:00-03:00',
    fromPrice: 4_700_000,
    availability: AVAILABLE,
    poster: art('#5A3E7A', '#F7F8FA', '#8A6BB0', 'block'),
  },
  {
    id: 'vino',
    name: 'Orquesta de los Andes',
    shortName: 'Orquesta',
    category: 'teatro',
    city: 'Mendoza',
    venue: 'Teatro Independencia, Mendoza',
    venueId: 'independencia',
    dateLabel: 'Dom 28 feb',
    startsAt: '2027-02-28T20:00:00-03:00',
    fromPrice: 2_400_000,
    availability: AVAILABLE,
    poster: art('#7A1E2C', '#F6E7D7', '#A33A4A', 'disc'),
  },
];

/** The first four events are the featured carousel. */
export const FEATURED_IDS = ['lumbre', 'noche', 'vera', 'clasico'];

export const MOST_SEARCHED_IDS = ['lumbre', 'noche', 'clasico', 'vera', 'sierras', 'tango'];

export const CATEGORIES: Category[] = [
  {
    id: 'recitales',
    name: 'Recitales',
    countLabel: '48 shows',
    poster: art('#FF5A1F', '#161B30', '#FF8A5C', 'disc'),
  },
  {
    id: 'deportes',
    name: 'Deportes',
    countLabel: '23 partidos',
    poster: art('#0B3D91', '#F7F8FA', '#16509F', 'stripes'),
  },
  {
    id: 'teatro',
    name: 'Teatro',
    countLabel: '31 obras',
    poster: art('#141414', '#F2E8D5', '#2A2A2A', 'block'),
  },
  {
    id: 'cine',
    name: 'Cine',
    countLabel: '19 películas',
    poster: art('#B7A4FF', '#161B30', '#C9BBFF', 'arc'),
  },
];

export const MOVIES: Movie[] = [
  {
    id: 'orbita-9',
    title: 'Órbita 9',
    genreLabel: 'Estreno, ciencia ficción',
    poster: art('#0E1A2B', '#FFB703', '#1F3A5F', 'arc'),
    showtimes: ['18:00', '20:30', '23:00'],
  },
  {
    id: 'casa-del-puerto',
    title: 'La casa del puerto',
    genreLabel: 'Drama',
    poster: art('#C9D6C1', '#1E3022', '#9FB596', 'block'),
    showtimes: ['17:15', '21:40'],
  },
  {
    id: 'pampa-salvaje',
    title: 'Pampa salvaje',
    genreLabel: 'Aventura',
    poster: art('#E9A23B', '#2B1600', '#F6C66B', 'disc'),
    showtimes: ['16:00', '19:10', '22:20'],
  },
  {
    id: 'niebla',
    title: 'Niebla',
    genreLabel: 'Terror',
    poster: art('#1A1A1D', '#E8EBF0', '#4E4E57', 'stripes'),
    showtimes: ['20:00', '23:30'],
  },
  {
    id: 'viaje-a-la-luna',
    title: 'Viaje a la luna',
    genreLabel: 'Animación',
    poster: art('#B7E3F0', '#14324A', '#FFFFFF', 'disc'),
    showtimes: ['14:30', '16:45'],
  },
  {
    id: 'ultimo-tren',
    title: 'El último tren',
    genreLabel: 'Suspenso',
    poster: art('#5B1A2E', '#F7D6DF', '#7E2A44', 'arc'),
    showtimes: ['19:00', '22:00'],
  },
];

const MOVIE_CITY: CityName = 'Córdoba';
const MOVIE_PRICE = 980_000;

/** A movie seen as a bookable event: its first screening in the mock cinema room. */
export function movieAsEvent(movie: Movie): EventSummary {
  return {
    id: movie.id,
    name: movie.title,
    shortName: movie.title,
    category: 'cine',
    city: MOVIE_CITY,
    venue: 'Cine Sala 1, Córdoba',
    venueId: 'cinema-room-1',
    dateLabel: 'Sáb 13 feb',
    startsAt: `2027-02-13T${movie.showtimes[0]}:00-03:00`,
    fromPrice: MOVIE_PRICE,
    availability: AVAILABLE,
    poster: movie.poster,
  };
}
