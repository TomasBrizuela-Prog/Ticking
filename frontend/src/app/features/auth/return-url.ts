/**
 * Where to go after signing in. Only paths inside the app are accepted, so a crafted link
 * cannot send the user to another site.
 */
export function safeReturnUrl(value: string | null | undefined): string {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
    ? value
    : '/';
}
