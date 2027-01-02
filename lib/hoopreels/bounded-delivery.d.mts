export type DeliveryClaims = { post: string; fence: string; viewer: string; kind: "video" | "poster"; iat: number; exp: number };
export type DeliveryReceipt = { reservation: string; owner: string; bytes: number; sha256: string; version: string; path: string };
export function issueDeliveryCapability(input: Omit<DeliveryClaims, "iat" | "exp">, key: Buffer, now: number): string;
export function verifyDeliveryCapability(token: string, key: Buffer, now: number): DeliveryClaims;
export function serveBoundedDelivery(input: {
  token: string; key: Buffer; now: number; range?: string | null; signal?: AbortSignal;
  reserve: (claims: DeliveryClaims, options: { signal: AbortSignal }) => Promise<unknown>;
  readImmutable: (receipt: DeliveryReceipt, options: { signal: AbortSignal }) => Promise<{ version: string; body: ReadableStream<Uint8Array> }>;
}): Promise<Response>;
