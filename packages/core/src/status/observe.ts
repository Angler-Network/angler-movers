import type { Service } from '../util/net/service.ts';

type Observer = (service: Service, answered: boolean, failure?: string) => void;

let observer: Observer | undefined;

/** One observer per process: a watcher installs the recorder that keeps what the agent last saw of each service. */
export function observeServices(next: Observer | undefined): void {
  observer = next;
}

/**
 * `answered` is false when the service did not answer in a usable way: no answer, a server error, a refused key or a body that is not what it promised.
 * `failure` says how, in a few words that never hold a URL, a key or a body: "HTTP 429", "timed out".
 */
export const reportService = (service: Service, answered: boolean, failure?: string): void =>
  observer?.(service, answered, failure);
