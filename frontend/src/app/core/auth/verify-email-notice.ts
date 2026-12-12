import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AuthError } from './auth.repository';
import { AuthService } from './auth.service';

/** Shown to whoever still has to prove the e-mail is theirs. Renders nothing otherwise. */
@Component({
  selector: 'app-verify-email-notice',
  template: `
    @if (auth.user(); as user) {
      @if (!user.emailVerified) {
        <section class="notice" aria-label="Verificación de email">
          <p>
            <strong>Verificá tu email para poder comprar.</strong>
            Te mandamos un link a {{ user.email }}.
          </p>
          <p class="actions">
            <button type="button" (click)="resend()">Reenviar link</button>
            <button type="button" (click)="check()">Ya lo verifiqué</button>
          </p>
          <p role="status">{{ message() }}</p>
        </section>
      }
    }
  `,
  styles: `
    .notice {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      padding: var(--space-2);
      border: 1px solid var(--color-niebla);
      border-radius: var(--radius-sm);
      background: var(--color-yeso);
      color: var(--color-tinta);
      font-size: var(--size-ui);
      line-height: var(--line-ui);
    }

    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    button {
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 600;
      text-decoration: underline;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailNotice {
  protected readonly auth = inject(AuthService);
  protected readonly message = signal('');

  protected resend(): void {
    this.message.set('');
    this.auth.resendVerification().subscribe({
      next: () => this.message.set('Listo, revisá tu correo.'),
      error: (error: unknown) =>
        this.message.set(
          error instanceof AuthError && error.code === 'tooSoon'
            ? 'Recién te mandamos uno. Esperá un minuto para pedir otro.'
            : 'No pudimos enviarlo. Probá de nuevo en unos minutos.',
        ),
    });
  }

  protected check(): void {
    this.message.set('');
    this.auth.reloadUser().subscribe({
      next: (user) => {
        if (!user.emailVerified) {
          this.message.set('Todavía no figura verificado. Abrí el link que te mandamos.');
        }
      },
      error: () => this.message.set('No pudimos comprobarlo. Probá de nuevo.'),
    });
  }
}
