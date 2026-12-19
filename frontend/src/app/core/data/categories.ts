import { CategoryId, Category, PosterShape } from './models';

function art(bg: string, fg: string, accent: string, shape: PosterShape) {
  return { palette: { bg, fg, accent }, shape };
}

/** The categories of the home page. The posters are content, like an event's flyer. */
const CATEGORIES: (Omit<Category, 'countLabel'> & { one: string; many: string })[] = [
  {
    id: 'recitales',
    name: 'Recitales',
    one: 'show',
    many: 'shows',
    poster: art('#FF5A1F', '#161B30', '#FF8A5C', 'disc'),
  },
  {
    id: 'deportes',
    name: 'Deportes',
    one: 'partido',
    many: 'partidos',
    poster: art('#0B3D91', '#F7F8FA', '#16509F', 'stripes'),
  },
  {
    id: 'teatro',
    name: 'Teatro',
    one: 'obra',
    many: 'obras',
    poster: art('#141414', '#F2E8D5', '#2A2A2A', 'block'),
  },
  {
    id: 'cine',
    name: 'Cine',
    one: 'película',
    many: 'películas',
    poster: art('#B7A4FF', '#161B30', '#C9BBFF', 'arc'),
  },
];

/** The categories with how many events each one has right now. */
export function categoriesFor(counts: { category: CategoryId; count: number }[]): Category[] {
  const count = (id: CategoryId) => counts.find((entry) => entry.category === id)?.count ?? 0;
  return CATEGORIES.map(({ id, name, poster, one, many }) => ({
    id,
    name,
    poster,
    countLabel: `${count(id)} ${count(id) === 1 ? one : many}`,
  }));
}
