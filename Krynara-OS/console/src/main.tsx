import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import KrynaraApp from './KrynaraApp';
import { getPerformanceTier } from './services/performanceTier';
import { getSavedTheme } from './services/themePreference';
import './lib/firebase';
import './styles/krynara-hud.css';
import './styles/krynara-moonlight.css';
import './styles/performance-tier.css';
import 'maplibre-gl/dist/maplibre-gl.css';

document.documentElement.setAttribute('data-theme', getSavedTheme());
document.documentElement.dataset.perfTier = getPerformanceTier();
setWorkerUrl(maplibreWorkerUrl);

createRoot(document.getElementById('root')!).render(<StrictMode><KrynaraApp /></StrictMode>);
