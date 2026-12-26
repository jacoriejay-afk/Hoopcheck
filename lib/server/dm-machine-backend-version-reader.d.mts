import type { Buffer } from "node:buffer";

export interface BackendReadScope {
  readonly capability_id: string;
  readonly attachment_id: string;
  readonly scan_id: string;
}
export interface BackendReadCompletion {
  readonly permit_id: string;
  readonly fence: string;
  readonly epoch: string;
  readonly sha256: string;
  readonly size: number;
}
export interface BackendConfirmedReadProof extends BackendReadScope {
  readonly bucket: "hoop-dm-media";
  readonly owner_id: string;
  readonly peer_id: string;
  readonly conversation_id: string;
  readonly object_id: string;
  readonly version: string;
  readonly path: string;
  readonly slot: "source";
  readonly kind: "photo";
  readonly expectedSize: number;
  readonly expected_sha256: string;
  readonly maxBytes: 4096;
  readonly expires: number;
  readonly state: "claimed";
  readonly archived_at: null;
  readonly is_delete_marker: false;
  readonly is_versioned: false;
  readonly public: false;
  readonly size: number;
  readonly mime: "image/png";
  readonly etag: string;
  readonly permit_id: string;
  readonly fence: string;
  readonly epoch: string;
  readonly permit_expires_at: number;
  readonly permit_state: "confirmed";
  readonly sha256: string;
}
export interface BackendCertifiedReadResult {
  proof: BackendConfirmedReadProof;
  bytes: Buffer;
}
export interface BackendVersionReaderOptions {
  enabled?: boolean;
  projectOrigin: string;
  fetchStorage: (url: string, init: RequestInit) => Promise<Response>;
  // RPC results are untrusted until the runtime exact proof validation.
  beginExact: (scope: BackendReadScope) => Promise<unknown>;
  completeExact: (completion: BackendReadCompletion) => Promise<unknown>;
  retireExact: (scope: BackendReadScope) => Promise<unknown>;
  now?: () => number;
}
export declare function createDmMachineBackendVersionReader(
  options?: BackendVersionReaderOptions,
): ((input: BackendReadScope) => Promise<BackendCertifiedReadResult | null>) | null;
