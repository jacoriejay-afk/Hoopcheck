export const groupPostAccents: readonly Readonly<{emoji:string;label:string}>[];
export function appendGroupPostAccent(draft:string,emoji:string):string;
export const groupPostMarkers: readonly Readonly<{id:"bullet"|"divider";label:string;glyph:string;text:string}>[];
export function appendGroupPostMarker(draft:string,id:string):string;
