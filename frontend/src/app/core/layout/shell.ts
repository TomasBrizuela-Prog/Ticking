import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppFooter } from './app-footer';
import { AppHeader } from './app-header';
import { VerifyEmailNotice } from '../auth/verify-email-notice';

/** Page frame with the site header and footer. Purchase screens use their own frame. */
@Component({
  selector: 'app-shell',
  imports: [AppFooter, AppHeader, RouterOutlet, VerifyEmailNotice],
  template: `
    <app-header />
    <app-verify-email-notice />
    <main><router-outlet /></main>
    <app-footer />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }

    main {
      flex: 1;
    }

    app-verify-email-notice {
      display: block;
      padding: 0 var(--page-gutter);

      &:not(:empty) {
        padding-top: var(--space-2);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {}
