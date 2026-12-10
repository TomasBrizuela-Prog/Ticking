import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

export interface Person {
  id: string;
  email: string;
  displayName: string;
}

export interface ManagedOrganization {
  id: string;
  name: string;
  members: Person[];
}

/** Organizations and their producers (admin), and the door staff of each event. */
export interface OrganizationsRepository {
  list(): Observable<ManagedOrganization[]>;
  /** Idempotent: creates the organization or renames it. */
  save(id: string, name: string): Observable<void>;
  addMember(organizationId: string, email: string): Observable<void>;
  removeMember(organizationId: string, userId: string): Observable<void>;
  getEventStaff(eventId: string): Observable<Person[]>;
  assignStaff(eventId: string, email: string): Observable<Person[]>;
  removeStaff(eventId: string, userId: string): Observable<void>;
}

export const ORGANIZATIONS_REPOSITORY = new InjectionToken<OrganizationsRepository>(
  'OrganizationsRepository',
);

@Injectable()
export class HttpOrganizationsRepository implements OrganizationsRepository {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/admin/organizations';

  list(): Observable<ManagedOrganization[]> {
    return this.http.get<ManagedOrganization[]>(this.base);
  }

  save(id: string, name: string): Observable<void> {
    return this.http.put<void>(`${this.base}/${id}`, { name });
  }

  addMember(organizationId: string, email: string): Observable<void> {
    return this.http.put<void>(`${this.base}/${organizationId}/members`, { email });
  }

  removeMember(organizationId: string, userId: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${organizationId}/members/${userId}`);
  }

  getEventStaff(eventId: string): Observable<Person[]> {
    return this.http.get<Person[]>(this.staffUrl(eventId));
  }

  assignStaff(eventId: string, email: string): Observable<Person[]> {
    return this.http.put<Person[]>(this.staffUrl(eventId), { email });
  }

  removeStaff(eventId: string, userId: string): Observable<void> {
    return this.http.delete<void>(`${this.staffUrl(eventId)}/${userId}`);
  }

  private staffUrl(eventId: string): string {
    return `/api/producer/events/${encodeURIComponent(eventId)}/staff`;
  }
}
