import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { Role } from '../auth/auth.models';

export interface ManagedUser {
  id: string;
  email: string;
  displayName: string;
  roles: Role[];
  createdAt: string;
}

export interface UserPage {
  items: ManagedUser[];
  page: number;
  size: number;
  total: number;
}

export interface AdminUsersRepository {
  list(search: string, page: number): Observable<UserPage>;
  /** Replaces the user's roles. */
  assignRoles(userId: string, roles: Role[]): Observable<ManagedUser>;
}

export const ADMIN_USERS_REPOSITORY = new InjectionToken<AdminUsersRepository>(
  'AdminUsersRepository',
);

@Injectable()
export class HttpAdminUsersRepository implements AdminUsersRepository {
  private readonly http = inject(HttpClient);

  list(search: string, page: number): Observable<UserPage> {
    return this.http.get<UserPage>('/api/admin/users', { params: { search, page, size: 20 } });
  }

  assignRoles(userId: string, roles: Role[]): Observable<ManagedUser> {
    return this.http.patch<ManagedUser>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      roles,
    });
  }
}
