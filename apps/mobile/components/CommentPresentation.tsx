import { useState, type ReactNode } from "react";
import { Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { AppText } from "./AppText";
import { CommentTextInput } from "./CommentSheet";

export function CommentInlineText({author, body, style}: {author: string; body: string; style: StyleProp<TextStyle>}) {
  return <AppText style={style}><Text style={{fontWeight:"700"}}>{author}</Text>{body ? "  " : ""}{body}</AppText>;
}

export function CommentComposerPill({avatar, input, action, pillStyle}: {
  avatar: ReactNode; input: ReactNode; action: ReactNode; pillStyle: StyleProp<ViewStyle>;
}) {
  return <View style={{flexDirection:"row",alignItems:"flex-end",gap:8}}>
    {avatar}
    <View style={[{flex:1,minWidth:0,flexDirection:"row",alignItems:"flex-end"},pillStyle]}>
      <View style={{flex:1,minWidth:0}}>{input}</View>
      {action}
    </View>
  </View>;
}

export function CommentDraftInput({editable, label, placeholder, muted, value, onChangeText, style}: {
  editable: boolean; label: string; placeholder: string; muted: string;
  value: string; onChangeText: (value: string) => void; style: StyleProp<TextStyle>;
}) {
  const {fontScale}=useWindowDimensions();
  const [contentHeight,setContentHeight]=useState(44);
  const lineHeight=22;
  const limit=Math.ceil(20+lineHeight*4*Math.max(1,fontScale));
  return <CommentTextInput multiline editable={editable} accessibilityLabel={label}
    placeholder={placeholder} placeholderTextColor={muted} value={value} maxLength={1000}
    onChangeText={onChangeText} scrollEnabled={contentHeight>limit}
    onContentSizeChange={({nativeEvent})=>{
      const measured=Math.ceil(nativeEvent.contentSize.height);
      if(Number.isFinite(measured)&&measured>0)setContentHeight(measured);
    }}
    style={[style,{lineHeight,height:Math.max(44,Math.min(limit,contentHeight)),
      textAlignVertical:"top",paddingHorizontal:12,paddingVertical:10}]}/>;
}
