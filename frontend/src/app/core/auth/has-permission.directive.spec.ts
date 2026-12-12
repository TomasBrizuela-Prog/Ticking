import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthService } from './auth.service';
import { HasPermission } from './has-permission.directive';
import { MOCK_PASSWORD, MockAuthRepository } from '../../../testing/mocks/mock-auth.repository';

@Component({
  imports: [HasPermission],
  template: `<a *hasPermission="'user:manage'">Usuarios</a>`,
})
class Host {}

describe('HasPermission', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: AUTH_REPOSITORY, useClass: MockAuthRepository }],
    });
  });

  it('follows the session: hidden, shown after signing in, hidden after leaving', async () => {
    const auth = TestBed.inject(AuthService);
    const fixture = TestBed.createComponent(Host);
    const text = async () => {
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).textContent?.trim();
    };

    expect(await text()).toBe('');

    await firstValueFrom(auth.login({ email: 'admin@ticking.local', password: MOCK_PASSWORD }));
    expect(await text()).toBe('Usuarios');

    await firstValueFrom(auth.logout());
    expect(await text()).toBe('');
  });

  it('stays hidden for a user without the permission', async () => {
    const auth = TestBed.inject(AuthService);
    await firstValueFrom(auth.login({ email: 'staff@ticking.local', password: MOCK_PASSWORD }));

    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('a')).toBeNull();
  });
});
