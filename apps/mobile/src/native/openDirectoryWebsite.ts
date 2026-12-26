import { guardNativeExternalAction } from "./reviewRawEffects.ts";
import {Alert,Linking} from "react-native";
import {directoryWebsite} from "../../../../lib/directory/profile-facts";

export async function openDirectoryWebsite(value: string) {
 const url=directoryWebsite(value);
 if(!url)return;
 try{await guardNativeExternalAction(()=>Linking.openURL(url));}
 catch{Alert.alert("Could not open the website","Try again later.");}
}
