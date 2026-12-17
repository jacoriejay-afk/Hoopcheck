import {redirect} from "next/navigation";
import {reelSourceHint} from "../../apps/mobile/src/native/reelSubmissionReceipts";

export default async function LegacyReelSubmissions({searchParams}:{searchParams:Promise<{post?:string|string[]}>}){
  const post=reelSourceHint((await searchParams).post);
  redirect("/creator-studio?section=reels"+(post?"&post="+encodeURIComponent(post):""));
}
