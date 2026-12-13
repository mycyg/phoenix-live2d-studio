import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { I18nProvider } from './i18n/translations';
import { PasscodeGate, isGalleryUnlocked } from './components/PasscodeGate';

const PhoenixStage = lazy(() => import('./phoenix/PhoenixStage'));

function RootShell() {
  const [in3D, setIn3D] = useState(() => window.location.hash === '#3d');
  useEffect(() => {
    const change = () => setIn3D(window.location.hash === '#3d');
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const [unlocked, setUnlocked] = useState<boolean>(() => isGalleryUnlocked());
  if (!unlocked) {
    return <PasscodeGate onUnlock={() => setUnlocked(true)} />;
  }
  if (in3D) {
    return (
      <Suspense fallback={<main className="grid h-full place-items-center"><a href="#2d">← Live2D</a></main>}>
        <PhoenixStage />
      </Suspense>
    );
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <RootShell />
    </I18nProvider>
  </StrictMode>
);
