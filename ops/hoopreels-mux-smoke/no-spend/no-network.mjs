// Synthetic gate. OS netns in hosted workflow; this also denies accidental global fetch.
Object.defineProperty(globalThis, 'fetch', {value:()=>{throw Error('Network forbidden in synthetic gate')},writable:false,configurable:false});
