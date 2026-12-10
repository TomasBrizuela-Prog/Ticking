import { CityName } from '../data/models';

export interface City {
  name: CityName;
  latitude: number;
  longitude: number;
}

export const CITIES: City[] = [
  { name: 'Córdoba', latitude: -31.4201, longitude: -64.1888 },
  { name: 'CABA', latitude: -34.6037, longitude: -58.3816 },
  { name: 'Rosario', latitude: -32.9442, longitude: -60.6505 },
  { name: 'Mendoza', latitude: -32.8895, longitude: -68.8458 },
];

export const DEFAULT_CITY: CityName = 'Córdoba';

const EARTH_RADIUS_KM = 6371;

/** Great circle distance (haversine). */
function distanceKm(a: { latitude: number; longitude: number }, b: City): number {
  const radians = Math.PI / 180;
  const deltaLatitude = (b.latitude - a.latitude) * radians;
  const deltaLongitude = (b.longitude - a.longitude) * radians;
  const h =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(a.latitude * radians) *
      Math.cos(b.latitude * radians) *
      Math.sin(deltaLongitude / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function nearestCity(latitude: number, longitude: number): CityName {
  const here = { latitude, longitude };
  return CITIES.reduce((best, city) =>
    distanceKm(here, city) < distanceKm(here, best) ? city : best,
  ).name;
}
