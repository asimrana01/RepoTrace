import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DataModeProvider } from './context/DataModeContext.jsx';
import App from './App.jsx';
import './styles.css';
import './dashboard.css';
import './screens.css';
import { Landing, Login } from './pages/Welcome.jsx';
import './welcome.css';

const path = location.pathname.replace(/\/+$/, '') || '/';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {path === '/' ? <Landing /> : path === '/login' ? <Login /> : (
      <DataModeProvider>
        <App />
      </DataModeProvider>
    )}
  </StrictMode>,
);
