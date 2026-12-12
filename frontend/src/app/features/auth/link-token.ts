/** The token of an e-mailed link, which travels in the URL fragment: `#token=…`. */
export function linkToken(fragment: string | null): string {
  return new URLSearchParams(fragment ?? '').get('token') ?? '';
}
