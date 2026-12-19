import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles.css';
import { App } from './ui/App';
import { installIosGuards } from './ui/iosGuards';

installIosGuards();

if (new URLSearchParams(location.search).has('test')) {
  void import('./testHooks').then((m) => ((window as unknown as { __pianoLib: unknown }).__pianoLib = m.pianoLib));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
