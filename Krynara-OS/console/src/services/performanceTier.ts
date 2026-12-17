import { useEffect, useSyncExternalStore } from 'react';

export type PerformanceTier = 'lite' | 'balanced' | 'ultra';
export type PerformanceTierOverride = 'auto' | PerformanceTier;

export type PerformanceTierState = {
  tier: PerformanceTier;
  override: PerformanceTierOverride;
};

const STORAGE_KEY = 'krynara_performance_tier';
const POLLING_INTERVALS: Record<PerformanceTier, number> = {
  lite: 8000,
  balanced: 3000,
  ultra: 750,
};

function isOverride(value: string | null): value is PerformanceTierOverride {
  return value === 'auto' || value === 'lite' || value === 'balanced' || value === 'ultra';
}

function readOverride(): PerformanceTierOverride {
  try {
    const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    return isOverride(stored) ? stored : 'auto';
  } catch (error) {
    console.warn('Could not read the saved performance tier:', error);
    return 'auto';
  }
}

function detectPerformanceTier(): PerformanceTier {
  if (typeof navigator === 'undefined') return 'balanced';
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  const cores = navigator.hardwareConcurrency;
  if ((typeof deviceMemory === 'number' && deviceMemory <= 2) || (cores > 0 && cores <= 2)) return 'lite';
  if (typeof deviceMemory === 'number' && deviceMemory >= 8 && cores >= 8) return 'ultra';
  return 'balanced';
}

function resolveTier(override: PerformanceTierOverride): PerformanceTier {
  return override === 'auto' ? detectPerformanceTier() : override;
}

let state: PerformanceTierState = {
  override: readOverride(),
  tier: 'balanced',
};
state = { ...state, tier: resolveTier(state.override) };
const listeners = new Set<() => void>();

function getSnapshot() {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    const override = isOverride(event.newValue) ? event.newValue : 'auto';
    if (override === state.override) return;
    state = { override, tier: resolveTier(override) };
    listeners.forEach((notify) => notify());
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}

export function getPerformanceTier() {
  return state.tier;
}

export function setPerformanceTierOverride(override: PerformanceTierOverride) {
  if (override === state.override) return;
  localStorage.setItem(STORAGE_KEY, override);
  state = { override, tier: resolveTier(override) };
  listeners.forEach((notify) => notify());
}

export function usePerformanceTier() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    document.documentElement.dataset.perfTier = snapshot.tier;
  }, [snapshot.tier]);

  return {
    ...snapshot,
    pollingIntervalMs: POLLING_INTERVALS[snapshot.tier],
    setOverride: setPerformanceTierOverride,
  };
}
