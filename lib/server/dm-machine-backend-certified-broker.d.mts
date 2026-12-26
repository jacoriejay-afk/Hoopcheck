import type { Buffer } from "node:buffer";
import type { KeyObject } from "node:crypto";
import type { BackendCertifiedReadResult } from "./dm-machine-backend-version-reader.mjs";

export interface BackendCertifiedDmConfiguration {
  readonly origin: string;
  readonly previewOrigin: string;
  readonly storageProof: string;
  readonly serviceKey: string;
  readonly capabilityKey: Buffer | null;
  readonly oidc: boolean;
  readonly oidcRevision: string | null;
  readonly policy: string;
  readonly model: string;
  readonly keyDigest: string;
  readonly key: KeyObject;
  readonly backendCertified: true;
  readonly attachment: string;
  readonly fixtureSha: string;
}

export interface BackendCertifiedClaimScope {
  readonly permit_id: string;
  readonly attachment_id: string;
  readonly scan_id: string;
  readonly owner_id: string;
  readonly object_id: string;
  readonly version: string;
  readonly path: string;
  readonly kind: "photo";
  readonly slot: "source";
  readonly expectedSize: number;
  readonly maxBytes: 4096;
  readonly expires: number;
}

type RpcArgs = Record<string, string | number | null>;
interface BrokerDatabase {
  rpc(name: string, args: RpcArgs): PromiseLike<{ data: unknown; error: unknown }>;
}
type TrustedReaderRpc = (name: string, args: Record<string, string | number>) => Promise<unknown>;
export declare function backendCertifiedDmConfiguration(
  env: Record<string, string | undefined>,
): BackendCertifiedDmConfiguration | null;
export declare function handleBackendCertifiedDmBroker(
  request: Request,
  env: Record<string, string | undefined>,
  dbFactory: (origin: string, key: string) => BrokerDatabase,
  readExactCertified: (
    scope: BackendCertifiedClaimScope,
    rpc: TrustedReaderRpc,
  ) => Promise<BackendCertifiedReadResult | null>,
  now?: () => number,
  oidcFetch?: typeof fetch,
): Promise<{ status: number; state: Record<string, unknown> }>;
