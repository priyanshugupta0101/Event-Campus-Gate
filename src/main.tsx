import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
    <Analytics />
  </ErrorBoundary>
);
