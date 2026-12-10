import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Role } from '../../core/auth/auth.models';
import { ADMIN_USERS_REPOSITORY, ManagedUser } from '../../core/backoffice/admin-users.repository';

/** State of the users and roles screen. */
@Injectable()
export class UsersStore {
  private readonly repository = inject(ADMIN_USERS_REPOSITORY);

  private readonly items = signal<ManagedUser[]>([]);
  private readonly total = signal(0);
  private readonly pageIndex = signal(0);
  private term = '';

  readonly users = this.items.asReadonly();
  readonly page = this.pageIndex.asReadonly();
  readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly message = signal('');
  readonly hasNext = computed(() => (this.pageIndex() + 1) * 20 < this.total());

  search(term: string): void {
    this.term = term.trim();
    this.load(0);
  }

  load(page: number): void {
    this.status.set('loading');
    this.repository.list(this.term, page).subscribe({
      next: (result) => {
        this.items.set(result.items);
        this.total.set(result.total);
        this.pageIndex.set(result.page);
        this.status.set('ready');
      },
      error: () => this.status.set('failed'),
    });
  }

  /** Adds or removes one role and saves the resulting set. */
  toggleRole(user: ManagedUser, role: Role): void {
    const roles = user.roles.includes(role)
      ? user.roles.filter((candidate) => candidate !== role)
      : [...user.roles, role];
    if (roles.length === 0) {
      this.message.set('Cada usuario necesita al menos un rol.');
      this.refresh(user);
      return;
    }
    this.repository.assignRoles(user.id, roles).subscribe({
      next: (updated) => {
        this.refresh(updated);
        this.message.set(`Guardamos los roles de ${updated.email}.`);
      },
      error: (error: unknown) => {
        // The server is the one that decides; show what it kept.
        this.refresh(user);
        const ownRole = error instanceof HttpErrorResponse && error.status === 409;
        this.message.set(
          ownRole
            ? 'No podés quitarte tu propio rol de administrador.'
            : 'No pudimos guardar los roles. Probá de nuevo.',
        );
      },
    });
  }

  /** Replaces one row with a new object, so its checkboxes show the stored state again. */
  private refresh(user: ManagedUser): void {
    this.items.update((list) =>
      list.map((candidate) =>
        candidate.id === user.id ? { ...user, roles: [...user.roles] } : candidate,
      ),
    );
  }
}
