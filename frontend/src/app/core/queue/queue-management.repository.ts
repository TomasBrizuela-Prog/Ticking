import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface QueueSettings {
  performanceId: string;
  eventId: string;
  enabled: boolean;
  /** Null sells from the start, without a waiting room. */
  opensAt: string | null;
  admissionBatch: number;
  admissionIntervalSeconds: number;
  maxActive: number;
  admissionTtlSeconds: number;
}

export interface QueueFigures {
  waiting: number;
  admittedPerMinute: number;
  activeBuyers: number;
  abandoned: number;
}

export interface QueueRow {
  eventName: string;
  startsAt: string;
  settings: QueueSettings;
  /** Null while the queue is off or cannot be read. */
  figures: QueueFigures | null;
}

/** The queues the user manages: every one for an admin, their own shows' for a producer. */
@Injectable({ providedIn: 'root' })
export class QueueManagementRepository {
  private readonly http = inject(HttpClient);

  list(): Observable<QueueRow[]> {
    return this.http.get<QueueRow[]>('/api/queue-settings');
  }

  save(settings: QueueSettings): Observable<QueueRow> {
    const { eventId, performanceId, ...changes } = settings;
    return this.http.put<QueueRow>(`/api/queue-settings/${eventId}/${performanceId}`, changes);
  }
}
