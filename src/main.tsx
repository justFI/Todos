import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

try {
  // Lets the homepage at "/" show a "continue" CTA for people who already use the tool.
  localStorage.setItem('unlost:returning', '1');
} catch {
  /* storage unavailable (private mode) — homepage just shows the default CTA */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
