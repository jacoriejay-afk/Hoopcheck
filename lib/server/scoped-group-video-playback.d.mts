type Scope = {directory:"men"|"women";clubId:string;groupId:string;submissionId:string;mode:"member"|"review"};
type Proof = Scope & {userId:string;mediaId:string;authorId:string;byteCount:number;sha256:string};
export function scopedVideoPlaybackEnabled(env: NodeJS.ProcessEnv): boolean;
export function readScopedGroupVideo(input: {
  scope: Scope; viewerId: string; signal: AbortSignal;
  proof: () => Promise<Proof>;
  download: (proof: Proof) => Promise<Uint8Array>;
}): Promise<Uint8Array>;
