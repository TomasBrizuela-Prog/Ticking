import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthError } from '../../core/auth/auth.repository';
import { AuthService } from '../../core/auth/auth.service';
import { Button } from '../../shared/button/button';
import { linkToken } from './link-token';

type State = 'checking' | 'done' | 'invalid' | 'unavailable';

@Component({
  selector: 'app-verify-email-page',
  imports: [Button, RouterLink],
  template: `
    <section class="panel" aria-labelledby="verify-title">
      <h1 id="verify-title" class="page-title">Verificación de email</h1>
      @switch (state()) {
        @case ('checking') {
          <p role="status">Verificando…</p>
        }
        @case ('done') {
          <p class="notice" role="status">Tu email quedó verificado. Ya podés comprar.</p>
          <a appButton routerLink="/">Ver shows</a>
        }
        @case ('invalid') {
          <p class="form-error" role="alert">
            Este link no es válido o ya venció. Ingresá a tu cuenta y pedí uno nuevo.
          </p>
          <a appButton routerLink="/login">Ingresar</a>
        }
        @case ('unavailable') {
          <p class="form-error" role="alert">
            No pudimos verificarlo ahora. Probá abrir el link de nuevo en unos minutos.
          </p>
        }
      }
    </section>
  `,
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly token = linkToken(inject(ActivatedRoute).snapshot.fragment);

  protected readonly state = signal<State>('checking');

  ngOnInit(): void {
    this.auth.confirmEmail(this.token).subscribe({
      next: () => this.state.set('done'),
      error: (error: unknown) =>
        this.state.set(
          error instanceof AuthError && error.code === 'invalidLink' ? 'invalid' : 'unavailable',
        ),
    });
  }
}
