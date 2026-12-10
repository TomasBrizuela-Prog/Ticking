import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthService } from './auth.service';
import { HttpAuthRepository } from './http-auth.repository';

/** Real authentication against the backend, restoring the session before the app starts. */
export function provideAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: AUTH_REPOSITORY, useClass: HttpAuthRepository },
    provideAppInitializer(() => inject(AuthService).restore()),
  ]);
}
