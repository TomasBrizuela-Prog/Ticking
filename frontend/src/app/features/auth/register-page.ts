import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthError } from '../../core/auth/auth.repository';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/button/button';
import { PasswordToggle } from '../../shared/password-toggle/password-toggle';
import { GoogleButton } from './google-button';
import { safeReturnUrl } from './return-url';

type Field = 'displayName' | 'email' | 'password';

@Component({
  selector: 'app-register-page',
  imports: [Button, GoogleButton, PasswordToggle, ReactiveFormsModule, RouterLink],
  template: `
    <section class="panel" aria-labelledby="register-title">
      <h1 id="register-title" class="page-title">Creá tu cuenta</h1>
      @if (message()) {
        <p class="form-error" role="alert">{{ message() }}</p>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label class="field">
          Nombre y apellido
          <input
            formControlName="displayName"
            autocomplete="name"
            [attr.aria-invalid]="invalid('displayName')"
          />
          @if (invalid('displayName')) {
            <span class="field-error">Escribí tu nombre.</span>
          }
        </label>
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
          <label for="register-password">Contraseña</label>
          <span class="password-box">
            <input
              id="register-password"
              [type]="showPassword() ? 'text' : 'password'"
              formControlName="password"
              autocomplete="new-password"
              [attr.aria-invalid]="invalid('password')"
            />
            <app-password-toggle [(visible)]="showPassword" />
          </span>
          @if (invalid('password')) {
            <span class="field-error">Usá entre 8 y 72 caracteres.</span>
          }
        </div>
        <button appButton [large]="true" type="submit" [disabled]="pending()">
          {{ pending() ? 'Creando…' : 'Crear cuenta' }}
        </button>
      </form>
      <app-google-button />
      <p class="alt">
        <a routerLink="/login" [queryParams]="{ returnUrl: returnUrl() }">Ya tengo cuenta</a>
      </p>
    </section>
  `,
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage {
  readonly returnUrl = input<string>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
  });
  protected readonly pending = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly message = signal('');
  private readonly submitted = signal(false);

  protected invalid(name: Field): boolean {
    return this.submitted() && this.form.controls[name].invalid;
  }

  submit(): void {
    this.submitted.set(true);
    this.message.set('');
    if (this.form.invalid || this.pending()) {
      return;
    }
    this.pending.set(true);
    this.auth.register(this.form.getRawValue()).subscribe({
      next: () => void this.router.navigateByUrl(safeReturnUrl(this.returnUrl())),
      error: (error: unknown) => {
        this.pending.set(false);
        this.message.set(
          error instanceof AuthError && error.code === 'emailTaken'
            ? 'Ya hay una cuenta con ese email. Ingresá o usá otro.'
            : 'No pudimos crear la cuenta. Probá de nuevo en unos minutos.',
        );
      },
    });
  }
}
