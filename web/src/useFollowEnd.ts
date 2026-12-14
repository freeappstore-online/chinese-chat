import { useEffect, useRef, useState } from 'react';

/** How near the end the page must be for new messages to keep it there. */
const NEAR_END_PX = 120;

/**
 * Keeps the newest words in view, above a composer of any height, unless something earlier is being
 * read. `content` is whatever makes the page longer when it changes.
 */
export function useFollowEnd(content: readonly unknown[]) {
  const composer = useRef<HTMLDivElement>(null);
  const [composerHeight, setComposerHeight] = useState(0);
  const atEnd = useRef(true);
  useEffect(() => {
    const observer = new ResizeObserver(() => setComposerHeight(composer.current?.offsetHeight ?? 0));
    observer.observe(composer.current!);
    const onScroll = () => {
      atEnd.current = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - NEAR_END_PX;
    };
    // Safari on a phone slides its keyboard over the page instead of making the page shorter.
    const view = window.visualViewport;
    const aboveKeyboard = () => {
      const covered = view && view.scale === 1 ? window.innerHeight - view.height - view.offsetTop : 0;
      composer.current!.style.bottom = `${Math.max(0, Math.round(covered))}px`;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    view?.addEventListener('resize', aboveKeyboard);
    view?.addEventListener('scroll', aboveKeyboard);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      view?.removeEventListener('resize', aboveKeyboard);
      view?.removeEventListener('scroll', aboveKeyboard);
    };
  }, []);
  useEffect(() => {
    if (atEnd.current) window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [...content, composerHeight]);

  return { composer, composerHeight, follow: () => { atEnd.current = true; } };
}
