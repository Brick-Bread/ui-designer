import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initBridge } from './importer/importer';
import { initProjects, loadDesign } from './projects';
import { ViewPage } from './components/ViewPage';

const root = createRoot(document.getElementById('root')!);
const view = location.hash.match(/^#view=([\w-]+)$/);

if (view) {
  // Full-size preview of a single project in its own tab
  root.render(<ViewPage load={() => loadDesign(view[1])} />);
} else {
  initProjects().finally(() => {
    initBridge();
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
