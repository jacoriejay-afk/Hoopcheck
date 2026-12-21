import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import type { ReactNode } from "react";
import { FlatList, Modal, Platform, Pressable, ScrollView, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandHeading } from "./BrandHeading";
import { AppText as Text } from "./AppText";
import { Sheet, type SheetThreadList, type SheetThreadRow } from "./Sheet";
import { useEntryTheme } from "../src/theme";

export const CommentTextInput = Platform.OS === "web" ? TextInput : BottomSheetTextInput;
export function CommentSheet({open,title,closeLabel,onClose,children,thread=false,footer,onThreadScroll,threadList}:{open:boolean;title:string;closeLabel:string;onClose:()=>void;children:ReactNode;thread?:boolean;footer?:ReactNode;threadList?:SheetThreadList;onThreadScroll?:(event:NativeSyntheticEvent<NativeScrollEvent>)=>void}) {
  const theme=useEntryTheme();
  if(Platform.OS!=="web")return <Sheet presentation={thread?"comments":"default"} footer={footer} threadList={thread?threadList:undefined} onThreadScroll={thread?onThreadScroll:undefined} open={open} title={title} closeLabel={closeLabel} onClose={onClose}>{children}</Sheet>;
  // React Native Web does not expose the Gorhom keyboard and scroll refs.
  return <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
    <View style={{flex:1,justifyContent:"flex-end",backgroundColor:"rgba(0,0,0,.48)"}}>
      <SafeAreaView edges={["bottom","left","right"]} accessibilityViewIsModal style={{height:thread?"75%":undefined,maxHeight:thread?"75%":"80%",flexShrink:1,backgroundColor:theme.surface,borderTopLeftRadius:24,borderTopRightRadius:24}}>
        {thread?<View accessible={false} style={{width:32,height:4,borderRadius:2,backgroundColor:theme.muted,alignSelf:"center",marginTop:8}}/>:null}
        <View style={thread ? {minHeight:44,justifyContent:"center",alignItems:"center",paddingHorizontal:50} : {flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,paddingHorizontal:16,paddingVertical:8}}>
          <BrandHeading accessibilityRole="header" accessibilityLabel={title}>{title}</BrandHeading>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={thread?{position:"absolute",end:4,minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}:{minWidth:44,minHeight:44,paddingHorizontal:8,justifyContent:"center"}}>
            <Text style={{color:theme.accentText,fontWeight:"700"}}>{thread?"×":closeLabel}</Text>
          </Pressable>
        </View>
        {thread&&threadList?<FlatList<SheetThreadRow> key={threadList.key} style={{flex:1}} data={threadList.rows}
          keyExtractor={item=>item.id} renderItem={({item})=><View style={{paddingBottom:12}}>{item.render()}</View>}
          ListHeaderComponent={<>{threadList.top}</>} ListFooterComponent={<>{threadList.bottom}</>}
          initialNumToRender={10} maxToRenderPerBatch={14} windowSize={9} removeClippedSubviews={false}
          keyboardShouldPersistTaps="handled" onScroll={onThreadScroll} scrollEventThrottle={onThreadScroll?48:undefined}
          contentContainerStyle={{padding:16}}/>
        :<ScrollView onScroll={thread?onThreadScroll:undefined} scrollEventThrottle={thread&&onThreadScroll?48:undefined} keyboardShouldPersistTaps="handled" style={thread?{flex:1}:{flexGrow:0,flexShrink:1}} contentContainerStyle={{padding:16}}>{children}</ScrollView>}
        {thread&&footer!=null?<View style={{paddingHorizontal:16,paddingVertical:8,borderTopWidth:1,borderTopColor:theme.border}}>{footer}</View>:null}
      </SafeAreaView>
    </View>
  </Modal>;
}

