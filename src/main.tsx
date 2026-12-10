import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { I18nProvider } from './i18n/translations';
import { PasscodeGate, isGalleryUnlocked } from './components/PasscodeGate';

function RootShell() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isGalleryUnlocked());
  if (!unlocked) {
    return <PasscodeGate onUnlock={() => setUnlocked(true)} />;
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
