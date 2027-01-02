import type { DeliveryReceipt } from "./bounded-delivery.mjs";
export function createBoundedReelStorageReader(input: {
  origin: string; approved: boolean; fetchStorage: (url: string, options: RequestInit) => Promise<Response>;
}): (receipt: DeliveryReceipt, options: { signal: AbortSignal }) => Promise<{ version: string; body: ReadableStream<Uint8Array> }>;
