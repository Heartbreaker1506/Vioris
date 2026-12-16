import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import App from './App';
import './index.css';

// Load taste-skill runtime modules relatively so subpath hosting (/Vioris/) & Capacitor both resolve cleanly
const tasteScript = document.createElement('script');
tasteScript.type = 'module';
tasteScript.src = './assets/taste-bridge.js';
document.head.appendChild(tasteScript);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

const isProd = Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD);
const isNativeCapacitor = Boolean(
  (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
);
if ('serviceWorker' in navigator && isProd && !isNativeCapacitor) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal in Capacitor native shell or sandboxed contexts
    });
  });
}
