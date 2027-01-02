/** First pause before a connection the browser gave up is opened again; it doubles up to the longest one. */
const REOPEN_MS = 1_000;
const LONGEST_REOPEN_MS = 60_000;

/**
 * Keeps one connection of server-sent events open.
 *
 * The browser reconnects by itself after a break; a connection it gives up
 * (another status than 200) is opened again here until one works, after pauses
 * that grow to a minute and start short again once a connection opened.
 *
 * @param url - Address of the stream.
 * @param listen - Adds the listeners to every new connection.
 * @returns Ends the connection and a planned one.
 */
export function openEventStream(
  url: string,
  listen: (connection: EventSource) => void,
): () => void {
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pause = REOPEN_MS;
  const open = (): void => {
    const connection = new EventSource(url);
    source = connection;
    listen(connection);
    connection.addEventListener('open', () => {
      pause = REOPEN_MS;
    });
    connection.addEventListener('error', () => {
      if (connection.readyState === EventSource.CLOSED) {
        timer = setTimeout(open, pause);
        pause = Math.min(pause * 2, LONGEST_REOPEN_MS);
      }
    });
  };
  open();
  return () => {
    source.close();
    clearTimeout(timer);
  };
}
