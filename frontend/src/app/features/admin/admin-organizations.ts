import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ManagedOrganization,
  ORGANIZATIONS_REPOSITORY,
  Person,
} from '../../core/backoffice/organizations.repository';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

/** Producer organizations and who belongs to each one. */
@Component({
  selector: 'app-admin-organizations',
  imports: [Button, EmptyState],
  template: `
    <div class="page">
      <h1 class="page-title">Productoras</h1>
      <form class="panel add" (submit)="$event.preventDefault(); create(name)">
        <label class="field">
          Nombre de la nueva productora
          <input #name maxlength="120" />
        </label>
        <button appButton type="submit">Crear productora</button>
      </form>
      <p class="muted-text" role="status">{{ message() }}</p>
      @if (organizations(); as list) {
        @for (organization of list; track organization.id) {
          <section class="panel">
            <h2 class="panel-title">{{ organization.name }}</h2>
            @if (organization.members.length === 0) {
              <p class="muted-text">Todavía no tiene miembros.</p>
            } @else {
              <ul class="members">
                @for (member of organization.members; track member.id) {
                  <li>
                    <span>{{ member.displayName }} · {{ member.email }}</span>
                    <button
                      type="button"
                      class="link-button"
                      (click)="remove(organization, member)"
                    >
                      Quitar
                    </button>
                  </li>
                }
              </ul>
            }
            <form class="add" (submit)="$event.preventDefault(); add(organization, email)">
              <label class="field">
                Email del nuevo productor
                <input #email type="email" autocomplete="off" />
              </label>
              <button appButton variant="quiet" type="submit">Agregar</button>
            </form>
          </section>
        } @empty {
          <app-empty-state heading="No hay productoras" text="Creá la primera." />
        }
      }
    </div>
  `,
  styles: `
    .add {
      display: flex;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: end;
      gap: var(--space-2);

      .field {
        flex: 1 1 240px;
      }
    }

    .members {
      display: grid;
      gap: var(--space-1);
      margin: 0 0 var(--space-2);
      padding: 0;
      list-style: none;

      li {
        display: flex;
        justify-content: space-between;
        gap: var(--space-2);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminOrganizations {
  private readonly repository = inject(ORGANIZATIONS_REPOSITORY);

  protected readonly organizations = signal<ManagedOrganization[] | null>(null);
  protected readonly message = signal('');

  constructor() {
    this.load();
  }

  protected create(input: HTMLInputElement): void {
    const name = input.value.trim();
    if (name) {
      this.apply(this.repository.save(crypto.randomUUID(), name), `Creamos ${name}.`, input);
    }
  }

  protected add(organization: ManagedOrganization, input: HTMLInputElement): void {
    const email = input.value.trim();
    if (email) {
      this.apply(
        this.repository.addMember(organization.id, email),
        `Sumamos a ${email} a ${organization.name}.`,
        input,
      );
    }
  }

  protected remove(organization: ManagedOrganization, member: Person): void {
    this.apply(
      this.repository.removeMember(organization.id, member.id),
      `Quitamos a ${member.email} de ${organization.name}.`,
    );
  }

  private apply(change: Observable<void>, done: string, input?: HTMLInputElement): void {
    change.subscribe({
      next: () => {
        this.message.set(done);
        if (input) {
          input.value = '';
        }
        this.load();
      },
      error: (error: unknown) => this.message.set(describe(error)),
    });
  }

  private load(): void {
    this.repository.list().subscribe({
      next: (list) => this.organizations.set(list),
      error: () => this.message.set('No pudimos cargar las productoras.'),
    });
  }
}

function describe(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 409) {
    return 'Ya hay una productora con ese nombre.';
  }
  return status === 422 ? 'No hay una cuenta con ese email.' : 'No pudimos guardar el cambio.';
}
