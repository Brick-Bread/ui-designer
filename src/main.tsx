import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initBridge } from './importer/importer';

import { initProjects } from './projects';

initProjects().finally(() => {
  initBridge();
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
  );
});
