import { useMotionSetting } from "../src/motion/Provider";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { BackHandler, Platform, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheetBackdrop, BottomSheetFlatList, BottomSheetModal, BottomSheetScrollView, type BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import { ReduceMotion } from "react-native-reanimated";
import { useEntryTheme } from "../src/theme";
import { motion } from "../src/motion/config";

const VERTICAL_INTENT = [-8, 8] as const;
const HORIZONTAL_FAILURE = [-18, 18] as const;

export type SheetThreadRow = { id:string; render:()=>ReactNode };
export type SheetThreadList = { key:string; rows:SheetThreadRow[]; top?:ReactNode; bottom?:ReactNode };
const threadKey=(item:SheetThreadRow)=>item.id;
const renderThreadRow=({item}:{item:SheetThreadRow})=><View style={{paddingBottom:12}}>{item.render()}</View>;
export type SheetCloseHandle = { requestClose: () => boolean };

export function Sheet({ open, onClose, title, children, dismissible = true, closeLabel = "Close", closeHandle, presentation = "default", footer, onThreadScroll, threadList }: { presentation?: "default" | "comments"; footer?: ReactNode; threadList?: SheetThreadList; onThreadScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void; closeHandle?: Ref<SheetCloseHandle>; closeLabel?: string; dismissible?: boolean; open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<BottomSheetModal>(null);
  const current = useRef({ open, dismissible, onClose });
  const theme = useEntryTheme();
  const reduced = useMotionSetting();
  const insets = useSafeAreaInsets();
  const canDrag = dismissible && !reduced;
  const isComments = presentation === "comments";

  useLayoutEffect(() => { current.current = { open, dismissible, onClose }; }, [open, dismissible, onClose]);
  const requestClose = useCallback(() => {
    if (!current.current.open || !current.current.dismissible || !ref.current) return false;
    ref.current.dismiss();
    return true;
  }, []);
  useImperativeHandle(closeHandle, () => ({requestClose}), [requestClose]);
  const handleDismiss = useCallback(() => {
    const latest = current.current;
    if (!latest.open) return; // The owner already closed it.
    if (!latest.dismissible) {
      // If an operation became busy while a dismiss spring was already in flight,
      // restore the sheet and keep the operation's controls in front of the user.
      ref.current?.present();
      return;
    }
    latest.onClose();
  }, []);
  useEffect(() => { if (open) ref.current?.present(); else ref.current?.dismiss(); }, [open]);
  useEffect(() => {
    if (!open || Platform.OS !== "android") return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      requestClose();
      return true; // Never pop the underlying screen while its sheet is presented.
    });
    return () => listener.remove();
  }, [open, requestClose]);

  const backdrop = useCallback((props: BottomSheetBackdropProps) => <>
    <BottomSheetBackdrop {...props} accessible={false} appearsOnIndex={0} disappearsOnIndex={-1}
      pressBehavior={dismissible ? "close" : "none"} />
  </>, [dismissible]);

  return <BottomSheetModal ref={ref} onDismiss={handleDismiss} enableDynamicSizing={!isComments} snapPoints={isComments?["75%"]:undefined} keyboardBehavior="interactive" keyboardBlurBehavior="restore"
    enablePanDownToClose={canDrag} enableHandlePanningGesture={canDrag} enableContentPanningGesture={false}
    activeOffsetY={[...VERTICAL_INTENT]} failOffsetX={[...HORIZONTAL_FAILURE]}
    overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.System} animateOnMount={!reduced} animationConfigs={motion.spring}
    accessible={false} backgroundStyle={{ backgroundColor: theme.surface, borderRadius: theme.radius.hero }}
    handleStyle={{ minHeight: 44, justifyContent: "center" }}
    handleIndicatorStyle={{ backgroundColor: canDrag ? theme.muted : "transparent" }}
    backdropComponent={backdrop}>
    {isComments ? <View accessibilityViewIsModal onAccessibilityEscape={requestClose} style={{flex:1}}>
      <View style={{minHeight:44,justifyContent:"center",paddingHorizontal:52}}>
        <Text accessibilityRole="header" style={{...theme.type.sheetTitle,color:theme.foreground,textAlign:"center"}}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} disabled={!dismissible}
          accessibilityState={{disabled:!dismissible}} onPress={requestClose} style={{position:"absolute",end:4,top:0,minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
          <Text accessible={false} style={{color:theme.foreground,fontSize:22}}>×</Text>
        </Pressable>
      </View>
      {threadList?<BottomSheetFlatList<SheetThreadRow> key={threadList.key} style={{flex:1}}
        data={threadList.rows} keyExtractor={threadKey} renderItem={renderThreadRow}
        ListHeaderComponent={<>{threadList.top}</>} ListFooterComponent={<>{threadList.bottom}</>}
        initialNumToRender={10} maxToRenderPerBatch={14} windowSize={9} removeClippedSubviews={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"none"} onScroll={onThreadScroll}
        contentContainerStyle={{paddingHorizontal:theme.spacing.xl,paddingTop:theme.spacing.sm,paddingBottom:theme.spacing.md}}/>
      :<BottomSheetScrollView style={{flex:1}} onScroll={onThreadScroll} scrollEventThrottle={onThreadScroll?48:undefined} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"none"}
        contentContainerStyle={{paddingHorizontal:theme.spacing.xl,paddingTop:theme.spacing.sm,paddingBottom:theme.spacing.md}}>
        {children}
      </BottomSheetScrollView>}
      {footer!=null?<View style={{backgroundColor:theme.surface,borderTopWidth:1,borderTopColor:theme.border,paddingHorizontal:theme.spacing.xl,paddingTop:theme.spacing.sm,paddingBottom:Math.max(insets.bottom,theme.spacing.sm)}}>{footer}</View>:null}
    </View> : <BottomSheetScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}>
      <View accessibilityViewIsModal onAccessibilityEscape={requestClose}
        style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.sm, paddingBottom: Math.max(insets.bottom, theme.spacing.xxl) + theme.spacing.sm, gap: theme.spacing.lg }}>
        <Text accessibilityRole="header" style={{ ...theme.type.sheetTitle, color: theme.foreground, fontFamily:"HoopCheckDisplay", fontWeight:"400" }}>{title}</Text>
        {children}
        <Pressable accessibilityRole="button" disabled={!dismissible} accessibilityState={{ disabled: !dismissible }} onPress={requestClose} style={({pressed})=>({ minHeight: theme.touch.prominent, justifyContent:"center", alignItems:"center", borderRadius:theme.radius.control, borderWidth:1, borderColor:theme.border, opacity: !dismissible ? .5 : pressed ? .75 : 1 })}><Text style={{ color: theme.accentText, fontWeight:"700" }}>{closeLabel}</Text></Pressable>
      </View>
    </BottomSheetScrollView>}
  </BottomSheetModal>;
}


