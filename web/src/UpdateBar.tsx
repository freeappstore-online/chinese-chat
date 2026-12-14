import { useEffect, useState } from 'react';
import { pwa } from './pwa';

// Until something is pressed there is nothing to interrupt.
let touched = false;
for (const event of ['pointerdown', 'keydown']) window.addEventListener(event, () => { touched = true; }, { once: true, capture: true });

/** Starts the waiting version and reloads into it. False when something, such as listening, must finish first. */
function update(waiting: ServiceWorker): boolean {
  if (!pwa.activate()) return false;
  waiting.addEventListener('statechange', () => { if (waiting.state === 'activated') pwa.reload(); });
  return true;
}

/**
 * Brings in a new version: by itself when the app has only just been opened, otherwise when asked.
 * The SDK's own notice is at the end of the page, behind the composer.
 */
export function UpdateBar() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let registration: ServiceWorkerRegistration | undefined;
    const check = () => {
      const worker = registration?.waiting;
      if (worker && (touched || !update(worker))) setWaiting(worker);
    };
    const watch = () => registration?.installing?.addEventListener('statechange', check);
    void pwa.ready.then(() => navigator.serviceWorker?.getRegistration()).then((found) => {
      registration = found;
      registration?.addEventListener('updatefound', watch);
      watch();
      check();
    });
    return () => registration?.removeEventListener('updatefound', watch);
  }, []);

  if (!waiting) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-[calc(49px+env(safe-area-inset-top))] z-20 flex items-center justify-center gap-3 bg-accent-soft px-3 py-1">
      <span>{blocked ? 'Stop listening first, then update.' : 'A new version is ready.'}</span>
      <button type="button" onClick={() => setBlocked(!update(waiting))} className="min-h-11 rounded-full bg-accent px-4 font-bold text-paper">Update</button>
    </div>
  );
}
