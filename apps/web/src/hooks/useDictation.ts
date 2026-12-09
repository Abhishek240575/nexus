import { useCallback, useEffect, useRef, useState } from 'react';

// Speech-to-text using the browser's own recognizer (Chrome, Edge, Safari, Android Chrome). Where it is missing, `supported` is false and the UI hides the button.
// Note: the browser vendor's speech service handles the audio; Nexus never receives the recording, only the text you choose to post.
type Rec = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null };
const getCtor = (): (new () => Rec) | null => (typeof window === 'undefined' ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null);

const BCP47: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN', te: 'te-IN', bn: 'bn-IN', mr: 'mr-IN', gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', pa: 'pa-IN', ur: 'ur-IN',
  or: 'or-IN', ar: 'ar-SA', zh: 'zh-CN', ru: 'ru-RU', fa: 'fa-IR', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR', nl: 'nl-NL' };
export const speechLang = (code: string) => (code === 'auto' ? (typeof navigator !== 'undefined' && navigator.language) || 'en-IN' : BCP47[code] || code);

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser settings to dictate.',
  'service-not-allowed': 'Microphone access is blocked. Allow it in your browser settings to dictate.',
  'no-speech': 'I did not hear anything. Try again closer to the microphone.',
  'audio-capture': 'No microphone was found.',
  'network': 'Speech recognition needs an internet connection.',
  'language-not-supported': 'Your browser cannot dictate in this language. Choose another posting language or type instead.',
};

export function useDictation(lang: string, onFinalText: (text: string) => void) {
  const Ctor = getCtor(); const rec = useRef<Rec | null>(null); const cb = useRef(onFinalText); cb.current = onFinalText;
  const [listening, setListening] = useState(false); const [interim, setInterim] = useState(''); const [error, setError] = useState('');

  const stop = useCallback(() => { try { rec.current?.stop(); } catch { /* already stopped */ } }, []);
  const start = useCallback(() => {
    if (!Ctor || rec.current) return;
    setError(''); setInterim('');
    const r = new Ctor(); r.lang = speechLang(lang); r.continuous = true; r.interimResults = true;
    r.onresult = (e: any) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = String(e.results[i][0]?.transcript ?? '');
        if (e.results[i].isFinal) { const clean = t.trim(); if (clean) cb.current(clean); } else live += t;
      }
      setInterim(live);
    };
    r.onerror = (e: any) => setError(ERRORS[e?.error] ?? 'Dictation stopped unexpectedly. Please try again.');
    r.onend = () => { rec.current = null; setListening(false); setInterim(''); };
    rec.current = r;
    try { r.start(); setListening(true); } catch { rec.current = null; setError('Could not start dictation. Please try again.'); }
  }, [Ctor, lang]);

  useEffect(() => () => { try { rec.current?.abort(); } catch { /* ignore */ } rec.current = null; }, []);
  return { supported: !!Ctor, listening, interim, error, start, stop };
}
