/** The complete `state` events of a stream's text after `from`, and where the next one starts. */
export function readEvents<T>(text: string, from: number): { events: T[]; next: number } {
  const events: T[] = [];
  let next = from;
  let end = text.indexOf('\n\n', next);
  while (end !== -1) {
    const data = text
      .slice(next, end)
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trimStart())
      .join('\n');
    // Comments only keep the connection alive.
    if (data) {
      events.push(JSON.parse(data) as T);
    }
    next = end + 2;
    end = text.indexOf('\n\n', next);
  }
  return { events, next };
}
