import { AsyncLocalStorage } from "node:async_hooks";

type WorkerIdentity = Readonly<{ accountId: string; subdomain: string }>;
const identity: WorkerIdentity | null = /* APPROVED_WORKER_IDENTITY */ null;
const scope = new AsyncLocalStorage<string>();
const unavailable = (): never => { throw Error("Isolated Worker identity unavailable."); };
export function cloudflareVersionOrigin(worker: WorkerIdentity | null, metadata: unknown): string {
  if (!worker || !/^[a-f0-9]{32}$/.test(worker.accountId) ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(worker.subdomain) ||
      !metadata || typeof metadata !== "object" || !("id" in metadata) ||
      typeof metadata.id !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(metadata.id))
    return unavailable();
  return "https://" + metadata.id.slice(0, 8) + "-hoopcheck-review-gateway." + worker.subdomain + ".workers.dev";
}
export function currentCloudflareReviewOrigin(): string {
  return scope.getStore() ?? unavailable();
}
export function withCloudflareReviewRuntime<T>(
  request: Request, metadata: unknown, work: () => Promise<T>,
): Promise<T> {
  const origin = cloudflareVersionOrigin(identity, metadata);
  const url = new URL(request.url);
  if (url.origin !== origin || url.username || url.password || url.search || url.hash || request.signal.aborted)
    return unavailable();
  return scope.run(origin, work);
}
