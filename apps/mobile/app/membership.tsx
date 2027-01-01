import { guardNativeExternalAction, nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../src/native/useForegroundHomeResetProtection";
import { membershipAccessText } from "../../../lib/mobile-copy/membership-access-copy";
import { accountStatusText, type AccountStatusKey } from "../../../lib/mobile-copy/account-status-copy";
import { billingNoticeText, type BillingNotice } from "../../../lib/mobile-copy/billing-status-copy";
import { CourtsideHeroLight } from "../components/CourtsideHeroLight";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeText, nativeDirection } from "../src/native/languageCopy";
import { formatNativeDate } from "../src/native/languageFormat";
import { nativeFeatureText } from "../src/native/featureCopy";
import { MembershipExitFeedback } from "../components/MembershipExitFeedback";
import { MembershipPreview } from "../components/MembershipPreview";
import { RoleBundleWorkspace } from "../components/RoleBundleWorkspace";
import { VOLUME01_MEMBERSHIP_COPY } from "../../../lib/rewards/volume01-membership-copy";
import { Reveal } from "../components/Motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, GlassCard } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useMfaSession } from "../src/native/mfa";
import { useStoreKit } from "../src/native/storekit";
import {usePlayMembershipRuntime} from "../src/native/usePlayMembershipRuntime";
import { launchAccountText, launchPurchaseText } from "../../../lib/mobile-copy/launch-account-copy";
import { billingDisclosure } from "../../../lib/billing/regional-display";
import { appleProduct } from "../../../lib/billing/apple-products";
import { playReadOnlyNative } from "../modules/hoopcheck-play-billing";
import { parsePlayCatalog, type PlayCatalogRow } from "../../../lib/billing/play-catalog";
import { canPurchasePlayProduct, playProduct } from "../../../lib/billing/play-products";
import { playReceiptTier, type EffectiveMembership } from "../../../lib/billing/membership";
import { signupMembershipNext } from "../src/native/signup-membership";
import type { PreparedPurchase, StoreProduct } from "../src/native/storekitClient";
export default function MembershipScreen() {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const periods:Record<number,string>={1:ft("month"),6:ft("6 months"),12:ft("year")};
  const router = useRouter();
  const {offer,next}=useLocalSearchParams<{offer?:string;next?:string}>();
  const signupOffer=offer==="signup";
  const android = Platform.OS === "android";
  const apple = Platform.OS === "ios";
  // Deliberately development-only; a release binary cannot enable this via JS environment alone.
  const playDiagnostic = android && __DEV__ && process.env.EXPO_PUBLIC_HOOPCHECK_PLAY_CATALOG_DIAGNOSTIC === "true";
  const theme = useEntryTheme(), store = useStoreKit(), { account, retry } = useNativeAccount();
  const [products, setProducts] = useState<StoreProduct[]>([]), [membership, setMembership] = useState<EffectiveMembership | null>(null);
  const [openingApple, setOpeningApple] = useState(false);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [message, setMessage] = useState<BillingNotice>(""), [error, setError] = useState<AccountStatusKey | "">("");
  useForegroundHomeResetProtection(busy);
  const [billingMonths,setBillingMonths]=useState<1|6|12>(1);
  const [prepared, setPrepared] = useState<PreparedPurchase | null>(null);
  const preparedApplePlan = prepared ? appleProduct(prepared.product.id)?.plan : null;
  const [playRows, setPlayRows] = useState<PlayCatalogRow[]>([]), [playNotice, setPlayNotice] = useState<BillingNotice>("");
  const playGeneration = useRef(0), playBusy = useRef(false);
  const appleQuoteGeneration = useRef(0), focused = useRef(false);
  const playRuntime=usePlayMembershipRuntime();
  const [playPrepared,setPlayPrepared]=useState<PlayCatalogRow|null>(null),[playChange,setPlayChange]=useState(false),[playWorking,setPlayWorking]=useState(false),[playNeedsRestore,setPlayNeedsRestore]=useState(false);
  const security = useMfaSession();
  const owner = security.phase === "ready" ? security.owner : null;
  const scopedAccount=account?.user.id===owner?account:null;
  const playProduction=playRuntime.mode==="production";
  const playEnabled=android&&playRuntime.available()&&Boolean(owner&&account?.user.id===owner);
  const identity = useRef(0);
  const generation = useRef(0), mounted = useRef(true), acting = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener("change", state => { if (state !== "active") { appleQuoteGeneration.current++; setPrepared(null); playGeneration.current++; setPlayRows([]); setPlayNotice(""); setPlayPrepared(null); playRuntime.invalidate(); } });
    return () => { mounted.current = false; listener.remove(); };
  }, [playRuntime]);
  // A status read and a storefront request serve different purposes. Existing
  // access must be readable on web, Android, and older iOS builds with no bridge.
  // Keep the last same-session status visible while fetching; never reuse prices
  // or an old confirmation for a purchase while verification is in flight.
  const load = useCallback(async ({keepNotice=false,statusOnly=false}:{keepNotice?:boolean;statusOnly?:boolean}={}) => {
    const current = ++generation.current;
    if (!owner) { setLoading(false); return; }
    setLoading(true); setError(""); if(!keepNotice)setMessage(""); if(!statusOnly)setProducts([]); setPrepared(null);
    const live=()=>mounted.current&&current===generation.current;
    const status=store.membership().then(value=>{if(live())setMembership(value);return true;},()=>{
      if(live()){setMembership(null);setError("membershipUnconfirmed");}
      return false;
    });
    const catalog=!statusOnly&&apple&&store.supported
      ? store.catalog().then(value=>({ok:true as const,value}),error=>({ok:false as const,error}))
      : Promise.resolve(null);
    const [verified,offers] = await Promise.all([status,catalog]);
    if (!live()) return;
    if(verified&&offers?.ok){
      setProducts(offers.value.products);
      if(!offers.value.canPurchase&&!keepNotice)setError("offersUnavailable");
    } else if(verified&&offers&&!offers.ok){
      setError("offersUnavailable");
    }
    setLoading(false);
  }, [store, owner, apple, setMessage, setPrepared]);
  useFocusEffect(useCallback(() => {
    focused.current=true;
    void load();
    return () => {focused.current=false;generation.current++;appleQuoteGeneration.current++;playGeneration.current++;setPrepared(null);setPlayRows([]);setPlayNotice("");setPlayPrepared(null);playRuntime.invalidate();};
  }, [load,playRuntime,setPrepared,setPlayPrepared]));
  useLayoutEffect(() => {identity.current++;generation.current++;appleQuoteGeneration.current++;playGeneration.current++;setPlayRows([]);setPlayNotice("");setPlayPrepared(null);setPlayNeedsRestore(false);setPrepared(null);setProducts([]);setMembership(null);setMessage("");setError("");setBillingMonths(1);}, [owner]);
  async function act(work: (live: () => boolean) => Promise<void>, failure: AccountStatusKey = "billingUnconfirmed") {
    if (acting.current) return;
    const capturedIdentity = identity.current;
    const live = () => mounted.current && identity.current === capturedIdentity;
    acting.current = true; setBusy(true); setError(""); setMessage("");
    try { await work(live); }
    catch { if (live()) setError(failure); }
    finally { acting.current = false; if (mounted.current) setBusy(false); }
  }
  function reviewApple(product:StoreProduct) {
    if(!focused.current||!scopedAccount||busy||loading)return;
    const quoteGeneration=appleQuoteGeneration.current;
    void act(async live=>{
      const value=await store.prepare(product);
      if(live()&&focused.current&&quoteGeneration===appleQuoteGeneration.current)setPrepared(value);
    });
  }
  async function checkPlayCatalog() {
    if (!(playDiagnostic||playEnabled) || !owner || account?.user.id !== owner || playBusy.current) return;
    const role = account.user.accountType;
    if (!["player","scout","agent","club_admin","coach","manager"].includes(role)) return;
    const captured = ++playGeneration.current;
    const live = () => mounted.current && captured === playGeneration.current;
    playBusy.current = true; setPlayRows([]); setPlayNotice("Checking Google Play catalog…");
    try {
      if (!playReadOnlyNative) throw Error("unavailable");
      const rows = parsePlayCatalog(await playReadOnlyNative.queryCatalog()).filter(row => {
        const product = playProduct(row.productId, row.basePlanId);
        return product !== null && canPurchasePlayProduct(role, product);
      });
      if (live()) { setPlayRows(rows); setPlayNotice(playEnabled?(playProduction?"Localized Play prices loaded. The server verifies the quote before purchase.":"Localized prices verified. Signed sandbox only; no live access is granted."):"Catalog verified on this device. Test preview only; purchasing is disabled."); }
    } catch { if (live()) setPlayNotice("Google Play catalog could not be verified on this device."); }
    finally { playBusy.current = false; }
  }
  const playAction=useCallback(async(work:(live:()=>boolean)=>Promise<void>)=>{
    if(!playEnabled||playBusy.current)return;
    const captured=playGeneration.current;
    const live=()=>mounted.current&&captured===playGeneration.current&&playRuntime.available();
    playBusy.current=true;setPlayWorking(true);
    try{await work(live);}catch{if(live())setPlayNotice(playProduction?"Google Play verification is unavailable. Retry restoration.":"Google Play test verification is unavailable. Retry restoration.");}
    finally{playBusy.current=false;if(mounted.current)setPlayWorking(false);}
  },[playEnabled,playRuntime,playProduction]);
  const recoverPlay=useCallback(async()=>{
    await playAction(async live=>{
      setPlayPrepared(null);setPlayNotice(playProduction?"Checking Google Play purchases…":"Checking Google Play test purchases…");
      const result=await playRuntime.foreground();
      if(!live())return;
      setPlayNeedsRestore(!result||result.pending>0||result.failed>0);
      setPlayNotice(!result?{ key: "restoreUnavailable" }:result.pending?{ key: "paymentPending" }:result.failed?{ key: "restorePartial" }:result.verified?(playProduction?"Google Play purchase verified. Refreshing membership status.":"Test purchase verified. Live membership unchanged."):(playProduction?{ key: "restoreEmpty" }:"No restorable test purchases for this account."));
      if(playProduction&&result?.verified)void load({keepNotice:true});
    });
  },[load,playAction,playRuntime,playProduction]);
  useEffect(()=>{
    if(!playEnabled)return;
    const listener=playRuntime.subscribe(()=>{void recoverPlay();});
    const foreground=AppState.addEventListener("change",state=>{if(state==="active")void recoverPlay();});
    void recoverPlay();
    return()=>{listener.remove();foreground.remove();};
  },[playEnabled,playRuntime,recoverPlay]);
  async function reviewPlay(row:PlayCatalogRow,replace=false){
    await playAction(async live=>{
      setPlayNotice({ key: "preparePrice" });
      const ready=await playRuntime.prepare(row,replace);
      if(!live())return;
      if(ready){setPlayChange(replace);setPlayPrepared(row);setPlayNotice("");}
      else {setPlayPrepared(null);setPlayNotice("Purchase cannot be prepared. Refresh prices or retry restoration.");}
    });
  }
  async function confirmPlay(){
    await playAction(async live=>{
      setPlayPrepared(null);setPlayNotice("Waiting for Google Play…");
      const result=await playRuntime.launch();
      if(!live())return;
      setPlayNeedsRestore(result!=="cancelled");
      setPlayNotice(result==="cancelled"?(playProduction?{ key: "purchaseCancelled" }:"Test purchase cancelled. No membership change confirmed."):result==="launched"?{ key: "waitingForVerification" }:result==="restore_required"?"An existing purchase needs restoration.":"Purchase unavailable. Retry restoration before purchasing.");
    });
  }
  const text = { color: theme.foreground }, muted = { color: theme.muted };
  // The owner-bound status response, never a device purchase callback, can show
  // a newly restored Play entitlement before the next account bootstrap.
  const tier=membership?.provider==="google_play"?playReceiptTier(membership):scopedAccount?.tier;
  return <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}>
    <ScrollView contentContainerStyle={{ direction: nativeDirection(language),width:"100%",maxWidth:680,alignSelf:"center",padding:theme.spacing.lg, gap:theme.spacing.md, paddingBottom: 110 }}>
      <View style={{backgroundColor:theme.surface,borderRadius:theme.radius.card,borderBottomWidth:4,borderBottomColor:theme.button,padding:theme.spacing.lg,gap:theme.spacing.sm,overflow:"hidden"}}><CourtsideHeroLight/><Text style={{color:theme.accentText,fontSize:11,fontWeight:"800",letterSpacing:2}}>HOOPCHECK MEMBERSHIP</Text><Text accessibilityRole="header" style={{...theme.type.display,color:theme.foreground}}>{ft(signupOffer?"Choose a membership":"Your membership")}</Text><Text style={{...theme.type.body,color:theme.muted}}>{signupOffer?ft("Compare available plans, or continue without subscribing."):ft("Compare plans and manage your membership.")}</Text>{signupOffer?<Button testID="membership-signup-skip" secondary disabled={busy||playWorking} onPress={()=>router.replace(signupMembershipNext(next,scopedAccount?.user.accountType==="player"))}>{ft("Continue without subscribing")}</Button>:null}</View>
      <Reveal><GlassCard style={{gap:8}}><View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:8}}>{tier==="premium"||tier==="pro"?<Text accessible={false} style={{color:theme.accentText,fontSize:24,fontWeight:"800"}}>{tier==="premium"?"◆":"✓"}</Text>:null}<Text accessibilityRole="header" style={{ ...text, fontSize: 24, fontWeight: "800",flexShrink:1 }}>{tier === "premium" ? "Premium" : tier === "pro" ? "Pro" : tier === "free" ? membershipAccessText(language,"free") : membershipAccessText(language,"status")}</Text></View>
        <Text style={muted}>{membership ? `${membership.provider === "apple" ? "Apple" : membership.provider === "stripe" ? "Stripe" : membership.provider==="google_play"?"Google Play":"HoopCheck"} · ${membership.status.replaceAll("_", " ")}` : scopedAccount?.hasPaidMembership ? membershipAccessText(language,"verified") : scopedAccount?.tier==="free"&&!loading&&!error?membershipAccessText(language,"freeVerified"):membershipAccessText(language,"refresh")}</Text>
        {membership?.current_period_end ? <Text style={muted}>{ft(membership.cancel_at_period_end ? "Access ends" : "Current period ends")} {formatNativeDate(language,membership.current_period_end)}</Text> : null}
      </GlassCard></Reveal>
      <GlassCard style={{gap:8}} testID="membership-management">
        <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{ft("Manage your membership")}</Text>
      {android&&membership?.provider==="google_play"?<Button secondary onPress={()=>void guardNativeExternalAction(()=>Linking.openURL("https://play.google.com/store/account/subscriptions?package=online.hoopcheck.app")).catch(()=>setMessage("Open Google Play to manage your subscription."))}>Manage Google Play subscription</Button>:null}
      <Button secondary disabled={busy || loading} onPress={() => { if(!scopedAccount)retry(); if(!owner)security.retry?.();void load(); }}>{ft("Refresh membership")}</Button>
      {apple && store.supported && <Button secondary disabled={busy || !scopedAccount} onPress={() => void act(async live => {
        setPrepared(null); const result = await store.restore(); if (!live()) return;
        setMessage(result.failed ? { key: "restorePartial" } : result.restored ? { key: "appleRestored", count: result.restored } : result.foreign ? "These purchases belong to another HoopCheck account. Sign in to the original account to restore them." : { key: "restoreEmpty" });
        await load({keepNotice:true,statusOnly:true});
      }, "restoreUnconfirmed")}>{ft("Restore purchases")}</Button>}
      {apple && store.supported && <Button secondary disabled={busy || !scopedAccount} onPress={() => void act(async live => { setPrepared(null);
        setOpeningApple(true);
        try { await store.manage(); }
        finally { if (mounted.current) setOpeningApple(false); }
        if (live()&&focused.current) await load({keepNotice:true});
      })}>{openingApple ? "Opening Apple subscriptions…" : ft("Manage Apple subscription")}</Button>}
      {apple&&membership?.provider==="manual"?<Text style={muted}>Your current access is granted by HoopCheck. Apple subscriptions lists purchases billed through Apple.</Text>:null}
      {membership?.provider === "stripe" ? <><Text style={muted}>Your membership is billed through Stripe.</Text><Button secondary onPress={() => router.push({ pathname: "/account/support", params: { topic: "billing" } })}>{ft("Get billing help")}</Button></> : null}
      </GlassCard>
      {nativeRawCapabilityAllowed("first-party-api")?<View style={{gap:5}}><Text accessibilityRole="header" style={{color:theme.foreground,fontWeight:"700",fontSize:18}}>{VOLUME01_MEMBERSHIP_COPY.title}</Text><Text style={muted}>{VOLUME01_MEMBERSHIP_COPY.teaser}</Text><Text style={muted}>{VOLUME01_MEMBERSHIP_COPY.terms}</Text></View>:null}
      <MembershipPreview showPlanComparison />
      {!loading && scopedAccount && tier ? <RoleBundleWorkspace role={scopedAccount.user.accountType} tier={tier} owner={scopedAccount.user.id} /> : null}
      {(apple&&products.length>0||android&&playRows.length>0)&&<Text style={muted}>{billingDisclosure(language,"store")}</Text>}
      {loading ? <Text accessibilityRole="progressbar" style={muted}>{apple&&store.supported?"Checking membership and Apple prices…":"Checking membership…"}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={text}>{accountStatusText(language, error)}</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={text}>{billingNoticeText(language, message)}</Text> : null}
      {android ? <Text style={muted}>{playEnabled?(playProduction?"Google Play manages billing. HoopCheck verifies access after purchase.":"Google Play signed sandbox. No live membership changes."):"New Google Play purchases are not available in this release. Existing verified HoopCheck membership access is unchanged."}</Text> : apple&&!store.supported ? <Text style={muted}>Apple purchasing is not available on this device. Your existing membership stays unchanged.</Text> : null}
      {(playDiagnostic||playEnabled) && owner && account?.user.id === owner && ["player","scout","agent","club_admin","coach","manager"].includes(account.user.accountType) ? <GlassCard style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={{ ...text, fontWeight: "800" }}>{playEnabled?(playProduction?"Google Play membership":"Google Play test membership"):"Google Play catalog diagnostic"}</Text>
        <Text style={muted}>{playEnabled?(playProduction?"Review the recurring price before opening Google Play. No trial is offered by this purchase flow.":"Signed sandbox only. No free trial or live membership grant."):"Development preview only. No purchase or restoration is available."}</Text>
        <Button secondary disabled={busy || loading || playWorking || playNotice === "Checking Google Play catalog…"} onPress={() => void checkPlayCatalog()}>Check Google Play catalog</Button>
        {playNotice ? <Text accessibilityLiveRegion="polite" style={muted}>{billingNoticeText(language, playNotice)}</Text> : null}
        {playRows.map(row => <View key={row.productId + ":" + row.basePlanId}><Text style={text}>{playProduct(row.productId,row.basePlanId)?.plan === "premium" ? "Premium" : "Pro"} · {row.displayPrice} / {periods[playProduct(row.productId,row.basePlanId)?.months ?? 1]}</Text>{playEnabled&&!playPrepared?<Button disabled={busy||playWorking||playNeedsRestore} onPress={()=>void reviewPlay(row)}>{`Review Google Play ${playProduct(row.productId,row.basePlanId)?.plan==="premium"?"Premium":"Pro"}`}</Button>:null}{playEnabled&&!playPrepared?<Button secondary disabled={busy||playWorking||playNeedsRestore} onPress={()=>void reviewPlay(row,true)}>Change existing Google Play plan</Button>:null}</View>)}
        {playEnabled&&playPrepared?<GlassCard><Text style={text}>{playProduction?"Confirm Google Play purchase:":"Confirm Google Play test purchase:"} {playPrepared.displayPrice} / {periods[playProduct(playPrepared.productId,playPrepared.basePlanId)?.months??1]}. No free trial.</Text>{playChange?<Text style={muted}>{playPrepared.productId==="hoopcheck.premium"?"Upgrade immediately with a full-price charge; Google Play applies any remaining value.":"Downgrade immediately without proration; new price applies at renewal."}</Text>:null}<Button disabled={playWorking} onPress={()=>void confirmPlay()}>{playProduction?"Continue to Google Play":"Confirm test purchase"}</Button><Button secondary disabled={playWorking} onPress={()=>{playRuntime.invalidate();setPlayPrepared(null);}}>{playProduction?"Cancel purchase":"Cancel test purchase"}</Button></GlassCard>:null}
        {playEnabled?<Button secondary disabled={playWorking} onPress={()=>void recoverPlay()}>{playProduction?"Restore Google Play purchases":"Restore Google Play test purchases"}</Button>:null}
        {playEnabled&&playWorking?<Text accessibilityRole="progressbar" style={muted}>{playProduction?"Verifying Google Play purchase…":"Verifying Google Play test purchase…"}</Text>:null}
      </GlassCard> : null}
      {scopedAccount?.user.accountType === "fan" ? <Text style={muted}>No paid fan products are offered. Existing membership access and purchase restoration are preserved.</Text> : null}
      {apple && !prepared && scopedAccount && scopedAccount.user.accountType !== "fan" && products.length>0 ? <View style={{gap:8}}>
        <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>{ft("Choose a billing period")}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={ft("Choose a billing period")} style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
          {([1,6,12] as const).map(months=><Pressable key={months} accessibilityRole="radio" accessibilityLabel={periods[months]} accessibilityState={{checked:billingMonths===months}} disabled={busy||loading} onPress={()=>setBillingMonths(months)} style={{flexGrow:1,flexBasis:85,minWidth:0,minHeight:44,paddingHorizontal:7,paddingVertical:5,borderRadius:theme.radius.control,borderCurve:"continuous",alignItems:"center",justifyContent:"center",backgroundColor:billingMonths===months?theme.accentSurface:theme.surface,borderWidth:1,borderColor:billingMonths===months?theme.accent:theme.border}}><Text style={{color:theme.foreground,fontWeight:"700",textAlign:"center",flexShrink:1}}>{ft(months===1?"Monthly":months===6?"6 months":"Annual")}</Text></Pressable>)}
        </View>
        {!products.some(product=>product.months===billingMonths)?<Text style={muted}>No verified store prices for this period. Choose another period or refresh membership.</Text>:null}
      </View>:null}
      {apple && !prepared && scopedAccount && scopedAccount.user.accountType !== "fan" ? products.filter(product=>product.months===billingMonths).map(product => <GlassCard key={product.id} style={{ gap: 12, borderStartWidth: 3, borderStartColor: appleProduct(product.id)?.plan === "premium" ? theme.button : theme.border }}>
        <Text accessibilityRole="header" style={{ ...text, fontSize: 21, fontWeight: "800" }}>{appleProduct(product.id)?.plan === "premium" ? "Premium" : "Pro"} · {periods[product.months]}</Text>
        <Text style={{ ...text, fontSize: 24, fontWeight: "800", fontVariant:["tabular-nums"] }}>{product.displayPrice} / {periods[product.months]}</Text>
        <Text style={muted}>{scopedAccount.user.accountType === "player" ? membershipAccessText(language, appleProduct(product.id)?.plan === "premium" ? "playerPremium" : "playerPro") : scopedAccount.user.accountType === "coach" || scopedAccount.user.accountType === "manager" ? membershipAccessText(language, "coachPremium") : appleProduct(product.id)?.plan === "premium" ? membershipAccessText(language, "noPremiumExtra") : membershipAccessText(language, "description")} Existing role, verification and moderation rules apply.</Text>
        <Text style={muted}>Billed every {periods[product.months]}. Review your purchase before confirming.</Text>
        <Button disabled={busy || loading || !scopedAccount} onPress={() => reviewApple(product)}>{`Review ${appleProduct(product.id)?.plan === "premium" ? "Premium" : "Pro"}`}</Button>
      </GlassCard>) : null}
      {apple && prepared && scopedAccount ? <GlassCard style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={{ ...text, fontSize: 22, fontWeight: "800" }}>{ft("Confirm your membership")}</Text>
        {preparedApplePlan ? <Text testID="apple-confirmation-plan" style={{ ...text, fontSize: 20, fontWeight: "800" }}>{preparedApplePlan === "premium" ? "Premium" : "Pro"} · {periods[prepared.product.months]}</Text> : null}
        <Text style={text}>{launchPurchaseText(language,prepared.hasTrial,prepared.product.displayPrice,periods[prepared.product.months])}</Text>
        {prepared.trialEligibility === "unverified" ? <Text style={muted}>{ft("Trial eligibility could not be verified. This purchase is at the regular price without a free trial.")}</Text> : null}
        <Text style={muted}>{launchAccountText(language,"appleRenewal")}</Text>
        <Button disabled={busy || !account} onPress={() => void act(async live => {
          const result = await store.purchase(prepared);
          if (!live()) return;
          setPrepared(null);
          setMessage(result === "pending" ? "Apple is waiting for approval. Membership activates after the purchase is approved and verified." : result === "cancelled" ? { key: "purchaseCancelled" } : { key: "appleSync" });
          if (result === "purchased") {
            await load({keepNotice:true}); // StoreKitProvider already refreshes account entitlements on sync.
            if(live()&&focused.current)setMessage("Apple purchase synchronized. Membership access is checked separately.");
          }
        })}>{busy ? "Waiting for Apple…" : prepared.hasTrial ? ft("Start 7-day free trial") : `Subscribe for ${prepared.product.displayPrice} / ${periods[prepared.product.months]}`}</Button>
        <Button secondary disabled={busy} onPress={() => setPrepared(null)}>{ft("Cancel")}</Button>
      </GlassCard> : null}
      {process.env.EXPO_PUBLIC_HOOPCHECK_EXIT_FEEDBACK_ENABLED === "true" && owner && account?.user.id && membership && !loading ? <MembershipExitFeedback key={account.user.id} uid={account.user.id} /> : null}
      <View style={{ flexDirection: "row", gap: 18, flexWrap: "wrap" }}>
        <Button style={{maxWidth:"100%"}} secondary onPress={() => router.push({pathname:"/legal",params:{document:"terms"}})}>{nativeText(language,"terms")}</Button>
        <Button style={{maxWidth:"100%"}} secondary onPress={() => router.push({pathname:"/legal",params:{document:"privacy"}})}>{nativeText(language,"privacy")}</Button>
      </View>
    </ScrollView>
  </SafeAreaView>;
}
