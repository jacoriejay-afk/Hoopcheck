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
