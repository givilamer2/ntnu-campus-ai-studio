import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// vite-plugin-pwa uses skipWaiting + clientsClaim for auto updates. Reload an
// already-controlled page once the new worker takes over, so the running tab
// does not keep serving the previous bundle after a deploy. First installs are
// left alone to avoid an unnecessary reload.
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  const authParams = new URLSearchParams(window.location.search);
  // A reload while the app is consuming a one-time OAuth/email code would
  // replay (and therefore invalidate) that code. Let the current page finish.
  const isAuthCallback = [
    'authCode',
    'authError',
    'verifyToken',
    'resetToken',
    'verified',
    'passwordReset',
  ].some((key) => authParams.has(key));
  let refreshed = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshed || isAuthCallback) return;
    refreshed = true;
    window.location.reload();
  });
}

createRoot(document.getElementById('root')!).render(<App />);
