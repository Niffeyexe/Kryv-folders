import { useEffect, useState } from 'react';
import { GaugeCircle, HudFrame, StatusCard } from '@/components/hud';
import { TaskControlCenter } from '@/features/tasks/TaskControlCenter';
import { StudioSystemConsole } from '@/features/studio/StudioSystemConsole';
import { useFlightData } from '@/features/world/hooks/useFlightData';
import { useQuakeData } from '@/features/world/hooks/useQuakeData';
import { usePerformanceTier } from '@/services/performanceTier';

type SystemStats = {
  cpuLoad: number | null;
  memoryLoad: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  diskLoad: number | null;
  batteryPercent: number | null;
  batteryCharging: boolean | null;
  timestamp: string;
};

type BatteryManager = {
  level: number;
  charging: boolean;
  addEventListener: (type: 'levelchange' | 'chargingchange', listener: () => void) => void;
  removeEventListener: (type: 'levelchange' | 'chargingchange', listener: () => void) => void;
};

function useBattery() {
  const [battery, setBattery] = useState<{ percent: number; charging: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    let manager: BatteryManager | undefined;
    const update = () => {
      if (active && manager) setBattery({ percent: Math.round(manager.level * 100), charging: manager.charging });
    };
    const batteryNavigator = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
    if (batteryNavigator.getBattery) {
      void batteryNavigator.getBattery().then((result) => {
        manager = result;
        update();
        manager.addEventListener('levelchange', update);
        manager.addEventListener('chargingchange', update);
      }).catch(() => setBattery(null));
    }

    return () => {
      active = false;
      manager?.removeEventListener('levelchange', update);
      manager?.removeEventListener('chargingchange', update);
    };
  }, []);

  return battery;
}

export function Dashboard() {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [gatewayOnline, setGatewayOnline] = useState<boolean | null>(null);
  const [gatewayError, setGatewayError] = useState('');
  const [apiError, setApiError] = useState('');
  const { pollingIntervalMs } = usePerformanceTier();
  const battery = useBattery();
  const { flights, error: flightError } = useFlightData();
  const { quakes, error: quakeError } = useQuakeData();

  useEffect(() => {
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      const started = performance.now();
      const [healthResult, statsResult] = await Promise.allSettled([
        fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(async (response) => {
          if (!response.ok) throw new Error(`Gateway health returned HTTP ${response.status}`);
          const health = await response.json() as { status?: string };
          if (health.status !== 'online' && health.status !== 'ok') throw new Error('Gateway health check failed');
        }),
        fetch('/api/system-stats', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(async (response) => {
          if (!response.ok) throw new Error(`Gateway telemetry returned HTTP ${response.status}`);
          return await response.json() as SystemStats;
        }),
      ]);
      if (active) {
        if (healthResult.status === 'fulfilled') {
          setGatewayOnline(true);
          setGatewayError('');
        } else {
          setGatewayOnline(false);
          setGatewayError(healthResult.reason instanceof Error ? healthResult.reason.message : String(healthResult.reason));
        }

        if (statsResult.status === 'fulfilled') {
          setStats(statsResult.value);
          setApiError('');
        } else {
          setApiError(statsResult.reason instanceof Error ? statsResult.reason.message : String(statsResult.reason));
        }
        setLatency(Math.round(performance.now() - started));
      }
      pending = false;
    };
    void load();
    const timer = window.setInterval(() => void load(), pollingIntervalMs);
    return () => { active = false; window.clearInterval(timer); };
  }, [pollingIntervalMs]);

  const batteryValue = battery ? `${battery.percent}%` : 'N/A';
  const batterySub = battery ? (battery.charging ? 'CHARGING' : 'ON BATTERY') : 'BROWSER API UNAVAILABLE';
  const entityCount = flights.length + quakes.length;

  return (
    <div className="dashboard-page">
      <div className="krynara-grid krynara-grid-4">
        <StatusCard
          label="SYSTEM"
          value={gatewayOnline === null ? 'CONNECTING' : gatewayOnline ? 'ONLINE' : 'OFFLINE'}
          sub={gatewayError || (apiError ? `TELEMETRY UNAVAILABLE: ${apiError}` : stats ? 'GATEWAY TELEMETRY LIVE' : 'WAITING FOR TELEMETRY')}
          status={gatewayOnline === null ? 'warning' : gatewayOnline ? 'online' : 'offline'}
        />
        <StatusCard label="ENTITIES TRACKED" value={String(entityCount)} sub={flightError || quakeError || `${flights.length} AIRCRAFT / ${quakes.length} QUAKES`} status={flightError || quakeError ? 'warning' : 'online'} />
        <StatusCard label="API LATENCY" value={latency === null ? '--' : `${latency}ms`} sub={apiError ? 'TELEMETRY UNAVAILABLE' : 'MEASURED ROUND TRIP'} status={apiError ? 'warning' : 'online'} />
        <StatusCard label="BATTERY" value={batteryValue} sub={batterySub} status={battery && battery.percent < 15 && !battery.charging ? 'warning' : 'online'} />
      </div>

      <div className="krynara-grid krynara-grid-3 krynara-section">
        <HudFrame title="PROCESSOR">
          <GaugeCircle label="CPU LOAD" value={stats?.cpuLoad == null ? '--' : `${stats.cpuLoad.toFixed(0)}%`} sub="SYSTEM-WIDE" percent={stats?.cpuLoad ?? 0} size={190} />
        </HudFrame>
        <HudFrame title="MEMORY">
          <GaugeCircle label="MEMORY" value={stats ? `${stats.memoryLoad.toFixed(0)}%` : '--'} sub={stats ? `${stats.memoryUsedGb.toFixed(1)} / ${stats.memoryTotalGb.toFixed(1)} GB` : 'WAITING FOR TELEMETRY'} percent={stats?.memoryLoad ?? 0} size={190} />
        </HudFrame>
        <HudFrame title="STORAGE">
          <GaugeCircle label="DISK USED" value={stats?.diskLoad == null ? '--' : `${stats.diskLoad.toFixed(0)}%`} sub={stats?.diskLoad == null ? 'STORAGE SAMPLING' : 'SYSTEM VOLUMES'} percent={stats?.diskLoad ?? 0} size={190} />
        </HudFrame>
      </div>

      <div className="dashboard-note hud-label">
        HOST METRICS REFRESH EVERY {pollingIntervalMs / 1000} SECONDS // PUBLIC FEED COUNTS REFRESH INDEPENDENTLY
      </div>

      <div className="krynara-section">
        <TaskControlCenter />
      </div>

      <div className="krynara-section">
        <StudioSystemConsole />
      </div>
    </div>
  );
}
