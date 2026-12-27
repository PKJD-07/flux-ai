// The public landing page. It is its own small bundle, so keep app code out of it.
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/space-grotesk';
import '../styles/globals.css';
import './landing.css';
import { LandingPage } from './LandingPage';

// A free server sleeps when unused. Start waking it now; nothing here needs the answer.
fetch(`${import.meta.env.VITE_API_BASE || '/api/v1'}/health`, { mode: 'no-cors' }).catch(() => {});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LandingPage />
  </React.StrictMode>,
);
