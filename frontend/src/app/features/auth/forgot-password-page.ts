import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/button/button';

/** Placeholder screen: password recovery needs the email service, which does not exist yet. */
@Component({
  selector: 'app-forgot-password-page',
  imports: [Button, RouterLink],
  template: `
    <section class="panel" aria-labelledby="forgot-title">
      <h1 id="forgot-title" class="page-title">Recuperá tu contraseña</h1>
      @if (sent()) {
        <p class="notice" role="status">
          Todavía no enviamos correos de recuperación. Estamos terminando esta función.
        </p>
      } @else {
        <p class="muted-text">Escribí el email de tu cuenta.</p>
        <form (submit)="submit($event)">
          <label class="field">
            Email
            <input type="email" name="email" autocomplete="email" required />
          </label>
          <button appButton [large]="true" type="submit">Enviar instrucciones</button>
        </form>
      }
      <p class="alt"><a routerLink="/login">Volver a ingresar</a></p>
    </section>
  `,
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage {
  protected readonly sent = signal(false);

  protected submit(event: Event): void {
    event.preventDefault();
    this.sent.set(true);
  }
}
