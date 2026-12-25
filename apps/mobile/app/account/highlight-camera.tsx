import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
import {isPrivateHoopCamDraftId} from "../../src/native/privateHoopCamDraft";
export default function HighlightCamera(){
  const {fromFeed,story,draft,draftId,reelDraft,upload,capture,photoDraft}=useLocalSearchParams<{fromFeed?:string|string[];story?:string|string[];draft?:string|string[];draftId?:string|string[];reelDraft?:string|string[];upload?:string|string[];capture?:string|string[];photoDraft?:string|string[]}>();
  if(photoDraft!==undefined){
    const validPhoto=photoDraft==="1"&&fromFeed===undefined&&story===undefined&&draft===undefined&&draftId===undefined&&reelDraft===undefined&&upload===undefined&&capture===undefined;
    return <PrivateVideoCapture key="saved-photo-draft" purpose="highlight" resumePhotoDraft={validPhoto}/>;
  }
  const uploadOnly=upload==="1"&&capture==="1"&&reelDraft==="1"&&fromFeed===undefined&&story===undefined&&draft===undefined&&draftId===undefined;
  // A malformed picker entry must never fall through to opening the camera.
  if(upload!==undefined&&!uploadOnly)return <PrivateVideoCapture purpose="highlight"/>;
  const resumeSavedDraft=draft==="1" && story===undefined && fromFeed===undefined;
  if(resumeSavedDraft){
    // Malformed or repeated draft IDs never fall back to a different clip.
    const selected=draftId===undefined?undefined:isPrivateHoopCamDraftId(draftId)?draftId:"invalid";
    return <PrivateVideoCapture key={"saved-draft:"+(selected??"latest")} purpose="highlight" resumeSavedDraft selectedDraftId={selected} reelDraft={reelDraft==="1"&&isPrivateHoopCamDraftId(selected)}/>;
  }
  return <PrivateVideoCapture purpose="highlight" direct reelDraft={reelDraft==="1"&&fromFeed===undefined&&story===undefined} fromFeed={fromFeed==="1"} uploadOnly={uploadOnly} storyEntry={story==="1"}/>;
}
