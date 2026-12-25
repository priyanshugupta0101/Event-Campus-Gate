import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { InteractiveCanvasBg } from './components/common/InteractiveCanvasBg.tsx';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <InteractiveCanvasBg eventName="E-Summit 2027" />
    <div className="relative z-10">
      <App />
    </div>
  </ErrorBoundary>
);
