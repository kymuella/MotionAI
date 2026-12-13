type ShortcutEvent=Pick<KeyboardEvent,'key'|'ctrlKey'|'shiftKey'|'altKey'|'metaKey'|'repeat'|'isComposing'>;
export function isVoiceOSShortcut(event:ShortcutEvent){
 return (event.key==='Control'||event.key==='Shift')&&event.ctrlKey&&event.shiftKey&&!event.altKey&&!event.metaKey&&!event.repeat&&!event.isComposing;
}
