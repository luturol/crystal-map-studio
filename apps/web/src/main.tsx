import '@crystal-map-studio/ui/styles.css';
import './app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { loadPreferences, savePreferences } from './platform/preferences';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

// Loaded before the first render so the saved theme and layout do not flash in.
const preferences = await loadPreferences();

createRoot(container).render(
  <StrictMode>
    <App
      initialPreferences={preferences}
      onPreferencesChange={(next) => void savePreferences(next)}
    />
  </StrictMode>,
);
