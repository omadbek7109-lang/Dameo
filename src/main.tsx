import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { initTelegram, startJoinCode } from './services/telegram.ts';
import { AuthProvider } from './auth/AuthProvider.tsx';
import { CosmeticsProvider } from './cosmetics/CosmeticsProvider.tsx';
import { FramesProvider } from './cosmetics/FramesProvider.tsx';
import { AuthDialogProvider } from './components/AuthDialog.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { I18nProvider } from './i18n/index.tsx';
import { SettingsProvider } from './settings/SettingsProvider.tsx';
import { ThemeProvider } from './theme/ThemeProvider.tsx';
import { isIceFire, isWinter } from './services/season.ts';
import { startBoxCode, startMyBox } from './services/newYearBox.ts';
import { startRecap } from './services/yearRecap.ts';

// Long press on a link or picture: no browser/Telegram context menu (it would show the site URL). Text fields keep theirs.
document.addEventListener('contextmenu', (e) => {
  const el = e.target as Element | null;
  if (el?.closest?.('a, img, button, [role="link"], [role="button"]') && !el.closest('input, textarea, [contenteditable="true"]')) e.preventDefault();
});

class CrashGuard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    (window as any).__dameoCrashed = true;
    (window as any).__dameoBootError?.(`${error.name}: ${error.message}`);
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}

// Telegram launches with "#tgWebAppData=..."; the SDK has already read it, so start the router at the home page.
if (/^#tgWebApp/.test(window.location.hash)) history.replaceState(null, '', window.location.pathname + window.location.search + '#/');
{
  const join = startJoinCode();
  if (join) history.replaceState(null, '', window.location.pathname + window.location.search + `#/play?mode=friends&join=${join}`);
  // a friend's New Year box link opened as startapp=quti_CODE: straight to the writing page
  const box = startBoxCode();
  if (box) history.replaceState(null, '', `${window.location.pathname}#/quti?to=${box}`);
  else if (startMyBox()) history.replaceState(null, '', `${window.location.pathname}#/quti`);
  else if (startRecap()) history.replaceState(null, '', `${window.location.pathname}#/yil`);
}
// Winter Season 02 look (1 Dec – 10 Jan) — set before Telegram's colours are chosen
document.documentElement.classList.toggle('theme-winter', isWinter());
document.documentElement.classList.toggle('theme-s3', isIceFire());
// winter header is see-through over the page art: once the page scrolls, give it a frosted backing so content never runs under the logo/buttons
{
  let on = false;
  const sync = () => {
    const next = window.scrollY > 6;
    if (next !== on) document.documentElement.classList.toggle('is-scrolled', (on = next));
  };
  window.addEventListener('scroll', sync, { passive: true });
  sync();
}
initTelegram(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashGuard>
    <ThemeProvider>
      <I18nProvider>
        <SettingsProvider>
          <ToastProvider>
            <AuthProvider>
              <CosmeticsProvider>
                <FramesProvider>
                  <AuthDialogProvider>
                    <App />
                  </AuthDialogProvider>
                </FramesProvider>
              </CosmeticsProvider>
            </AuthProvider>
          </ToastProvider>
        </SettingsProvider>
      </I18nProvider>
    </ThemeProvider>
    </CrashGuard>
  </StrictMode>,
);
