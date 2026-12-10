import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ORGANIZATIONS_REPOSITORY, Person } from '../../core/backoffice/organizations.repository';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

/** Who can validate tickets at the door of one event. */
@Component({
  selector: 'app-event-staff-page',
  imports: [Button, EmptyState, RouterLink],
  template: `
    <div class="page">
      <div class="page-head">
        <h1 class="page-title">Personal de puerta</h1>
        <a routerLink="/producer/events">Volver a mis shows</a>
      </div>
      <form class="panel add" (submit)="$event.preventDefault(); assign(email)">
        <label class="field">
          Email de la cuenta de staff
          <input #email type="email" autocomplete="off" />
        </label>
        <button appButton type="submit">Asignar</button>
      </form>
      <p class="muted-text" role="status">{{ message() }}</p>
      @if (staff(); as list) {
        @if (list.length === 0) {
          <app-empty-state
            heading="Nadie asignado todavía"
            text="Sumá a las personas que van a escanear entradas en este show."
          />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Email</th>
                  <th scope="col"><span class="visually-hidden">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                @for (person of list; track person.id) {
                  <tr>
                    <td>{{ person.displayName }}</td>
                    <td>{{ person.email }}</td>
                    <td>
                      <button type="button" class="link-button" (click)="remove(person)">
                        Quitar
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventStaffPage {
  /** Route parameter: the event. */
  readonly id = input.required<string>();

  private readonly repository = inject(ORGANIZATIONS_REPOSITORY);

  protected readonly staff = signal<Person[] | null>(null);
  protected readonly message = signal('');

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() =>
        this.repository.getEventStaff(id).subscribe({
          next: (list) => this.staff.set(list),
          error: () => this.message.set('No pudimos cargar el personal de este show.'),
        }),
      );
    });
  }

  protected assign(input: HTMLInputElement): void {
    const email = input.value.trim();
    if (!email) {
      return;
    }
    this.repository.assignStaff(this.id(), email).subscribe({
      next: (list) => {
        this.staff.set(list);
        this.message.set(`Asignamos a ${email}.`);
        input.value = '';
      },
      error: (error: unknown) =>
        this.message.set(
          error instanceof HttpErrorResponse && error.status === 422
            ? 'No hay una cuenta de staff con ese email. Pedile al administrador que le dé el rol.'
            : 'No pudimos asignar a esa persona. Probá de nuevo.',
        ),
    });
  }

  protected remove(person: Person): void {
    this.repository.removeStaff(this.id(), person.id).subscribe({
      next: () => {
        this.staff.update((list) => list?.filter((item) => item.id !== person.id) ?? null);
        this.message.set(`Quitamos a ${person.email}.`);
      },
      error: () => this.message.set('No pudimos quitar a esa persona. Probá de nuevo.'),
    });
  }
}
