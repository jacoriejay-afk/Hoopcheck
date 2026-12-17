import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
export default function HighlightCamera(){
  const {capture,fromFeed}=useLocalSearchParams<{capture?:string|string[];fromFeed?:string|string[]}>();
  return <PrivateVideoCapture purpose="highlight" direct={capture==="1"} fromFeed={fromFeed==="1"}/>;
}
