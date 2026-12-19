import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
export default function HighlightCamera(){
  const {fromFeed,story}=useLocalSearchParams<{fromFeed?:string|string[];story?:string|string[]}>();
  return <PrivateVideoCapture purpose="highlight" direct fromFeed={fromFeed==="1"} storyEntry={story==="1"}/>;
}
