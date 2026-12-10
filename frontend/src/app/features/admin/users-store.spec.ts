import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ADMIN_USERS_REPOSITORY, ManagedUser } from '../../core/backoffice/admin-users.repository';
import { UsersStore } from './users-store';

const USER: ManagedUser = {
  id: '1',
  email: 'ana@ticking.local',
  displayName: 'Ana',
  roles: ['CUSTOMER'],
  createdAt: '2026-12-01T00:00:00Z',
};

describe('UsersStore', () => {
  const repository = {
    list: vi.fn(),
    assignRoles: vi.fn(),
  };
  let store: UsersStore;

  beforeEach(() => {
    vi.resetAllMocks();
    repository.list.mockReturnValue(of({ items: [USER], page: 0, size: 20, total: 1 }));
    TestBed.configureTestingModule({
      providers: [UsersStore, { provide: ADMIN_USERS_REPOSITORY, useValue: repository }],
    });
    store = TestBed.inject(UsersStore);
    store.load(0);
  });

  it('saves the whole set of roles', () => {
    repository.assignRoles.mockReturnValue(of({ ...USER, roles: ['CUSTOMER', 'STAFF'] }));

    store.toggleRole(USER, 'STAFF');

    expect(repository.assignRoles).toHaveBeenCalledWith('1', ['CUSTOMER', 'STAFF']);
    expect(store.users()[0].roles).toEqual(['CUSTOMER', 'STAFF']);
  });

  it('never leaves a user without roles', () => {
    store.toggleRole(USER, 'CUSTOMER');

    expect(repository.assignRoles).not.toHaveBeenCalled();
    expect(store.message()).toBeTruthy();
  });

  it('explains why an administrator cannot demote themselves', () => {
    repository.assignRoles.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409 })),
    );

    store.toggleRole(USER, 'STAFF');

    expect(store.message()).toContain('tu propio rol');
    expect(store.users()[0].roles).toEqual(['CUSTOMER']);
  });

  it('reports when the list cannot be loaded', () => {
    repository.list.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    store.search('ana');

    expect(store.status()).toBe('failed');
  });
});
