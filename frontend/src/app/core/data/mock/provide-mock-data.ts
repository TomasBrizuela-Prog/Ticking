import { Provider } from '@angular/core';
import {
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  ORDERS_REPOSITORY,
  VENUES_REPOSITORY,
} from '../repositories';
import { MockDatabase } from './mock-database';
import { MockEventsRepository } from './mock-events.repository';
import { MockInventoryRepository } from './mock-inventory.repository';
import { MockOrdersRepository } from './mock-orders.repository';
import { MockVenuesRepository } from './mock-venues.repository';

/** In-memory fakes of the buying flow, for unit tests. The application uses the backend. */
export function provideMockData(): Provider[] {
  return [
    MockDatabase,
    { provide: EVENTS_REPOSITORY, useClass: MockEventsRepository },
    { provide: VENUES_REPOSITORY, useClass: MockVenuesRepository },
    { provide: INVENTORY_REPOSITORY, useClass: MockInventoryRepository },
    { provide: ORDERS_REPOSITORY, useClass: MockOrdersRepository },
  ];
}
