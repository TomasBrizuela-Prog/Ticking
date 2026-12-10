import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Role, ROLE_LABELS, ROLES } from '../../core/auth/auth.models';
import { ManagedUser } from '../../core/backoffice/admin-users.repository';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { UsersStore } from './users-store';

@Component({
  selector: 'app-admin-users',
  imports: [Button, EmptyState],
  providers: [UsersStore],
  template: `
    <div class="page">
      <h1 class="page-title">Usuarios y roles</h1>
      <form
        class="search"
        role="search"
        (submit)="$event.preventDefault(); store.search(term.value)"
      >
        <label class="field">
          Buscar por nombre o email
          <input #term type="search" />
        </label>
        <button appButton variant="quiet" type="submit">Buscar</button>
      </form>
      <p class="muted-text" role="status">{{ store.message() }}</p>

      @switch (store.status()) {
        @case ('loading') {
          <p class="muted-text">Cargando usuarios…</p>
        }
        @case ('failed') {
          <app-empty-state
            heading="No pudimos cargar los usuarios"
            text="Revisá que el servidor esté funcionando."
          >
            <button type="button" class="link-button" (click)="store.load(store.page())">
              Reintentar
            </button>
          </app-empty-state>
        }
        @default {
          @if (store.users().length === 0) {
            <app-empty-state
              heading="No hay usuarios que coincidan"
              text="Probá con otro nombre o email."
            />
          } @else {
            <section class="panel table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">Nombre</th>
                    <th scope="col">Email</th>
                    @for (role of roles; track role) {
                      <th scope="col">{{ labels[role] }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (user of store.users(); track user.id) {
                    <tr>
                      <td>{{ user.displayName }}</td>
                      <td>{{ user.email }}</td>
                      @for (role of roles; track role) {
                        <td>
                          <input
                            type="checkbox"
                            [checked]="has(user, role)"
                            [attr.aria-label]="labels[role] + ' para ' + user.email"
                            (change)="store.toggleRole(user, role)"
                          />
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </section>
            <div class="actions-row">
              <button
                type="button"
                class="link-button"
                [disabled]="store.page() === 0"
                (click)="store.load(store.page() - 1)"
              >
                Anteriores
              </button>
              <button
                type="button"
                class="link-button"
                [disabled]="!store.hasNext()"
                (click)="store.load(store.page() + 1)"
              >
                Siguientes
              </button>
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    .search {
      display: flex;
      align-items: end;
      gap: var(--space-1);

      .field {
        flex: 1;
        max-width: 360px;
      }
    }

    input[type='checkbox'] {
      width: 20px;
      height: 20px;
      accent-color: var(--color-tinta);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUsers {
  protected readonly store = inject(UsersStore);
  protected readonly roles = ROLES;
  protected readonly labels = ROLE_LABELS;

  constructor() {
    this.store.load(0);
  }

  protected has(user: ManagedUser, role: Role): boolean {
    return user.roles.includes(role);
  }
}
