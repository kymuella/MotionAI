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
    speak(text: string) {
      stop();
      if (!text.trim()) return;
      const next = utterance(text);
      current = next;
      next.lang = 'en-CA';
      next.rate = 1;
      next.onstart = () => { if (current === next) speaking(true); };
      next.onend = () => { if (current === next) { current = undefined; speaking(false); } };
      next.onerror = () => { if (current === next) { current = undefined; speaking(false); failed(); } };
      try { speech.speak(next); } catch { current = undefined; speaking(false); failed(); }
    }
  };
}
