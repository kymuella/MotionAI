// Browser narration only; this does not use or impersonate VoiceOS audio.
export function createReplyNarrator(
  speech: Pick<SpeechSynthesis, 'speak' | 'cancel'>,
  utterance: (text: string) => SpeechSynthesisUtterance,
  speaking: (value: boolean) => void,
  failed: () => void
) {
  let current: SpeechSynthesisUtterance | undefined;
  function stop() {
    if (current) current.onstart = current.onend = current.onerror = null;
    current = undefined;
    speech.cancel();
    speaking(false);
  }
  return {
    stop,
    speak(text: string, voice?:SpeechSynthesisVoice, rate=0.96) {
      stop();
      if (!text.trim()) return;
      const next = utterance(text.replace(/\*\*|__|`/g,'').replace(/\b(\d+)\s*min\b/g,'$1 minutes').replace(/\n+/g,'. ').replace(/\.\s*\./g,'.'));
      current = next;
      next.lang = voice?.lang||'en-CA';
      if(voice)next.voice=voice;
      next.rate = rate;
      next.onstart = () => { if (current === next) speaking(true); };
      next.onend = () => { if (current === next) { current = undefined; speaking(false); } };
      next.onerror = () => { if (current === next) { current = undefined; speaking(false); failed(); } };
      try { speech.speak(next); } catch { current = undefined; speaking(false); failed(); }
    }
  };
}
