import { inject, Injectable } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { EVENTS_REPOSITORY } from '../data/repositories';

const STORAGE_KEY = 'ticking.queue.admitted';

/** Which high-demand events the user already got through the queue for, in this tab. */
@Injectable({ providedIn: 'root' })
export class QueueAccess {
  private readonly admitted = new Set<string>(readAdmitted());

  admit(eventId: string): void {
    this.admitted.add(eventId);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...this.admitted]));
    } catch {
      // Without storage the admission lasts until the page is reloaded.
    }
  }

  isAdmitted(eventId: string): boolean {
    return this.admitted.has(eventId);
  }
}

function readAdmitted(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/** Sends buyers of high-demand events to the waiting room before the seat map. */
export const queueGuard: CanActivateFn = (route) => {
  const eventId = route.paramMap.get('id') ?? '';
  const router = inject(Router);
  if (inject(QueueAccess).isAdmitted(eventId)) {
    return true;
  }
  return inject(EVENTS_REPOSITORY)
    .getById(eventId)
    .pipe(
      map((event) =>
        event.highDemand
          ? router.createUrlTree(['/queue', eventId], { queryParams: route.queryParams })
          : true,
      ),
      // An unknown event is handled by the page itself.
      catchError(() => of(true)),
    );
};
