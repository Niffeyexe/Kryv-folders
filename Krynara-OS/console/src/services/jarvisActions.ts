export type JarvisAction = {
  action: 'set_theme' | 'open_window' | 'close_window' | 'navigate_browser'
    | 'system_status' | 'set_volume' | 'set_wallpaper'
    | 'youtube_search' | 'youtube_play' | 'youtube_summarize';
  target: string;
  value: string;
};

type Theme = 'original' | 'moonlight';
type Navigate = (path: string) => void;

const PANEL_ROUTES: Record<string, string> = {
  dashboard: '/',
  world: '/world',
  weather: '/weather',
  feeds: '/feeds',
  social: '/social',
  whatsapp: '/whatsapp',
  scopes: '/scopes',
  devices: '/devices',
  time: '/time',
  'ai-studio': '/ai-studio',
  settings: '/settings',
  diagnostics: '/diagnostics',
  youtube: '/youtube',
};

const EXTERNAL_APPS = new Set([
  'browser',
  'terminal',
  'explorer',
  'files',
  'notepad',
  'calculator',
  'word',
  'excel',
  'powerpoint',
  'outlook',
  'whatsapp',
]);

async function requestOsAction(action: string, target?: string, value?: string) {
  const response = await fetch('/api/nova/os-action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, target, value }),
  });
  const result = await response.json() as { message?: string; error?: string };
  if (!response.ok || !result.message) {
    throw new Error(result.error ?? 'Krynara could not complete that OS action.');
  }
  return result.message;
}

function isValidBrowserTarget(target: string) {
  if (target.length > 2000) return false;
  try {
    const url = new URL(target);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return target.trim().length > 0;
  }
}

export async function dispatchJarvisAction(
  action: JarvisAction,
  {
    navigate,
    theme,
    onThemeChange,
    confirmExternal = false,
    language = 'en',
  }: {
    navigate: Navigate;
    theme: Theme;
    onThemeChange: (theme: Theme) => void;
    confirmExternal?: boolean;
    language?: 'en' | 'ur';
  },
): Promise<{ message?: string; confirmation?: JarvisAction }> {
  switch (action.action) {
    case 'set_theme':
      if (action.target !== 'original' && action.target !== 'moonlight') {
        throw new Error(`NEXUS requested an unsupported theme: ${action.target}.`);
      }
      onThemeChange(action.target);
      return {};
    case 'open_window': {
      const route = PANEL_ROUTES[action.target];
      if (route) {
        navigate(route);
        return {};
      }
      if (!EXTERNAL_APPS.has(action.target)) {
        throw new Error(`NEXUS requested an unsupported window: ${action.target}.`);
      }
      if (action.target === 'terminal' && !confirmExternal) return { confirmation: action };
      await requestOsAction(`open:${action.target}`, action.value || undefined);
      return {};
    }
    case 'close_window': {
      const route = PANEL_ROUTES[action.target];
      if (route) {
        if (action.target === 'dashboard') {
          throw new Error('The Krynara dashboard cannot be closed.');
        }
        if (window.location.pathname !== route) {
          throw new Error(`${action.target} is not currently open.`);
        }
        navigate('/');
        return { message: `Closed the ${action.target} panel.` };
      }
      if (!EXTERNAL_APPS.has(action.target)) {
        throw new Error(`NEXUS requested an unsupported window: ${action.target}.`);
      }
      if (action.target === 'terminal' && !confirmExternal) return { confirmation: action };
      const message = await requestOsAction(`close:${action.target}`);
      return { message };
    }
    case 'navigate_browser':
      if (!isValidBrowserTarget(action.target)) {
        throw new Error('NEXUS requested an invalid browser destination.');
      }
      await requestOsAction('open:browser', action.target);
      return {};
    case 'youtube_search':
      navigate(`/youtube?query=${encodeURIComponent(action.target)}`);
      return {};
    case 'youtube_play':
      navigate(`/youtube?play=${encodeURIComponent(action.target)}`);
      return {};
    case 'youtube_summarize':
      navigate(`/youtube?summarize=${encodeURIComponent(action.target)}`);
      return {};
    case 'system_status': {
      const date = new Intl.DateTimeFormat(language === 'ur' ? 'ur-PK' : undefined, {
        weekday: 'long',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date());
      const system = await requestOsAction('status');
      return {
        message: language === 'ur'
          ? `${system} مقامی وقت ${date} ہے، اور ${theme === 'moonlight' ? 'ایکلپس' : 'اصل'} تھیم فعال ہے۔`
          : `${system} It is ${date}, and the ${theme === 'moonlight' ? 'Eclipse' : 'Original'} theme is active.`,
      };
    }
    case 'set_volume':
      if (!/^(?:100|[1-9]?\d|mute|unmute)$/.test(action.value.toLowerCase())) {
        throw new Error('NEXUS requested an invalid volume setting.');
      }
      return { message: await requestOsAction('volume:set', undefined, action.value.toLowerCase()) };
    case 'set_wallpaper':
      return { message: await requestOsAction('wallpaper:set', action.target) };
  }
}
