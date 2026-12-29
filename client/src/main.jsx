import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DataModeProvider } from './context/DataModeContext.jsx';
import App from './App.jsx';
import './styles.css';
import './dashboard.css';
import './screens.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <DataModeProvider>
      <App />
    </DataModeProvider>
  </StrictMode>,
);
