export type Photo = { uri: string; name: string; type: "image/jpeg"; size: number; width: number; height: number; originHint?:"generated"|"edited" };
export type Video = { uri: string; name: string; type: "video/mp4" | "video/quicktime" | "video/webm"; size: number; durationMs?: number };
