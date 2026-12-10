import { Provider } from '@angular/core';
import { MockEventsRepository } from '../mock/mock-events.repository';
import { MockVenuesRepository } from '../mock/mock-venues.repository';
import { EVENTS_REPOSITORY, VENUES_REPOSITORY } from '../repositories';
import { CatalogEventsRepository } from './catalog-events.repository';
import { CatalogVenuesRepository } from './catalog-venues.repository';

/** Connects events and venues to the backend. Goes after `provideMockData()`. */
export function provideCatalog(): Provider[] {
  return [
    MockEventsRepository,
    MockVenuesRepository,
    { provide: EVENTS_REPOSITORY, useClass: CatalogEventsRepository },
    { provide: VENUES_REPOSITORY, useClass: CatalogVenuesRepository },
  ];
}
