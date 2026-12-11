import { useEffect, useRef, useState } from 'react';

import { PANEL_LIMITS, type PanelId, type Preferences } from './platform/preferences';

export function usePreferences(
  initial: Preferences,
  onChange?: (preferences: Preferences) => void,
) {
  const [preferences, setPreferences] = useState(initial);
  const saved = useRef(initial);

  useEffect(() => {
    if (preferences.theme === 'system') delete document.documentElement.dataset['theme'];
    else document.documentElement.dataset['theme'] = preferences.theme;
  }, [preferences.theme]);

  // Delayed so dragging a panel edge does not write on every pointer move.
  useEffect(() => {
    if (saved.current === preferences) return;
    const timer = setTimeout(() => {
      saved.current = preferences;
      onChange?.(preferences);
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [preferences, onChange]);

  return {
    preferences,
    setTheme: (theme: Preferences['theme']) => {
      setPreferences((current) => ({ ...current, theme }));
    },
    togglePanel: (id: PanelId) => {
      setPreferences((current) => ({
        ...current,
        panels: { ...current.panels, [id]: !current.panels[id] },
      }));
    },
    resizePanel: (id: PanelId, size: number) => {
      const { min, max } = PANEL_LIMITS[id];
      const clamped = Math.round(Math.min(max, Math.max(min, size)));
      setPreferences((current) => ({
        ...current,
        sizes: { ...current.sizes, [id]: clamped },
      }));
    },
  };
}
