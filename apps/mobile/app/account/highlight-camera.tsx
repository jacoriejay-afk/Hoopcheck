import {useLocalSearchParams} from "expo-router";
import {PrivateVideoCapture} from "../../components/PrivateVideoCapture";
export default function HighlightCamera(){
  const {capture}=useLocalSearchParams<{capture?:string|string[]}>();
  return <PrivateVideoCapture purpose="highlight" direct={capture==="1"}/>;
}
