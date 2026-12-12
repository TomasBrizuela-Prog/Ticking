import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthError } from '../../core/auth/auth.repository';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/button/button';
import { PasswordToggle } from '../../shared/password-toggle/password-toggle';
import { GoogleButton } from './google-button';
import { safeReturnUrl } from './return-url';

const EXTERNAL_ERRORS: Record<string, string> = {
  google: 'No pudimos entrar con Google. Probá de nuevo o usá tu email.',
  google_account_exists:
    'Ya hay una cuenta con ese email sin verificar. Ingresá con tu contraseña y verificá el email para poder usar Google.',
};

@Component({
  selector: 'app-login-page',
  imports: [Button, GoogleButton, PasswordToggle, ReactiveFormsModule, RouterLink],
  template: `
    <section class="panel" aria-labelledby="login-title">
      <h1 id="login-title" class="page-title">Ingresá a tu cuenta</h1>
      @if (message() || externalError(); as text) {
        <p class="form-error" role="alert">{{ text }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label class="field">
          Email
          <input
            type="email"
            formControlName="email"
            autocomplete="email"
            [attr.aria-invalid]="invalid('email')"
          />
          @if (invalid('email')) {
            <span class="field-error">Escribí un email válido.</span>
          }
        </label>
        <div class="field">
          <label for="login-password">Contraseña</label>
          <span class="password-box">
            <input
              id="login-password"
              [type]="showPassword() ? 'text' : 'password'"
              formControlName="password"
              autocomplete="current-password"
              [attr.aria-invalid]="invalid('password')"
            />
            <app-password-toggle [(visible)]="showPassword" />
          </span>
          @if (invalid('password')) {
            <span class="field-error">Escribí tu contraseña.</span>
          }
        </div>
        <button appButton [large]="true" type="submit" [disabled]="pending()">
          {{ pending() ? 'Ingresando…' : 'Ingresar' }}
        </button>
      </form>
      <app-google-button />
      <p class="alt">
        <a routerLink="/forgot-password">Olvidé mi contraseña</a>
        <a routerLink="/register" [queryParams]="{ returnUrl: returnUrl() }">Crear cuenta</a>
      </p>
    </section>
  `,
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  /** Query parameters, bound by the router. */
  readonly returnUrl = input<string>();
  readonly error = input<string>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly pending = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly message = signal('');
  private readonly submitted = signal(false);

  protected externalError(): string {
    return EXTERNAL_ERRORS[this.error() ?? ''] ?? '';
  }

  protected invalid(name: 'email' | 'password'): boolean {
    return this.submitted() && this.form.controls[name].invalid;
  }

  submit(): void {
    this.submitted.set(true);
    this.message.set('');
    if (this.form.invalid || this.pending()) {
      return;
    }
    this.pending.set(true);
    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => void this.router.navigateByUrl(safeReturnUrl(this.returnUrl())),
      error: (error: unknown) => {
        this.pending.set(false);
        this.message.set(
          error instanceof AuthError && error.code === 'invalidCredentials'
            ? 'El email o la contraseña no son correctos.'
            : 'No pudimos conectarnos. Probá de nuevo en unos minutos.',
        );
      },
    });
  }
}
