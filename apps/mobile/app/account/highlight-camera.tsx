import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
export default function HighlightCamera(){
  const {capture,fromFeed,story}=useLocalSearchParams<{capture?:string|string[];fromFeed?:string|string[];story?:string|string[]}>();
  return <PrivateVideoCapture purpose="highlight" direct={capture==="1"} fromFeed={fromFeed==="1"} storyEntry={story==="1"}/>;
}
