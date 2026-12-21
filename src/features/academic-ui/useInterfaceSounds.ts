import {useEffect,useRef,useState} from 'react';

// Quiet, locally synthesized feedback. No audio files, network or microphone access.
export function useInterfaceSounds(){
 const [enabled,setEnabled]=useState(()=>{try{return localStorage.getItem('motion-sounds')!=='off';}catch{return true;}});
 const audio=useRef<AudioContext|null>(null);
 useEffect(()=>()=>{void audio.current?.close();},[]);
 useEffect(()=>{
  try{localStorage.setItem('motion-sounds',enabled?'on':'off');}catch{}
  if(!enabled)return;
  let last=0;
  const play=(kind:'click'|'mic'|'saved',unlock=false)=>{
   if(Date.now()-last<70||window.speechSynthesis?.speaking)return;
   if(kind!=='mic'&&document.querySelector('.sound-wave.active'))return;
   try{
    if(!audio.current){if(!unlock)return;audio.current=new AudioContext();}
    const ctx=audio.current;if(ctx.state==='suspended'){if(!unlock)return;void ctx.resume();}
    last=Date.now();
    const notes=kind==='click'?[660]:kind==='mic'?[523.25,783.99]:[659.25,880];
    notes.forEach((frequency,i)=>{
     const oscillator=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime+i*.055;
     oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,at);
     oscillator.frequency.exponentialRampToValueAtTime(frequency*.8,at+.055);
     gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(kind==='click'?.025:.035,at+.005);gain.gain.exponentialRampToValueAtTime(.0001,at+.075);
     oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(at);oscillator.stop(at+.085);oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    });
   }catch{/* Audio feedback is optional; never block an interaction. */}
  };
  const click=(e:MouseEvent)=>{
   if(!e.isTrusted||!(e.target instanceof Element))return;
   const button=e.target.closest<HTMLButtonElement>('button');
   if(!button||button.disabled||button.dataset.sound==='off')return;
   play(button.matches('.floating-mic')||/recording|voiceos|microphone/i.test(button.textContent+' '+button.getAttribute('aria-label'))?'mic':'click',true);
  };
  let shortcut=false;
  const down=(e:KeyboardEvent)=>{if(e.repeat||shortcut||!e.ctrlKey||!(e.shiftKey||e.altKey))return;shortcut=true;play('mic',true);};
  const up=(e:KeyboardEvent)=>{if(!e.ctrlKey||(!e.shiftKey&&!e.altKey))shortcut=false;};
  const blur=()=>{shortcut=false;};const saved=()=>play('saved');
  document.addEventListener('click',click,true);window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);window.addEventListener('motion:saved',saved);
  return()=>{document.removeEventListener('click',click,true);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);window.removeEventListener('motion:saved',saved);};
 },[enabled]);
 return {enabled,setEnabled,toggle:()=>setEnabled(value=>!value)};
}
