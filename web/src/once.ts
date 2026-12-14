/** Loads something the first time it is wanted and keeps it. A failure, such as being offline, is tried again next time. */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | undefined;
  return () => (loaded ??= load().catch((error: unknown) => { loaded = undefined; throw error; }));
}
