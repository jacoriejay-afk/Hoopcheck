import { FlashList, type FlashListRef, type FlashListProps } from "@shopify/flash-list";
import { type ReactNode, type Ref, useImperativeHandle, useRef } from "react";
import { Platform, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps, type ViewStyle } from "react-native";

export type ConversationListHandle={scrollToEnd(animated:boolean):void;scrollToKey(key:string,animated:boolean):void};
type Props<T>={
 listRef?:Ref<ConversationListHandle>;
 rows:readonly T[];
 rowKey:(row:T)=>string;
 renderRow:(row:T, measuring:boolean)=>ReactNode;
 itemType?:(row:T)=>string;
 header:ReactNode;
 footer?:ReactNode;
 style?:ViewStyle;
 contentStyle?:ViewStyle;
 startAtLatest?:boolean;
 followLatest?:boolean;
 spacing?:number;
 testID?:string;
 accessibilityLabel?:string;
 keyboardDismissMode?:ScrollViewProps["keyboardDismissMode"];
 refreshControl?:ScrollViewProps["refreshControl"];
 onScroll?:(event:NativeSyntheticEvent<NativeScrollEvent>)=>void;
 onWebContentChange?:()=>void;
};

// Single scroll owner. Official FlashList 2.0.2 for native Expo SDK 54; Expo
// Web retains the existing ScrollView interactions and baseline CSS/wrapping.
export function ConversationList<T>({listRef,rows,rowKey,renderRow,itemType,header,footer,style,contentStyle,spacing=0,startAtLatest=false,followLatest=true,testID,accessibilityLabel,keyboardDismissMode,refreshControl,onScroll,onWebContentChange}:Props<T>){
 const flash=useRef<FlashListRef<T>>(null),web=useRef<ScrollView>(null),webContent=useRef<View>(null),webRows=useRef(new Map<string,View>());
 const webY=useRef(0),webPrevious=useRef<{first:string|undefined;height:number}>({first:undefined,height:0});
 useImperativeHandle(listRef,()=>({
  scrollToEnd(animated){if(Platform.OS==="web")web.current?.scrollToEnd({animated});else flash.current?.scrollToEnd({animated});},
  scrollToKey(key,animated){
   const index=rows.findIndex(row=>rowKey(row)===key);
   if(index<0)return;
   if(Platform.OS==="web"){
    const row=webRows.current.get(key),content=webContent.current;
    if(row&&content)row.measureLayout(content,(_x,y)=>web.current?.scrollTo({y:Math.max(0,y),animated}));
   }else void flash.current?.scrollToIndex({index,animated,viewPosition:0.12}).catch(()=>undefined);
  }
 }),[rows,rowKey]);
 const children=(item:T,measurement:boolean)=><View style={{paddingBottom:spacing}}>{renderRow(item,measurement)}</View>;
 if(Platform.OS==="web")return <ScrollView ref={web} testID={testID} accessibilityLabel={accessibilityLabel} style={style} contentContainerStyle={contentStyle}
   keyboardDismissMode={keyboardDismissMode} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}
   scrollEventThrottle={64} onScroll={event=>{webY.current=event.nativeEvent.contentOffset.y;onScroll?.(event);}}
   onContentSizeChange={(_width,height)=>{
    const previous=webPrevious.current,first=rows[0]?rowKey(rows[0]):undefined;
    webPrevious.current={first,height};
    const prepended=previous.first&&first!==previous.first&&rows.some(row=>rowKey(row)===previous.first);
    if(startAtLatest&&prepended&&height>previous.height&&web.current){
     web.current.scrollTo({y:webY.current+height-previous.height,animated:false});
     return;
    }
    onWebContentChange?.();
   }}>
   <View ref={webContent} collapsable={false}>
    {header}{rows.map(item=><View key={rowKey(item)} collapsable={false} ref={instance=>{const key=rowKey(item);if(instance)webRows.current.set(key,instance);else webRows.current.delete(key);}}>{children(item,false)}</View>)}{footer}
   </View>
 </ScrollView>;
 return <FlashList ref={flash} testID={testID} accessibilityLabel={accessibilityLabel} style={style} data={rows} keyExtractor={rowKey} getItemType={itemType}
   // Use stable IDs + observed size, not estimates. Disable pooled private
   // state so offscreen media/dialog content unmounts rather than resurfacing.
   maxItemsInRecyclePool={0}
   maintainVisibleContentPosition={{disabled:false,startRenderingFromBottom:startAtLatest,
     ...(startAtLatest&&followLatest?{autoscrollToBottomThreshold:0.12,animateAutoScrollToBottom:false}:{})}}
   ListHeaderComponent={<>{header}</>} ListFooterComponent={<>{footer}</>}
   renderItem={({item,target}:Parameters<NonNullable<FlashListProps<T>["renderItem"]>>[0])=>children(item,target!=="Cell")}
   keyboardDismissMode={keyboardDismissMode} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}
   scrollEventThrottle={64} onScroll={onScroll} contentContainerStyle={contentStyle}/>;
}
