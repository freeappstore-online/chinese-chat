export const canSpeak = 'speechSynthesis' in window;

/** Reads Chinese aloud with the device's own voice. `onDone` also runs when it is interrupted. */
export function say(zh: string, onDone: () => void): void {
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(zh);
  utterance.lang = 'zh-CN';
  utterance.rate = 0.9;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'zh-CN');
  if (voice) utterance.voice = voice;
  utterance.onend = utterance.onerror = onDone;
  speechSynthesis.speak(utterance);
}
