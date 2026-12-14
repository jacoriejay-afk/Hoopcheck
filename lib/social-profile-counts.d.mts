export declare function formatSocialCount(value: number | null | undefined): string | null;
export declare function visibleStats(results: { posts?: number | null; followers?: number | null; following?: number | null }): { key: string; label: string; value: number; formatted: string | null }[];
export declare function cursorForPost(post: { created_at?: string | null; id?: string | null } | null | undefined): { createdAt: string; id: string } | null;
export declare function cursorFilter(cursor: { createdAt: string; id: string } | null | undefined): string | null;
export declare function mergePostPage<T extends { id: string }>(existing: T[] | null | undefined, page: T[] | null | undefined): T[];
export declare function verifiedSocialCount(value: unknown): number | null;
export declare function profileStatsForViewer(results: { posts?: unknown; followers?: unknown; following?: unknown } | null, own: boolean): { posts: number | null; followers: number | null; following: number | null };
