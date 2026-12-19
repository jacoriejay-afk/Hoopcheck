import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
export default function HighlightCamera(){
  const {fromFeed,story,draft}=useLocalSearchParams<{fromFeed?:string|string[];story?:string|string[];draft?:string|string[]}>();
  const resumeSavedDraft=draft==="1" && story===undefined && fromFeed===undefined;
  if(resumeSavedDraft)return <PrivateVideoCapture key="saved-draft" purpose="highlight" resumeSavedDraft/>;
  return <PrivateVideoCapture purpose="highlight" direct fromFeed={fromFeed==="1"} storyEntry={story==="1"}/>;
}
