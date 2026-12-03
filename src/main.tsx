import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from './router'
import './styles/global.css'
import App from './App.tsx'
import './sidebar-toggle';
import { installDatePickerClick } from './lib/datePickerClick';
import { initTheme } from './lib/theme';

installDatePickerClick();
initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
