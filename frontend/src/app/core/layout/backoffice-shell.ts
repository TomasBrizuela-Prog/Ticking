import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  ActivatedRoute,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { Permission } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { HasPermission } from '../auth/has-permission.directive';

export interface RailItem {
  label: string;
  path: string;
  permission: Permission;
  /** Only the exact path counts as active (the section's dashboard). */
  exact?: boolean;
}

/** Frame of the producer and admin areas: a tinta navigation rail next to the content. */
@Component({
  selector: 'app-backoffice-shell',
  imports: [HasPermission, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <aside class="on-dark">
      <a class="wordmark senal" routerLink="/">Ticking</a>
      <p class="area">{{ title }}</p>
      <nav [attr.aria-label]="title">
        @for (item of items; track item.path) {
          <a
            *hasPermission="item.permission"
            [routerLink]="item.path"
            routerLinkActive="is-active"
            ariaCurrentWhenActive="page"
            [routerLinkActiveOptions]="{ exact: !!item.exact }"
          >
            {{ item.label }}
          </a>
        }
      </nav>
      <p class="who">{{ auth.user()?.displayName }}</p>
      @if (!auth.has('report:read:all')) {
        <a class="back" routerLink="/">Volver al sitio</a>
      } @else if (title !== 'Administración') {
        <a class="back" routerLink="/admin">Ir a administración</a>
      }
      <button type="button" class="back" (click)="logout()">Salir</button>
    </aside>
    <main><router-outlet /></main>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr);
      min-height: 100vh;
    }

    aside {
      position: sticky;
      top: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      height: 100vh;
      padding: var(--space-3) var(--space-2);
      background: var(--color-tinta);
    }

    a {
      text-decoration: none;
    }

    .wordmark {
      font-size: 28px;
      font-weight: 900;
    }

    .area,
    .who {
      font-size: var(--size-small);
      color: var(--color-on-dark-faint);
    }

    nav {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-top: var(--space-2);

      a {
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        font-size: var(--size-ui);
        font-weight: 600;
      }

      .is-active {
        background: var(--color-tinta-raised);
      }
    }

    .who {
      margin-top: auto;
    }

    .back {
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      font-size: var(--size-ui);
      text-align: left;
      text-decoration: underline;
      cursor: pointer;
    }

    @media (max-width: 860px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto 1fr;
      }

      aside {
        position: static;
        flex-flow: row wrap;
        align-items: center;
        height: auto;
        padding: var(--space-2);
      }

      nav {
        order: 1;
        flex-direction: row;
        width: 100%;
        margin-top: 0;
        overflow-x: auto;
        white-space: nowrap;
      }

      .area {
        margin-right: auto;
      }

      .who {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackofficeShell {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly data = inject(ActivatedRoute).snapshot.data;
  protected readonly title = this.data['areaTitle'] as string;
  protected readonly items = this.data['rail'] as RailItem[];

  protected logout(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/'));
  }
}
