import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BrandHeading } from "./BrandHeading";
import { AppText as Text } from "./AppText";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { useMainDockPreference } from "../src/native/use-main-dock-preference";
import { dockLayouts, effectiveDockLayout } from "../src/native/main-dock-preference";
import { visibleMainDock } from "../src/native/mainDock";
import { useHaptics } from "../src/native/haptics";
import { useEntryTheme } from "../src/theme";

const copy = {
  en:["Bottom bar","Couldn’t load your bottom bar.","Couldn’t save your bottom bar.","Retry"],
  es:["Barra inferior","No se pudo cargar la barra inferior.","No se pudo guardar la barra inferior.","Reintentar"],
  fr:["Barre inférieure","Impossible de charger la barre inférieure.","Impossible d’enregistrer la barre inférieure.","Réessayer"],
  de:["Untere Leiste","Untere Leiste konnte nicht geladen werden.","Untere Leiste konnte nicht gespeichert werden.","Erneut versuchen"],
  tr:["Alt çubuk","Alt çubuk yüklenemedi.","Alt çubuk kaydedilemedi.","Yeniden dene"],
  pt:["Barra inferior","Não foi possível carregar a barra inferior.","Não foi possível guardar a barra inferior.","Tentar novamente"],
  it:["Barra inferiore","Impossibile caricare la barra inferiore.","Impossibile salvare la barra inferiore.","Riprova"],
  el:["Κάτω γραμμή","Δεν ήταν δυνατή η φόρτωση της κάτω γραμμής.","Δεν ήταν δυνατή η αποθήκευση της κάτω γραμμής.","Δοκιμάστε ξανά"],
  ar:["الشريط السفلي","تعذّر تحميل الشريط السفلي.","تعذّر حفظ الشريط السفلي.","إعادة المحاولة"],
  ru:["Нижняя панель","Не удалось загрузить нижнюю панель.","Не удалось сохранить нижнюю панель.","Повторить"],
  az:["Alt panel","Alt panel yüklənmədi.","Alt panel yadda saxlanmadı.","Yenidən cəhd et"],
  pl:["Dolny pasek","Nie udało się wczytać dolnego paska.","Nie udało się zapisać dolnego paska.","Spróbuj ponownie"],
  zh:["底部导航栏","无法加载底部导航栏。","无法保存底部导航栏。","重试"],
  ja:["下部ナビゲーション","下部ナビゲーションを読み込めませんでした。","下部ナビゲーションを保存できませんでした。","再試行"],
  sr:["Donja traka","Donja traka nije učitana.","Donja traka nije sačuvana.","Pokušaj ponovo"],
  fi:["Alapalkki","Alapalkkia ei voitu ladata.","Alapalkkia ei voitu tallentaa.","Yritä uudelleen"],
  he:["סרגל תחתון","לא ניתן לטעון את הסרגל התחתון.","לא ניתן לשמור את הסרגל התחתון.","נסה שוב"],
  lt:["Apatinė juosta","Nepavyko įkelti apatinės juostos.","Nepavyko išsaugoti apatinės juostos.","Bandyti dar kartą"],
  uk:["Нижня панель","Не вдалося завантажити нижню панель.","Не вдалося зберегти нижню панель.","Повторити"],
} as const;

export function BottomBarSetting({ owner, canUseFeed }: { owner:string; canUseFeed:boolean }) {
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const haptic=useHaptics();
  const {layout,state,save,reload}=useMainDockPreference(Platform.OS==="web"?null:owner);
  if(Platform.OS==="web")return null;
  const [title,loadError,saveError,retry]=copy[language as keyof typeof copy] ?? copy.en;
  const current=effectiveDockLayout(layout,canUseFeed);
  const unavailable=state!=="ready"&&state!=="save-error";
  return <View testID="settings-bottom-bar" style={{direction:nativeDirection(language),gap:4}}>
    <BrandHeading accessibilityRole="header" size="section">{title}</BrandHeading>
    <View accessibilityRole="radiogroup" accessibilityLabel={title}>
      {dockLayouts.filter(item=>effectiveDockLayout(item,canUseFeed)===item).map(option=>{
        const selected=current===option;
        const slots=visibleMainDock(option);
        const label=slots.filter(item=>item.id!=="home"&&item.id!=="profile"&&item.id!=="camera")
          .map(item=>nativeNavigationText(language,item.label)).join(" · ");
        return <Pressable key={option} testID={"bottom-bar-"+option} accessibilityRole="radio" accessibilityLabel={label}
          accessibilityState={{checked:selected,disabled:unavailable}} disabled={unavailable} onPress={()=>{
            if(selected&&state!=="save-error")return;
            haptic("tab");void save(owner,option);
          }}
          style={({pressed})=>({minHeight:52,alignItems:"center",flexDirection:"row",gap:10,paddingVertical:8,paddingHorizontal:8,
            borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border,backgroundColor:pressed||selected?theme.accentSurface:"transparent",
            opacity:unavailable ? .65 : 1})}>
          <Text style={{color:theme.foreground,flex:1,minWidth:0,fontWeight:selected?"700":"500"}}>{label}</Text>
          {selected?<Ionicons accessible={false} name="checkmark" size={17} color={theme.accentText}/>:null}
        </Pressable>;
      })}
    </View>
    {state==="restore-error"?<>
      <Text accessibilityRole="alert" style={{color:theme.muted}}>{loadError}</Text>
      <Pressable accessibilityRole="button" onPress={()=>void reload(owner,true)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{retry}</Text></Pressable>
    </>:null}
    {state==="save-error"?<Text accessibilityRole="alert" style={{color:theme.muted}}>{saveError}</Text>:null}
  </View>;
}
