import { useCallback, useEffect, useRef, useState } from 'react';
import { HudFrame } from '@/components/hud';
import {
  exportAllKrynaraMemory,
  getKrynaraStorageStatus,
  importKrynaraMemory,
  initKrynaraStorage,
  selectKrynaraDataDirectory,
  testKrynaraPersistence,
} from '@/services/persistentStorage';
import { checkLimit } from '@/services/quotaManager';
import { usePerformanceTier, type PerformanceTierOverride } from '@/services/performanceTier';

type KeyEntry = { id: string; label: string; url: string; scope: string; connected: boolean; masked: string };
type TaskDistributionStatus = { enabled: boolean; connectedWorkers: number };

export function SettingsView({
  theme,
  onThemeChange,
}: {
  theme: 'original' | 'moonlight';
  onThemeChange: (theme: 'original' | 'moonlight') => void;
}) {
  const [keys, setKeys] = useState<KeyEntry[]>([]);
  const [keyFile, setKeyFile] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [keyMessage, setKeyMessage] = useState('');
  const [storageMessage, setStorageMessage] = useState('');
  const [performanceMessage, setPerformanceMessage] = useState('');
  const [taskDistributionStatus, setTaskDistributionStatus] = useState<TaskDistributionStatus | null>(null);
  const [taskDistributionMessage, setTaskDistributionMessage] = useState('');
  const [taskDistributionBusy, setTaskDistributionBusy] = useState(false);
  const [storageStatus, setStorageStatus] = useState(() => getKrynaraStorageStatus());
  const [quotaText, setQuotaText] = useState('Checking storage usage…');
  const [storageBusy, setStorageBusy] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const { tier, override, setOverride } = usePerformanceTier();

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/keys');
      const data = await response.json() as { keys?: KeyEntry[]; file?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not load API connections (HTTP ${response.status}).`);
      if (!Array.isArray(data.keys)) throw new Error('The gateway returned an invalid API key registry.');
      setKeys(data.keys);
      if (data.file) setKeyFile(data.file);
    } catch (reason) {
      setKeyMessage(reason instanceof Error ? reason.message : String(reason));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch('/api/task-distribution/status');
        const data = await response.json() as TaskDistributionStatus & { error?: string };
        if (!response.ok) throw new Error(data.error ?? `Could not load service status (HTTP ${response.status}).`);
        if (active) {
          setTaskDistributionStatus(data);
          setTaskDistributionMessage('');
        }
      } catch (reason) {
        if (active) setTaskDistributionMessage(reason instanceof Error ? reason.message : String(reason));
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    void initKrynaraStorage()
      .then((status) => {
        setStorageStatus(status);
        return checkLimit();
      })
      .then((quota) => setQuotaText(quota.text))
      .catch((reason: unknown) => setStorageMessage(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  const connect = async (id: string) => {
    const value = drafts[id]?.trim();
    if (!value) {
      setKeyMessage(`Paste YOUR ${id} key first — open the provider link, sign in with your account, copy the key.`);
      return;
    }
    setKeyMessage('');
    setBusy(id);
    try {
      const response = await fetch(`/api/keys/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not save this API key (HTTP ${response.status}).`);
      setDrafts((current) => ({ ...current, [id]: '' }));
      setKeyMessage(`${id} connected and stored locally.`);
      await load();
    } catch (reason) {
      setKeyMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  };

  const disconnect = async (id: string) => {
    setKeyMessage('');
    setBusy(id);
    try {
      const response = await fetch(`/api/keys/${id}`, { method: 'DELETE' });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not remove this API key (HTTP ${response.status}).`);
      setKeyMessage(`${id} removed.`);
      await load();
    } catch (reason) {
      setKeyMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  };

  const setTaskDistributionEnabled = async (action: 'start' | 'stop') => {
    setTaskDistributionBusy(true);
    setTaskDistributionMessage('');
    try {
      const response = await fetch('/api/task-distribution/service', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await response.json() as TaskDistributionStatus & { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not ${action} Task Distribution (HTTP ${response.status}).`);
      setTaskDistributionStatus(data);
      setTaskDistributionMessage(`Task Distribution ${data.enabled ? 'started' : 'stopped'}.`);
    } catch (reason) {
      setTaskDistributionMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setTaskDistributionBusy(false);
    }
  };

  const selectDataFolder = async () => {
    setStorageBusy(true);
    try {
      const status = await selectKrynaraDataDirectory();
      setStorageStatus(status);
      setQuotaText((await checkLimit()).text);
      setStorageMessage(status.directoryStatus);
    } catch (reason) {
      setStorageMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setStorageBusy(false);
    }
  };

  const exportMemory = async () => {
    setStorageBusy(true);
    try {
      const data = await exportAllKrynaraMemory();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `krynara-memory-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setStorageMessage('All KRYNARA memory exported as JSON.');
    } catch (reason) {
      setStorageMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setStorageBusy(false);
    }
  };

  const importMemory = async (file?: File) => {
    if (!file) return;
    setStorageBusy(true);
    try {
      const data: unknown = JSON.parse(await file.text());
      await importKrynaraMemory(data);
      setQuotaText((await checkLimit()).text);
      setStorageMessage(`Imported ${file.name}.`);
    } catch (reason) {
      setStorageMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setStorageBusy(false);
      if (importInput.current) importInput.current.value = '';
    }
  };

  const testPersistence = async () => {
    setStorageBusy(true);
    try {
      const result = await testKrynaraPersistence();
      setQuotaText((await checkLimit()).text);
      setStorageMessage(`Persistence test passed at ${result.at}.`);
    } catch (reason) {
      setStorageMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setStorageBusy(false);
    }
  };

  return (
    <div className="settings-stack">
      <HudFrame title="APPEARANCE // THEME">
        <p className="settings-theme-description">Choose the original Krynara HUD or Eclipse's black night sky with silver typography and glowing controls.</p>
        <div className="settings-theme-options" role="group" aria-label="Color theme">
          <button
            type="button"
            className={`hud-button${theme === 'original' ? ' active' : ''}`}
            aria-pressed={theme === 'original'}
            onClick={() => onThemeChange('original')}
          >
            ORIGINAL // OBSIDIAN + CYAN
          </button>
          <button
            type="button"
            className={`hud-button${theme === 'moonlight' ? ' active' : ''}`}
            aria-pressed={theme === 'moonlight'}
            onClick={() => onThemeChange('moonlight')}
          >
            ECLIPSE // MIDNIGHT + SILVER
          </button>
        </div>
      </HudFrame>

      <HudFrame title="PERFORMANCE // HARDWARE TIER">
        <p className="settings-theme-description">
          Auto uses detected device memory and processor cores. Lower tiers reduce visual effects and background polling.
          Current tier: <strong>{tier.toUpperCase()}</strong>.
        </p>
        <label className="performance-tier-control">
          HARDWARE PERFORMANCE
          <select
            aria-label="Hardware performance tier"
            value={override}
            onChange={(event) => {
              try {
                setOverride(event.target.value as PerformanceTierOverride);
                setPerformanceMessage('');
              } catch (reason) {
                setPerformanceMessage(reason instanceof Error ? reason.message : String(reason));
              }
            }}
          >
            <option value="auto">Auto</option>
            <option value="lite">Lite</option>
            <option value="balanced">Balanced</option>
            <option value="ultra">Ultra</option>
          </select>
        </label>
        {performanceMessage && <p className="inline-status" role="alert">{performanceMessage}</p>}
      </HudFrame>

      <HudFrame title="SERVICES // TASK DISTRIBUTION">
        <p className="settings-theme-description">
          Distribute number-check tasks to worker browsers on your local network. Connected workers: <strong>{taskDistributionStatus?.connectedWorkers ?? '—'}</strong>.
        </p>
        <div className="storage-actions">
          <strong className="settings-key-scope">
            SERVICE {taskDistributionStatus ? (taskDistributionStatus.enabled ? 'RUNNING' : 'STOPPED') : 'STATUS UNKNOWN'}
          </strong>
          <button
            type="button"
            className="hud-button"
            disabled={taskDistributionBusy || !taskDistributionStatus || taskDistributionStatus.enabled}
            onClick={() => void setTaskDistributionEnabled('start')}
          >
            START SERVICE
          </button>
          <button
            type="button"
            className="hud-button"
            disabled={taskDistributionBusy || !taskDistributionStatus || !taskDistributionStatus.enabled}
            onClick={() => void setTaskDistributionEnabled('stop')}
          >
            STOP SERVICE
          </button>
        </div>
        {taskDistributionMessage && <p className="inline-status" role="status">{taskDistributionMessage}</p>}
      </HudFrame>

      <HudFrame title="MY ACCOUNTS // API CONNECTIONS">
        <p className="credential-notice">
          Every API in KRYNARA runs on YOUR accounts — no fake keys, no demo accounts. Sign in at each provider with your own login, generate a key, paste it below. Keys persist to <strong>{keyFile || 'local KRYNARA configuration storage'}</strong> and never leave this machine.
        </p>
        <div className="settings-key-grid">
          {keys.map((entry) => (
            <div className="settings-key" key={entry.id}>
              <div className="settings-key-head">
                <strong>{entry.label}</strong>
                <span className={`status-dot${entry.connected ? '' : ' status-dot-offline'}`} />
                <small>{entry.connected ? 'CONNECTED' : 'NOT CONNECTED'}</small>
              </div>
              <small className="settings-key-scope">{entry.scope} · <a href={entry.url} target="_blank" rel="noreferrer" className="hud-link">LOGIN TO GET KEY →</a></small>
              <div className="settings-key-row">
                <input
                  aria-label={`${entry.label} API key`}
                  type="password"
                  autoComplete="off"
                  value={drafts[entry.id] ?? ''}
                  onChange={(event) => setDrafts((current) => ({ ...current, [entry.id]: event.target.value }))}
                  placeholder={entry.connected ? entry.masked : 'Paste your key…'}
                />
                <button type="button" className="hud-button" onClick={() => void connect(entry.id)} disabled={busy === entry.id}>
                  {busy === entry.id ? 'SAVING…' : 'CONNECT WITH MY ACCOUNT'}
                </button>
                {entry.connected && <button type="button" className="hud-button" onClick={() => void disconnect(entry.id)} disabled={busy === entry.id}>REMOVE</button>}
              </div>
            </div>
          ))}
          {keys.length === 0 && <p className="inline-status">Loading key registry from gateway…</p>}
        </div>
        {keyMessage && <p className="inline-status" role="status">{keyMessage}</p>}
      </HudFrame>

      <HudFrame title="REQUIRED FOR FULL POWER">
        <div className="settings-required">
          <div><strong>NVIDIA NIM</strong> — chat (Llama 405B), image (Flux.1, SD 3.5), vision (Llama 3.2), unlocks AI Studio NEXUS mode.</div>
          <div><strong>Cesium ion</strong> — 3D terrain, satellite and buildings tiles for World View.</div>
          <div><strong>OpenWeatherMap</strong> — thermal, wind, precipitation overlay layers in Weather Intel.</div>
          <div><strong>ElevenLabs</strong> — premium British TTS voice for NOVA.</div>
          <div><strong>OpenSky</strong> — authenticated live plane telemetry (higher rate limits).</div>
        </div>
      </HudFrame>

      <HudFrame title="20 GB ALLOCATED - FOR COMPLETE Krynara-OS SYSTEM (NOT ONLY AI)">
        <p className="credential-notice">
          20 GB Allocated - For Complete Krynara-OS System (Not only AI). Chats, logs, and memory use quota-checked IndexedDB and are mirrored to the selected folder when browser folder access is available. Choose the folder named <strong>Krynara-OS-DATA</strong> on D:. The browser cannot confirm a drive letter or expose the full path.
        </p>
        <div className="storage-status-grid">
          <div className="settings-key-head">
            <span className={`status-dot${storageStatus.directorySelected ? '' : ' status-dot-offline'}`} />
            <strong>{storageStatus.directoryStatus}</strong>
          </div>
          <div id="quota-bar" className="quota-bar" role="progressbar" aria-label="20 GB Allocated - For Complete Krynara-OS System (Not only AI)" aria-valuemin={0} aria-valuemax={100}>{quotaText}</div>
          <small className="settings-key-scope">
            {storageStatus.persistentStorageGranted ? 'Browser durable storage granted' : 'Browser durable storage not granted'}
          </small>
          {storageStatus.warnings.map((warning) => <p className="inline-status" role="status" key={warning}>{warning}</p>)}
          <div className="storage-actions">
            <button type="button" className="hud-button" disabled={storageBusy} onClick={() => void selectDataFolder()}>
              SELECT D DRIVE FOLDER (20 GB FOR COMPLETE Krynara-OS SYSTEM)
            </button>
            <button type="button" className="hud-button" disabled={storageBusy} onClick={() => void exportMemory()}>
              EXPORT ALL MEMORY JSON
            </button>
            <input
              ref={importInput}
              type="file"
              accept="application/json,.json"
              aria-label="Import KRYNARA memory JSON"
              hidden
              onChange={(event) => void importMemory(event.target.files?.[0])}
            />
            <button type="button" className="hud-button" disabled={storageBusy} onClick={() => importInput.current?.click()}>
              IMPORT MEMORY
            </button>
            <button type="button" className="hud-button" disabled={storageBusy} onClick={() => void testPersistence()}>
              TEST PERSISTENCE
            </button>
          </div>
          {storageMessage && <p className="inline-status" role="status">{storageMessage}</p>}
        </div>
      </HudFrame>
    </div>
  );
}
