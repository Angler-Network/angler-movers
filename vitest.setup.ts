const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const realFetch = globalThis.fetch;

/** No test reaches the network: a request to any host but this machine fails at once. */
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!LOOPBACK.has(url.hostname)) {
    return Promise.reject(
      new Error(`A test called ${url.origin}; only the local machine is allowed.`),
    );
  }
  return realFetch(input, init);
};
