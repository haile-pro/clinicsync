// The static preview has no writable server. Rollup removes this import
// from the clinic build, which always uses the real HTTP endpoints.
export const showcase = import.meta.env.MODE === 'showcase';
export async function endpoint(path: string, options?: RequestInit) {
  if (import.meta.env.MODE === 'showcase') {
    const { localRequest } = await import('./showcase/api');
    options?.signal?.throwIfAborted();
    const response = await localRequest(path, options);
    options?.signal?.throwIfAborted();
    return response;
  }
  return fetch('/api/' + path, options);
}
