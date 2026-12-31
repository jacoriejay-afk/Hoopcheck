import React,{useState} from 'react';
import {ActivityIndicator,Pressable,SafeAreaView,StyleSheet,Text,TextInput,View} from 'react-native';
import {createClient} from '@supabase/supabase-js';
import {nativeEnvironment} from './src/lib/runtimeEnvironment';
import {createReviewSupabaseFetch} from './src/lib/reviewSupabaseFetch';
import {readReviewSession} from '../../lib/auth/apple-review-context';
import {useNativeCaptcha} from './components/NativeCaptcha';

// The isolated sign-in screen can only authenticate, verify the user and
// end its own session. The shared transport retains its additional review
// capabilities for other contexts, so enforce this narrower boundary here.
export function isolatedAuthFetch(database:string,transport:typeof fetch):typeof fetch {
 return async(input,init)=>{
  const raw=typeof input==='string'?input:input instanceof URL?input.href:input.url;
  const url=new URL(raw);
  const method=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
  const password=url.pathname==='/auth/v1/token'&&method==='POST'&&url.search==='?grant_type=password';
  const user=url.pathname==='/auth/v1/user'&&method==='GET'&&!url.search;
  const localLogout=url.pathname==='/auth/v1/logout'&&method==='POST'&&url.search==='?scope=local';
  if(url.origin!==database||url.username||url.password||url.hash||!(password||user||localLogout))
   throw Error('This action is unavailable in isolated sign-in.');
  return transport(input,init);
 };
}

const runtime=nativeEnvironment();
if(runtime.mode!=='apple-review'||!runtime.review||!runtime.supabaseKey)throw Error('Isolated review unavailable');
const context=runtime.review;
const client=createClient(context.database,runtime.supabaseKey,{
 global:{fetch:isolatedAuthFetch(context.database,createReviewSupabaseFetch(runtime))},
 auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});

export default function IsolatedSignIn(){
 const captcha=useNativeCaptcha();
 const [email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[verified,setVerified]=useState(false),[error,setError]=useState('');
 async function signIn(){
  if(busy||!email.trim()||!password)return;
  setBusy(true);setError('');
  try{
   const token=await captcha.requestToken();
   const result=await client.auth.signInWithPassword({email:email.trim().toLowerCase(),password,
    ...(token?{options:{captchaToken:token}}:{})});
   if(result.error||!result.data.session||!result.data.user)throw Error();
   const session=result.data.session,anchor=readReviewSession(context,session.access_token);
   const confirmed=await client.auth.getUser(session.access_token);
   if(confirmed.error||confirmed.data.user?.id!==anchor.owner||result.data.user.id!==anchor.owner)throw Error();
   setVerified(true);
  }catch{
   // End only this newly created session if verification failed. Never revoke other sessions.
   await client.auth.signOut({scope:'local'}).catch(()=>{});
   setError('Sign-in could not be verified. Check your credentials or security check and try again.');
  }finally{setPassword('');setBusy(false);}
 }
 async function endSession(){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const result=await client.auth.signOut({scope:'local'});
   if(result.error)throw Error();
   setVerified(false);setEmail('');
  }catch{setError('This Test session could not be ended. Try again.');}
  finally{setBusy(false);}
 }
 return <SafeAreaView style={styles.page}>
  <View style={styles.form}>
   <Text accessibilityRole="header" style={styles.title}>HoopCheck Review</Text>
   {verified?<>
    <Text style={styles.text}>Isolated Test sign-in verified. Home and Feed access remain on hold.</Text>
    {error?<Text accessibilityRole="alert" style={styles.text}>{error}</Text>:null}
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void endSession()} style={styles.button}>
     <Text style={styles.buttonText}>End Test session</Text>
    </Pressable>
   </>:<>
    <Text style={styles.text}>Sign in to the approved isolated Test account.</Text>
    <TextInput accessibilityLabel="Email" placeholder="Email" autoCapitalize="none" autoCorrect={false}
     keyboardType="email-address" value={email} onChangeText={setEmail} editable={!busy} style={styles.input}/>
    <TextInput accessibilityLabel="Password" placeholder="Password" autoCapitalize="none" autoCorrect={false}
     secureTextEntry value={password} onChangeText={setPassword} editable={!busy} style={styles.input}/>
    {error?<Text accessibilityRole="alert" style={styles.text}>{error}</Text>:null}
    <Pressable accessibilityRole="button" disabled={busy||!email.trim()||!password} onPress={()=>void signIn()} style={styles.button}>
     {busy?<ActivityIndicator color="#ffffff"/>:<Text style={styles.buttonText}>Sign in</Text>}
    </Pressable>
   </>}
  </View>
  {captcha.challenge}
 </SafeAreaView>;
}
const styles=StyleSheet.create({
 page:{flex:1,justifyContent:'center',backgroundColor:'#151515',padding:24},
 form:{gap:14},title:{color:'#ffffff',fontSize:26,fontWeight:'700'},
 text:{color:'#ffffff',fontSize:16},input:{backgroundColor:'#ffffff',color:'#111111',borderRadius:8,padding:14},
 button:{backgroundColor:'#2357d5',padding:15,borderRadius:8,alignItems:'center'},
 buttonText:{color:'#ffffff',fontWeight:'700'}
});
