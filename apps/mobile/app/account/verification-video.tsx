import {Redirect} from "expo-router";

// Retain a safe destination for links from previously installed builds.
export default function RetiredVerificationVideo(){
  return <Redirect href="/account/verification"/>;
}
