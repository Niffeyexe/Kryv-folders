import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { HudFrame } from '@/components/hud';
import { initKrynaraStorage } from '@/services/persistentStorage';
import { installButtonSoundEffects } from '@/services/buttonSoundEffects';
import { getSavedTheme, saveTheme, type ConsoleTheme } from '@/services/themePreference';
import { usePerformanceTier } from '@/services/performanceTier';

const Dashboard = lazy(() => import('@/features/dashboard/Dashboard').then((module) => ({ default: module.Dashboard })));
const JarvisAssistant = lazy(() => import('@/features/nova/JarvisAssistant').then((module) => ({ default: module.JarvisAssistant })));
const DevicesView = lazy(() => import('@/features/devices/DevicesView').then((module) => ({ default: module.DevicesView })));
const DiagnosticsView = lazy(() => import('@/features/diagnostics/DiagnosticsView').then((module) => ({ default: module.DiagnosticsView })));
const NewsConflictView = lazy(() => import('@/features/feeds/NewsConflictView').then((module) => ({ default: module.NewsConflictView })));
const SocialHub = lazy(() => import('@/features/social/SocialHub').then((module) => ({ default: module.SocialHub })));
const TimeView = lazy(() => import('@/features/time/TimeView').then((module) => ({ default: module.TimeView })));
const WeatherView = lazy(() => import('@/features/weather/WeatherView').then((module) => ({ default: module.WeatherView })));
const WorldView = lazy(() => import('@/features/world/WorldView').then((module) => ({ default: module.WorldView })));
const AiStudio = lazy(() => import('@/features/studio/AiStudio').then((module) => ({ default: module.AiStudio })));
const SettingsView = lazy(() => import('@/features/settings/SettingsView').then((module) => ({ default: module.SettingsView })));
const KrynaraWhatsApp = lazy(() => import('@/features/social/KrynaraWhatsApp').then((module) => ({ default: module.KrynaraWhatsApp })));
const YouTubeApp = lazy(() => import('@/features/youtube/YouTubeApp').then((module) => ({ default: module.YouTubeApp })));
const TaskDistributionPanel = lazy(() => import('@/features/task-distribution/TaskDistributionPanel').then((module) => ({ default: module.TaskDistributionPanel })));
const TaskDistributionWorker = lazy(() => import('@/features/task-distribution/TaskDistributionWorker').then((module) => ({ default: module.TaskDistributionWorker })));

const links = [
  ['/', '◈', 'DASHBOARD'],
  ['/world', '◎', 'WORLD VIEW'],
  ['/weather', '☼', 'WEATHER INTEL'],
  ['/feeds', '▤', 'NEWS & CONFLICT'],
  ['/social', '◌', 'SOCIAL HUB'],
  ['/whatsapp', '💬', 'KRYNARA WHATSAPP'],
  ['/youtube', '▶', 'KRYNARA YOUTUBE'],
  ['/task-distribution', '⇄', 'TASK DISTRIBUTION'],
  ['/scopes', '⌁', 'SCOPES & RADARS'],
  ['/devices', '▣', 'MY DEVICES'],
  ['/time', '◷', 'WORLD CLOCK'],
  ['/ai-studio', '✦', 'AI STUDIO'],
  ['/settings', '⚙', 'SETTINGS'],
  ['/diagnostics', '⌘', 'DIAGNOSTICS'],
];

function MoonlightSky() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      console.error('Could not initialize the Moonlight performance background canvas.');
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stars = Array.from({ length: 96 }, () => ({
      x: Math.random(),
      y: Math.random(),
      radius: 0.35 + Math.random() * 1.15,
      phase: Math.random() * Math.PI * 2,
      speed: 0.35 + Math.random() * 0.9,
      alpha: 0.28 + Math.random() * 0.62,
    }));
    let width = 0;
    let height = 0;
    let frame = 0;
    let time = 0;
    let targetX = 0;
    let targetY = 0;
    let parallaxX = 0;
    let parallaxY = 0;

    const resize = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };
    const movePointer = (event: PointerEvent) => {
      targetX = (event.clientX / window.innerWidth - 0.5) * 14;
      targetY = (event.clientY / window.innerHeight - 0.5) * 14;
    };
    const draw = () => {
      parallaxX += (targetX - parallaxX) * 0.025;
      parallaxY += (targetY - parallaxY) * 0.025;
      context.clearRect(0, 0, width, height);

      const nebula = context.createRadialGradient(width * 0.74 + parallaxX, height * 0.28 + parallaxY, 0, width * 0.74, height * 0.28, Math.max(width, height) * 0.62);
      nebula.addColorStop(0, 'rgba(86, 105, 183, 0.14)');
      nebula.addColorStop(0.42, 'rgba(86, 72, 152, 0.055)');
      nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = nebula;
      context.fillRect(0, 0, width, height);

      for (const star of stars) {
        const twinkle = reducedMotion ? 1 : 0.58 + Math.sin(time * star.speed + star.phase) * 0.28;
        context.beginPath();
        context.arc(star.x * width + parallaxX * 0.55, star.y * height + parallaxY * 0.55, star.radius, 0, Math.PI * 2);
        context.fillStyle = `rgba(218, 228, 255, ${star.alpha * twinkle})`;
        context.fill();
      }

      if (!reducedMotion) {
        time += 0.035;
        frame = window.requestAnimationFrame(draw);
      }
    };

    const handleResize = () => {
      resize();
      if (reducedMotion) draw();
    };
    resize();
    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', movePointer, { passive: true });
    draw();
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', movePointer);
    };
  }, []);

  return <canvas ref={canvasRef} className="performance-sky-canvas" aria-hidden="true" />;
}

function Shell({
  children,
  theme,
  onThemeChange,
}: {
  children: ReactNode;
  theme: ConsoleTheme;
  onThemeChange: (theme: ConsoleTheme) => void;
}) {
  const { pathname } = useLocation();
  const [now, setNow] = useState(() => new Date());
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const mainRef = useRef<HTMLElement>(null);
  const [horizontalScroll, setHorizontalScroll] = useState({ position: 0, maximum: 0 });
  const [websiteScrollLock, setWebsiteScrollLock] = useState(
    () => localStorage.getItem('krynara_website_scroll_lock') !== 'false',
  );
  const [memorySaver, setMemorySaver] = useState(
    () => localStorage.getItem('krynara_memory_saver') !== 'false',
  );
  const [assistantRequested, setAssistantRequested] = useState(false);
  const { tier: performanceTier, override: performanceOverride } = usePerformanceTier();
  const titles: Record<string, string> = {
    '/': 'COMMAND DASHBOARD',
    '/world': 'WORLD VIEW',
    '/weather': 'WEATHER INTEL',
    '/feeds': 'NEWS & CONFLICT FEED',
    '/social': 'SOCIAL HUB',
    '/whatsapp': 'KRYNARA WHATSAPP',
    '/youtube': 'KRYNARA YOUTUBE',
    '/scopes': 'SCOPES & RADARS',
    '/devices': 'MY DEVICES',
    '/time': 'WORLD CLOCK & TIME INTEL',
    '/ai-studio': 'AI STUDIO — NOVA',
    '/settings': 'SETTINGS — MY ACCOUNTS',
    '/diagnostics': 'SYSTEM DIAGNOSTICS',
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), performanceTier === 'lite' ? 8000 : performanceTier === 'balanced' ? 3000 : 1000);
    return () => window.clearInterval(timer);
  }, [performanceTier]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;

    const syncHorizontalScroll = () => {
      const maximum = Math.max(0, main.scrollWidth - main.clientWidth);
      setHorizontalScroll((current) => (
        current.position === main.scrollLeft && current.maximum === maximum
          ? current
          : { position: main.scrollLeft, maximum }
      ));
    };
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncHorizontalScroll);
    resizeObserver?.observe(main);
    const page = main.querySelector('.krynara-page');
    if (page) resizeObserver?.observe(page);

    const mutationObserver = new MutationObserver(syncHorizontalScroll);
    mutationObserver.observe(main, { childList: true, subtree: true });
    main.addEventListener('scroll', syncHorizontalScroll, { passive: true });
    window.addEventListener('resize', syncHorizontalScroll);
    const frame = window.requestAnimationFrame(syncHorizontalScroll);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      main.removeEventListener('scroll', syncHorizontalScroll);
      window.removeEventListener('resize', syncHorizontalScroll);
    };
  }, [pathname]);

  useEffect(() => {
    void initKrynaraStorage().catch((reason: unknown) => {
      console.error('KRYNARA persistent storage initialization failed:', reason);
    });
  }, []);

  useEffect(() => installButtonSoundEffects(), []);

  useEffect(() => {
    document.documentElement.classList.toggle('krynara-scroll-locked', websiteScrollLock);
    localStorage.setItem('krynara_website_scroll_lock', String(websiteScrollLock));
  }, [websiteScrollLock]);

  useEffect(() => {
    localStorage.setItem('krynara_memory_saver', String(memorySaver));
    window.dispatchEvent(new CustomEvent('krynara:memory-saver-change', { detail: memorySaver }));
  }, [memorySaver]);

  return (
    <>
      {theme === 'moonlight' && performanceTier === 'ultra' && <MoonlightSky />}
      <div className={`krynara-app${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
        {mobileNavOpen && <button type="button" className="mobile-nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
        <button type="button" className="mobile-nav-toggle" aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>
          {mobileNavOpen ? '×' : '☰'}
        </button>
        <aside id="krynara-sidebar" className={`krynara-sidebar${mobileNavOpen ? ' mobile-open' : ''}`}>
          <div className="krynara-brand">
            <img className="krynara-brand-logo" src="/krynara-official.png" alt="Krynara-OS official shield logo" />
            <span>Krynara-OS</span>
            <small>PUBLIC DATA CONSOLE // 04.0</small>
          </div>
          <nav className="krynara-nav" aria-label="Main navigation">
            {links.map(([to, icon, label]) => (
              <NavLink key={to} to={to} end={to === '/'} onClick={() => setMobileNavOpen(false)}>
                <span className="krynara-nav-icon" aria-hidden="true">{icon}</span>
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-status">
            <div className="hud-label">SYSTEM STATE</div>
            <div className="sidebar-status-value"><span className="status-dot" /> NOMINAL</div>
          </div>
        </aside>
        <main id="krynara-main" ref={mainRef} className="krynara-main">
          <header className="krynara-topline">
            <div>
              <button
                type="button"
                className="sidebar-toggle"
                aria-controls="krynara-sidebar"
                aria-expanded={sidebarOpen}
                onClick={() => setSidebarOpen((open) => !open)}
              >
                {sidebarOpen ? 'CLOSE SIDEBAR' : 'OPEN SIDEBAR'}
              </button>
              <div className="krynara-kicker">SYSTEM MONITOR v4.0 // Krynara-OS ONLINE</div>
              <h1 className="krynara-heading">{titles[pathname] ?? 'KRYNARA CONSOLE'}</h1>
            </div>
            <div className="krynara-clock">
              <div className="krynara-header-toggles">
                <button
                  type="button"
                  className="device-tab"
                  aria-expanded={assistantRequested}
                  onClick={() => setAssistantRequested((requested) => !requested)}
                >
                  NEXUS AI {assistantRequested ? 'ON' : 'READY'}
                </button>
                <span className="device-tab" aria-label={`Performance tier: ${performanceTier}`}>
                  PERF {performanceTier.toUpperCase()}{performanceOverride === 'auto' ? ' · AUTO' : ''}
                </span>
                <button
                  type="button"
                  className={`device-tab${websiteScrollLock ? ' active' : ''}`}
                  aria-pressed={websiteScrollLock}
                  onClick={() => setWebsiteScrollLock((locked) => !locked)}
                >
                  WEBSITE SCROLL LOCK {websiteScrollLock ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  className={`device-tab${memorySaver ? ' active' : ''}`}
                  aria-pressed={memorySaver}
                  onClick={() => setMemorySaver((enabled) => !enabled)}
                >
                  MEMORY SAVER + CHAT SCROLL {memorySaver ? 'ON' : 'OFF'}
                </button>
              </div>
              LOCAL NODE // ACTIVE
              <br />
              <span>{now.toISOString().replace('T', ' ').slice(0, 19)}Z</span>
            </div>
          </header>
          <div key={pathname} className="krynara-page">
            <Suspense fallback={<div className="krynara-route-loading" role="status">LOADING MODULE…</div>}>
              {children}
            </Suspense>
          </div>
          {assistantRequested && (
            <Suspense fallback={null}>
              <JarvisAssistant
                theme={theme}
                onThemeChange={onThemeChange}
                isReady
              />
            </Suspense>
          )}
          <div className="krynara-viewport-scroll">
            <input
              type="range"
              min="0"
              max={horizontalScroll.maximum}
              step="1"
              value={Math.min(horizontalScroll.position, horizontalScroll.maximum)}
              aria-label="Scroll the interface horizontally"
              aria-controls="krynara-main"
              disabled={horizontalScroll.maximum === 0}
              onChange={(event) => {
                if (mainRef.current) mainRef.current.scrollLeft = Number(event.currentTarget.value);
              }}
            />
          </div>
        </main>
      </div>
    </>
  );
}

function ScopesView() {
  return (
    <div className="krynara-grid krynara-grid-3">
      <HudFrame title="AVIATION SCOPE"><p className="scope-copy">Public ADS-B aircraft reports are refreshed every 15 seconds in World View.</p><NavLink className="hud-link" to="/world">OPEN LIVE MAP →</NavLink></HudFrame>
      <HudFrame title="SEISMIC SCOPE"><p className="scope-copy">USGS all-day earthquake reports are refreshed every 60 seconds.</p><NavLink className="hud-link" to="/world">OPEN LIVE MAP →</NavLink></HudFrame>
      <HudFrame title="WEATHER SCOPE"><p className="scope-copy">Open-Meteo current conditions and forecasts update once per minute.</p><NavLink className="hud-link" to="/weather">OPEN WEATHER →</NavLink></HudFrame>
    </div>
  );
}

function NotFound() {
  return <HudFrame title="ROUTE ERROR"><div className="hud-value not-found-title">INVALID URL</div><NavLink className="hud-link" to="/">RETURN TO DASHBOARD →</NavLink></HudFrame>;
}

export default function KrynaraApp() {
  const [theme, setTheme] = useState<ConsoleTheme>(getSavedTheme);

  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  return (
    <BrowserRouter>
      <Shell theme={theme} onThemeChange={setTheme}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/world" element={<WorldView />} />
          <Route path="/weather" element={<WeatherView />} />
          <Route path="/feeds" element={<NewsConflictView />} />
          <Route path="/social" element={<SocialHub />} />
          <Route path="/whatsapp" element={<KrynaraWhatsApp />} />
          <Route path="/youtube" element={<YouTubeApp />} />
          <Route path="/task-distribution" element={<TaskDistributionPanel />} />
          <Route path="/task-distribution/worker" element={<TaskDistributionWorker />} />
          <Route path="/scopes" element={<ScopesView />} />
          <Route path="/devices" element={<DevicesView />} />
          <Route path="/time" element={<TimeView />} />
          <Route path="/ai-studio" element={<AiStudio />} />
          <Route path="/settings" element={<SettingsView theme={theme} onThemeChange={setTheme} />} />
          <Route path="/diagnostics" element={<DiagnosticsView />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  );
}
