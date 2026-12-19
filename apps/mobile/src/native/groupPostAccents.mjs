export const groupPostAccents=Object.freeze([
 Object.freeze({emoji:"🏀",label:"Add basketball emoji"}),
 Object.freeze({emoji:"🔥",label:"Add fire emoji"}),
 Object.freeze({emoji:"🙌",label:"Add celebration emoji"}),
]);

// Plain UTF-16 text, exactly the existing input limit. Never add markup,
// external assets, a moderation verdict, or alter previously typed content.
export function appendGroupPostAccent(draft,emoji) {
 if(typeof draft!=="string"||!groupPostAccents.some(item=>item.emoji===emoji))return draft;
 const next=draft+(draft&&!/\s$/.test(draft)?" ":"")+emoji;
 return next.length<=1200?next:draft;
}

export const groupPostMarkers=Object.freeze([
 Object.freeze({id:"bullet",label:"Add a bullet",glyph:"•",text:"• "}),
 Object.freeze({id:"divider",label:"Add a section divider",glyph:"—",text:"—\n"}),
]);
// Insert editable plain text, with no new formatting interpretation or payload.
export function appendGroupPostMarker(draft,id){
 if(typeof draft!=="string"||!draft.trim())return draft;
 const marker=groupPostMarkers.find(item=>item.id===id);
 if(!marker||draft.endsWith(marker.text))return draft;
 const next=draft+(draft.endsWith("\n")?"":"\n")+marker.text;
 return next.length<=1200?next:draft;
}
