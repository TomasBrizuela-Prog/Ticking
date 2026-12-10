import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('keeps paths inside the app', () => {
    expect(safeReturnUrl('/admin/users?page=2')).toBe('/admin/users?page=2');
  });

  it('falls back to home for anything that could leave the site', () => {
    for (const value of [undefined, '', 'https://evil.test', '//evil.test', '/\\evil.test']) {
      expect(safeReturnUrl(value)).toBe('/');
    }
  });
});
