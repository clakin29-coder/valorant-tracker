import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { App } from './App.js';
import { AssetsProvider } from './context/AssetsContext.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AssetsProvider>
      <App />
    </AssetsProvider>
  </StrictMode>,
);
