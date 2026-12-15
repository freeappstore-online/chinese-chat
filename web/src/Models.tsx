import { useEffect, useState } from 'react';
import { speech } from './hear';
import { local } from './local';
import { type ModelState, phone } from './on-device';
import { supported } from './quick';
import { betterVoice } from './say';
import { small } from './small';

type Model = { load: () => Promise<void>; stored: () => Promise<boolean>; remove: () => Promise<void>; unavailable?: string; use: () => ModelState };

const MODELS: { model: Model; name: string; size: string; what: string }[] = [
  // Only where the browser has no translator of its own.
  ...(supported ? [] : [{ model: small, name: 'Translator', size: '226 MB', what: 'Translates for free, on this device, when OpenAI is not chosen.' }]),
  { model: speech, name: 'Speech recognition', size: '240 MB', what: 'Hears Mandarin when the microphone is on and translation is free.' },
  { model: betterVoice, name: 'Better voice', size: '127 MB', what: 'Reads Chinese aloud when Voice is set to the better one.' },
  // Too big for a phone, so not listed there.
  ...(phone ? [] : [{ model: local, name: 'Better translator', size: '1.1 GB', what: 'Refines each translation when it is chosen above. Computers only.' }]),
];

/** The models that run on this device, in Settings: what each is, whether it is here, and getting or removing it. */
export function Models() {
  const [all, setAll] = useState(false);
  // One at a time: starting them together is more than a phone can hold.
  const downloadAll = async () => {
    setAll(true);
    for (const { model } of MODELS) if (!model.unavailable) await model.load().catch(() => {});
    setAll(false);
  };
  return (
    <section aria-labelledby="models-heading" className="mb-4 rounded border border-line bg-panel p-5">
      <h2 id="models-heading" className="mb-1 text-[0.9rem] font-bold text-ink">Models on this device</h2>
      <p className="mb-4 text-sm text-muted">Downloaded once and kept, so they also work offline. What they hear and read stays on this device.</p>
      <ul className="mb-4 flex flex-col gap-4">
        {MODELS.map((m) => <Row key={m.name} {...m} />)}
      </ul>
      <button type="button" disabled={all} onClick={() => void downloadAll()} className="min-h-11 w-full rounded border border-line font-semibold disabled:opacity-40">
        {all ? 'Downloading…' : 'Download all'}
      </button>
    </section>
  );
}

function Row({ model, name, size, what }: { model: Model; name: string; size: string; what: string }) {
  const state = model.use();
  const [stored, setStored] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    model.stored().then((found) => { if (live) setStored(found); }, () => {});
    return () => { live = false; };
  }, [model, state.status]); // not on every percent of a download

  const status = state.status === 'loading' ? (state.percent < 100 ? `Downloading: ${state.percent}%` : 'Starting…')
    : state.status === 'ready' ? 'Ready'
      : state.status === 'failed' ? state.message
        : stored ? 'Downloaded' : 'Not downloaded';
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-ink">{name}</span>
        <span className="shrink-0 text-sm text-muted">{size}</span>
      </div>
      <p className="text-sm text-muted">{what}</p>
      <p role="status" className={`text-sm ${state.status === 'failed' ? 'text-ink' : 'text-muted'}`}>{status}</p>
      {state.status === 'loading' && <progress max={100} value={state.percent} aria-label={`${name} download`} className="w-full accent-accent" />}
      <div className="flex gap-2">
        {!model.unavailable && state.status !== 'loading' && state.status !== 'ready' && (
          <button type="button" onClick={() => void model.load().catch(() => {})} className="min-h-11 rounded-full bg-accent px-4 text-sm font-bold text-paper">
            {!stored ? 'Download' : state.status === 'failed' ? 'Try again' : 'Start'}
          </button>
        )}
        {(stored || state.status === 'ready' || state.status === 'loading') && (
          <button type="button" onClick={() => void model.remove().then(() => setStored(false), () => {})} className="min-h-11 rounded-full border border-line px-4 text-sm font-semibold">
            {state.status === 'loading' ? 'Stop and remove' : 'Remove'}
          </button>
        )}
      </div>
    </li>
  );
}
