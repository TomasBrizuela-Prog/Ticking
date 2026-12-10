import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppFooter } from './app-footer';
import { AppHeader } from './app-header';

/** Page frame with the site header and footer. Purchase screens use their own frame. */
@Component({
  selector: 'app-shell',
  imports: [AppFooter, AppHeader, RouterOutlet],
  template: `
    <app-header />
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {}
