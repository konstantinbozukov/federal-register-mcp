/**
 * Call the Workers global `fetch` without leaking a `this` binding.
 *
 * Passing the bare `fetch` identifier as `fetchFn` and later invoking it as
 * `this.#fetch(...)` is an illegal invocation in the Workers runtime, because
 * `this` becomes the client instance instead of the global object.
 */
export const boundGlobalFetch: typeof fetch = (...args) => fetch(...args);
