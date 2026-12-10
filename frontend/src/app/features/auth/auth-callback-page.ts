import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

/** Where the backend sends the browser after a successful Google sign-in. */
@Component({
  selector: 'app-auth-callback-page',
  template: '<p class="muted-text" role="status">Estamos ingresando…</p>',
  styleUrl: './auth-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthCallbackPage {
  constructor() {
    const router = inject(Router);
    inject(AuthService)
      .resume()
      .subscribe({
        next: () => void router.navigateByUrl('/', { replaceUrl: true }),
        error: () => void router.navigateByUrl('/login?error=google', { replaceUrl: true }),
      });
  }
}
