import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
import {isPrivateHoopCamDraftId} from "../../src/native/privateHoopCamDraft";
export default function HighlightCamera(){
  const {fromFeed,story,draft,draftId,reelDraft}=useLocalSearchParams<{fromFeed?:string|string[];story?:string|string[];draft?:string|string[];draftId?:string|string[];reelDraft?:string|string[]}>();
  const resumeSavedDraft=draft==="1" && story===undefined && fromFeed===undefined;
  if(resumeSavedDraft){
    // Malformed or repeated draft IDs never fall back to a different clip.
    const selected=draftId===undefined?undefined:isPrivateHoopCamDraftId(draftId)?draftId:"invalid";
    return <PrivateVideoCapture key={"saved-draft:"+(selected??"latest")} purpose="highlight" resumeSavedDraft selectedDraftId={selected} reelDraft={reelDraft==="1"&&isPrivateHoopCamDraftId(selected)}/>;
  }
  return <PrivateVideoCapture purpose="highlight" direct reelDraft={reelDraft==="1"&&fromFeed===undefined&&story===undefined} fromFeed={fromFeed==="1"} storyEntry={story==="1"}/>;
}
