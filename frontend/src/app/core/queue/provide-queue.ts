import { Provider } from '@angular/core';
import { HttpQueueRepository } from './http-queue.repository';
import { QUEUE_REPOSITORY } from './queue.repository';

export function provideQueue(): Provider[] {
  return [{ provide: QUEUE_REPOSITORY, useClass: HttpQueueRepository }];
}
