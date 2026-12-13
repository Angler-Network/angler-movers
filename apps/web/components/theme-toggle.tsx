'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Where the pick is kept, and the attribute the light theme hangs on. */
export const THEME_KEY = 'angler-movers.theme';
const LIGHT = 'angler-navy';

/** Set before the first paint, so a reader who picked light never sees the dark page flash. */
export const THEME_SCRIPT = `try{if(localStorage.getItem('${THEME_KEY}')==='${LIGHT}')document.documentElement.dataset.theme='${LIGHT}'}catch(e){}`;

/** Dark (midnight) unless the reader picks light; the pick stays in this browser. */
export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.dataset.theme === LIGHT), []);
  const toggle = () => {
    const next = !light;
    setLight(next);
    if (next) document.documentElement.dataset.theme = LIGHT;
    else delete document.documentElement.dataset.theme;
    try {
      if (next) localStorage.setItem(THEME_KEY, LIGHT);
      else localStorage.removeItem(THEME_KEY);
    } catch {
      // A browser that keeps nothing still switches for this visit.
    }
  };
  const Icon = light ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={light ? 'Use the dark theme' : 'Use the light theme'}
      title={light ? 'Dark theme' : 'Light theme'}
      className="inline-flex size-11 items-center justify-center rounded-xl text-app-muted transition-colors hover:bg-app-card/60 hover:text-app-ink sm:size-9"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
