import { Provider } from '@angular/core';
import {
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  ORDERS_REPOSITORY,
} from '../../app/core/data/repositories';
import { MockDatabase } from './mock-database';
import { MockEventsRepository } from './mock-events.repository';
import { MockInventoryRepository } from './mock-inventory.repository';
import { MockOrdersRepository } from './mock-orders.repository';
import { MockQueueRepository } from './mock-queue.repository';
import { QUEUE_REPOSITORY } from '../../app/core/queue/queue.repository';

/** In-memory fakes of the buying flow, for unit tests. The application uses the backend. */
export function provideMockData(): Provider[] {
  return [
    MockDatabase,
    MockQueueRepository,
    { provide: QUEUE_REPOSITORY, useExisting: MockQueueRepository },
    { provide: EVENTS_REPOSITORY, useClass: MockEventsRepository },
    { provide: INVENTORY_REPOSITORY, useClass: MockInventoryRepository },
    { provide: ORDERS_REPOSITORY, useClass: MockOrdersRepository },
  ];
}
