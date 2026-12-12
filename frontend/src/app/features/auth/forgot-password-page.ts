import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/button/button';

@Component({
  selector: 'app-forgot-password-page',
  imports: [Button, ReactiveFormsModule, RouterLink],
  template: `
    <section class="panel" aria-labelledby="forgot-title">
      <h1 id="forgot-title" class="page-title">Recuperá tu contraseña</h1>
      @if (sent()) {
        <p class="notice" role="status">
          Si hay una cuenta con ese email, te mandamos un link para elegir una contraseña nueva.
          Dura 1 hora.
        </p>
      } @else {
        <p class="muted-text">Escribí el email de tu cuenta.</p>
        @if (failed()) {
          <p class="form-error" role="alert">No pudimos enviarlo. Probá de nuevo.</p>
        }
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <label class="field">
            Email
            <input
              type="email"
              formControlName="email"
              autocomplete="email"
              [attr.aria-invalid]="invalid()"
            />
            @if (invalid()) {
              <span class="field-error">Escribí un email válido.</span>
            }
          </label>
          <button appButton [large]="true" type="submit" [disabled]="pending()">
            {{ pending() ? 'Enviando…' : 'Enviar link' }}
          </button>
        </form>
      }
      <p class="alt"><a routerLink="/login">Volver a ingresar</a></p>
    </section>
  `,
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly pending = signal(false);
  protected readonly sent = signal(false);
  protected readonly failed = signal(false);
  private readonly submitted = signal(false);

  protected invalid(): boolean {
    return this.submitted() && this.form.invalid;
  }

  submit(): void {
    this.submitted.set(true);
    this.failed.set(false);
    if (this.form.invalid || this.pending()) {
      return;
    }
    this.pending.set(true);
    this.auth.requestPasswordReset(this.form.getRawValue().email).subscribe({
      next: () => this.sent.set(true),
      error: () => {
        this.pending.set(false);
        this.failed.set(true);
      },
    });
  }
}
