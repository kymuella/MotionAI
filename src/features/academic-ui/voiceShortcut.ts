import {cleanVoiceTranscript} from '../../../shared/voiceTranscript';
type ShortcutEvent=Pick<KeyboardEvent,'key'|'ctrlKey'|'shiftKey'|'altKey'|'metaKey'|'repeat'|'isComposing'>;
export function isVoiceOSShortcut(event:ShortcutEvent){
 return (event.key==='Control'||event.key==='Shift')&&event.ctrlKey&&event.shiftKey&&!event.altKey&&!event.metaKey&&!event.repeat&&!event.isComposing;
}

// VoiceOS pastes after key release, sometimes with a transcription delay.
// Consume one settled, nonempty command per dictation; never submit on empty keyup.
export function createDictationAutoSend(send:(text:string)=>boolean,quietMs=600,expiryMs=20000){
 let armed=false,released=false,text='';
 let quiet:ReturnType<typeof setTimeout>|undefined,expiry:ReturnType<typeof setTimeout>|undefined;
 function cancel(){armed=false;released=false;text='';clearTimeout(quiet);clearTimeout(expiry);}
 function attempt(){if(!armed||!released||!text)return;if(send(text))cancel();else quiet=setTimeout(attempt,200);}
 function settle(){clearTimeout(quiet);if(armed&&released&&text)quiet=setTimeout(attempt,quietMs);}
 return {
  arm(){cancel();armed=true;},
  release(){if(!armed||released)return;released=true;expiry=setTimeout(cancel,expiryMs);settle();},
  update(value:string){if(!armed)return;text=cleanVoiceTranscript(value);settle();},
  cancel
 };
}
