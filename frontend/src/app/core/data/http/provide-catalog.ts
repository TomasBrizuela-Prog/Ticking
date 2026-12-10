import { Provider } from '@angular/core';
import {
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  ORDERS_REPOSITORY,
  VENUES_REPOSITORY,
} from '../repositories';
import { CatalogEventsRepository } from './catalog-events.repository';
import { CatalogVenuesRepository } from './catalog-venues.repository';
import { HttpInventoryRepository } from './http-inventory.repository';
import { HttpOrdersRepository } from './http-orders.repository';

/** Events, venues, seats, orders and tickets, all from the backend. */
export function provideCatalog(): Provider[] {
  return [
    { provide: EVENTS_REPOSITORY, useClass: CatalogEventsRepository },
    { provide: VENUES_REPOSITORY, useClass: CatalogVenuesRepository },
    { provide: INVENTORY_REPOSITORY, useClass: HttpInventoryRepository },
    { provide: ORDERS_REPOSITORY, useClass: HttpOrdersRepository },
  ];
}
