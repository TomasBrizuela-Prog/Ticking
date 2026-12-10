import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withRouterConfig,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { provideAuth } from './core/auth/provide-auth';
import { provideBackoffice } from './core/backoffice/provide-backoffice';
import { provideCatalog } from './core/data/http/provide-catalog';
import { provideMockData } from './core/data/mock/provide-mock-data';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAuth(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Cross-fades between pages.
      withViewTransitions({ skipInitialTransition: true }),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
      // Lets a link to the current section scroll to it again.
      withRouterConfig({ onSameUrlNavigation: 'reload' }),
    ),
    ...provideMockData(),
    ...provideCatalog(),
    ...provideBackoffice(),
  ],
};
