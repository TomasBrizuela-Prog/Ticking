import { Provider } from '@angular/core';
import { MockQueueRepository } from '../queue/mock-queue.repository';
import { QUEUE_REPOSITORY } from '../queue/queue.repository';
import { ADMIN_USERS_REPOSITORY, HttpAdminUsersRepository } from './admin-users.repository';
import { ADMIN_REPOSITORY, DOOR_REPOSITORY, PRODUCER_REPOSITORY } from './backoffice.repositories';
import { HttpAdminRepository } from './http-admin.repository';
import { HttpDoorRepository } from './http-door.repository';
import { HttpProducerRepository } from './http-producer.repository';
import { MockAdminRepository } from './mock-admin.repository';
import { MockProducerRepository } from './mock-producer.repository';
import { HttpOrganizationsRepository, ORGANIZATIONS_REPOSITORY } from './organizations.repository';

/**
 * Users, organizations, venues, events, staff and the door talk to the backend. Sales figures,
 * back-office orders and the queue use sample data until their endpoints exist; the HTTP
 * repositories delegate those calls to the mocks.
 */
export function provideBackoffice(): Provider[] {
  return [
    MockProducerRepository,
    MockAdminRepository,
    { provide: ADMIN_USERS_REPOSITORY, useClass: HttpAdminUsersRepository },
    { provide: ORGANIZATIONS_REPOSITORY, useClass: HttpOrganizationsRepository },
    { provide: PRODUCER_REPOSITORY, useClass: HttpProducerRepository },
    { provide: ADMIN_REPOSITORY, useClass: HttpAdminRepository },
    { provide: DOOR_REPOSITORY, useClass: HttpDoorRepository },
    { provide: QUEUE_REPOSITORY, useClass: MockQueueRepository },
  ];
}
