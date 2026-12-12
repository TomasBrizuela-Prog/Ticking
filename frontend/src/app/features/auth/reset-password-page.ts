import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthError } from '../../core/auth/auth.repository';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/button/button';
import { PasswordToggle } from '../../shared/password-toggle/password-toggle';
import { linkToken } from './link-token';

const INVALID_LINK = 'Este link no es válido o ya venció. Pedí uno nuevo.';

@Component({
  selector: 'app-reset-password-page',
  imports: [Button, PasswordToggle, ReactiveFormsModule, RouterLink],
  template: `
    <section class="panel" aria-labelledby="reset-title">
      <h1 id="reset-title" class="page-title">Elegí una contraseña nueva</h1>
      @if (done()) {
        <p class="notice" role="status">
          Cambiamos tu contraseña y cerramos las sesiones abiertas. Ya podés ingresar.
        </p>
        <a appButton routerLink="/login">Ingresar</a>
      } @else {
        @if (message()) {
          <p class="form-error" role="alert">{{ message() }}</p>
        }
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="field">
            <label for="new-password">Contraseña nueva</label>
            <span class="password-box">
              <input
                id="new-password"
                [type]="showPassword() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="new-password"
                [attr.aria-invalid]="invalid()"
              />
              <app-password-toggle [(visible)]="showPassword" />
            </span>
            @if (invalid()) {
              <span class="field-error">Usá entre 8 y 72 caracteres.</span>
            }
          </div>
          <button appButton [large]="true" type="submit" [disabled]="pending()">
            {{ pending() ? 'Guardando…' : 'Cambiar contraseña' }}
          </button>
        </form>
        <p class="alt"><a routerLink="/forgot-password">Pedir otro link</a></p>
      }
    </section>
  `,
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPasswordPage {
  private readonly auth = inject(AuthService);
  private readonly token = linkToken(inject(ActivatedRoute).snapshot.fragment);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
  });
  protected readonly pending = signal(false);
  protected readonly done = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly message = signal(this.token ? '' : INVALID_LINK);
  private readonly submitted = signal(false);

  protected invalid(): boolean {
    return this.submitted() && this.form.invalid;
  }

  submit(): void {
    this.submitted.set(true);
    this.message.set('');
    if (this.form.invalid || this.pending()) {
      return;
    }
    this.pending.set(true);
    this.auth.resetPassword(this.token, this.form.getRawValue().password).subscribe({
      next: () => this.done.set(true),
      error: (error: unknown) => {
        this.pending.set(false);
        this.message.set(
          error instanceof AuthError && error.code === 'invalidLink'
            ? INVALID_LINK
            : 'No pudimos cambiarla. Probá de nuevo en unos minutos.',
        );
      },
    });
  }
}
