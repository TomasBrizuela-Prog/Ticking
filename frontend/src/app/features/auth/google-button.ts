import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { AUTH_REPOSITORY } from '../../core/auth/auth.repository';
import { Button } from '../../shared/button/button';

/** "Continuar con Google". Renders nothing when the backend has no Google client configured. */
@Component({
  selector: 'app-google-button',
  imports: [Button],
  template: `
    @if (providers().google) {
      <p class="divider">o</p>
      <!-- A full page navigation: the backend redirects to Google. -->
      <a appButton variant="quiet" [large]="true" href="/oauth2/authorization/google">
        Continuar con Google
      </a>
    }
  `,
  styleUrl: './auth-page.scss',
  styles: `
    :host {
      flex-direction: column;
      gap: var(--space-2);
      padding: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoogleButton {
  protected readonly providers = toSignal(
    inject(AUTH_REPOSITORY)
      .providers()
      .pipe(catchError(() => of({ google: false }))),
    { initialValue: { google: false } },
  );
}
