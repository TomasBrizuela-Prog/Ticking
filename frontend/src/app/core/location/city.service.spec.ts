import { TestBed } from '@angular/core/testing';
import { nearestCity } from './cities';
import { CityService, GEOLOCATION } from './city.service';

function geolocationAt(latitude: number, longitude: number): Geolocation {
  return {
    getCurrentPosition: (success: PositionCallback) =>
      success({ coords: { latitude, longitude } } as GeolocationPosition),
  } as Geolocation;
}

const DENIED = {
  getCurrentPosition: (_success: PositionCallback, failure: PositionErrorCallback) =>
    failure({ code: 1 } as GeolocationPositionError),
} as Geolocation;

function createService(geolocation: Geolocation | null): CityService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: GEOLOCATION, useValue: geolocation }],
  });
  return TestBed.inject(CityService);
}

describe('CityService', () => {
  beforeEach(() => localStorage.clear());

  it('finds the nearest city', () => {
    expect(nearestCity(-34.92, -57.95)).toBe('CABA'); // La Plata
    expect(nearestCity(-31.65, -64.43)).toBe('Córdoba'); // Alta Gracia
    expect(nearestCity(-33.3, -60.2)).toBe('Rosario'); // San Nicolás
    expect(nearestCity(-33.67, -69.0)).toBe('Mendoza');
  });

  it('uses the location on the first visit', () => {
    const service = createService(geolocationAt(-32.95, -60.64));

    expect(service.city()).toBe('Rosario');
    expect(service.hint()).toBe('Según tu ubicación');
  });

  it.each([
    ['denied', DENIED],
    ['unavailable', null],
  ])('falls back to Córdoba when geolocation is %s', (_, geolocation) => {
    const service = createService(geolocation);

    expect(service.city()).toBe('Córdoba');
    expect(service.source()).toBe('default');
  });

  it('remembers a manual choice and does not ask for the location again', () => {
    createService(DENIED).select('Mendoza');
    const geolocation = { getCurrentPosition: vi.fn() } as unknown as Geolocation;

    const service = createService(geolocation);

    expect(service.city()).toBe('Mendoza');
    expect(service.hint()).toBe('Elegiste otra ciudad');
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('keeps a manual choice made while the location was still pending', () => {
    let answer: PositionCallback = () => undefined;
    const slow = {
      getCurrentPosition: (success: PositionCallback) => (answer = success),
    } as unknown as Geolocation;
    const service = createService(slow);

    service.select('CABA');
    answer({ coords: { latitude: -32.9, longitude: -68.8 } } as GeolocationPosition);

    expect(service.city()).toBe('CABA');
  });

  it('ignores corrupt stored data', () => {
    localStorage.setItem('ticking.city', 'not json');

    expect(createService(null).city()).toBe('Córdoba');
  });
});
