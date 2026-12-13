export function downloadScopedGroupVideo(
  proof: {directory: string; groupId: string; authorId: string; submissionId: string; mediaId: string; byteCount: number; sha256: string},
  env?: NodeJS.ProcessEnv, fetcher?: typeof fetch, signal?: AbortSignal,
): Promise<Uint8Array>;
