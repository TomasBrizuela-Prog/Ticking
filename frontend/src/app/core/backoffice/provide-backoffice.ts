import { Provider } from '@angular/core';
import { MockQueueRepository } from '../queue/mock-queue.repository';
import { QUEUE_REPOSITORY } from '../queue/queue.repository';
import { ADMIN_USERS_REPOSITORY, HttpAdminUsersRepository } from './admin-users.repository';
import { ADMIN_REPOSITORY, DOOR_REPOSITORY, PRODUCER_REPOSITORY } from './backoffice.repositories';
import { MockAdminRepository } from './mock-admin.repository';
import { MockDoorRepository } from './mock-door.repository';
import { MockProducerRepository } from './mock-producer.repository';

/**
 * User administration talks to the backend. The rest are mocks until their endpoints exist:
 * replace them here, one at a time.
 */
export function provideBackoffice(): Provider[] {
  return [
    { provide: ADMIN_USERS_REPOSITORY, useClass: HttpAdminUsersRepository },
    { provide: PRODUCER_REPOSITORY, useClass: MockProducerRepository },
    { provide: ADMIN_REPOSITORY, useClass: MockAdminRepository },
    { provide: DOOR_REPOSITORY, useClass: MockDoorRepository },
    { provide: QUEUE_REPOSITORY, useClass: MockQueueRepository },
  ];
}
