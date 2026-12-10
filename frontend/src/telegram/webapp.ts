interface TelegramWebApp {
  initData: string;
  colorScheme: 'light' | 'dark';
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openLink?: (url: string) => void;
  openTelegramLink?: (url: string) => void;
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

export function getInitData(): string {
  return getTelegramWebApp()?.initData ?? '';
}

export function isInsideTelegram(): boolean {
  return Boolean(getInitData());
}

export function getInitialColorScheme(): 'light' | 'dark' {
  const tg = getTelegramWebApp();
  if (tg?.colorScheme === 'dark' || tg?.colorScheme === 'light') {
    return tg.colorScheme;
  }
  if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function initTelegramApp(theme: 'light' | 'dark') {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    syncTelegramChrome(theme);
  } catch {
    // Ignore outside Telegram
  }
}

export function syncTelegramChrome(theme: 'light' | 'dark') {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    const bg = theme === 'dark' ? '#0E1316' : '#F4F7F9';
    tg.setHeaderColor?.(bg);
    tg.setBackgroundColor?.(bg);
  } catch {
    // Ignore unsupported older Telegram clients
  }
}

export function haptic(type: 'light' | 'success' | 'error' | 'select' = 'light') {
  const hf = getTelegramWebApp()?.HapticFeedback;
  if (!hf) return;
  try {
    if (type === 'select') hf.selectionChanged();
    else if (type === 'success' || type === 'error') hf.notificationOccurred(type);
    else hf.impactOccurred('light');
  } catch {
    // No-op
  }
}

export function openExternal(url: string) {
  const tg = getTelegramWebApp();
  if (tg?.openLink) {
    tg.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function openTelegramUser(username: string) {
  const clean = username.replace(/^@/, '');
  const url = `https://t.me/${clean}`;
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function setVerticalSwipesEnabled(enabled: boolean) {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    if (enabled) tg.enableVerticalSwipes?.();
    else tg.disableVerticalSwipes?.();
  } catch {
    // Ignore on unsupported Telegram versions
  }
}
