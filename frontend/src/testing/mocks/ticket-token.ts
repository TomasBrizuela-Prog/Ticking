/** FNV-1a. Not cryptographic: it only makes mock data deterministic. */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function base64Url(text: string): string {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Builds a token shaped like a signed one (version.payload.signature). The signature is fake:
 * the real backend will sign tickets with a private key.
 */
export function createTicketToken(ticketId: string, eventId: string, seatId: string): string {
  const payload = base64Url(JSON.stringify({ t: ticketId, e: eventId, s: seatId }));
  const signature = ['a', 'b', 'c', 'd']
    .map((salt) =>
      hashText(salt + payload)
        .toString(16)
        .padStart(8, '0'),
    )
    .join('');
  return `TKG1.${payload}.${base64Url(signature)}`;
}
