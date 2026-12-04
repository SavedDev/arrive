import { useSyncExternalStore } from 'react';
import { read, write } from './storage';

// Local development only (`npx expo start`): Developer tests can make Arrive act as if Always
// location is on, so the "Always location is off" banner goes away and "You're all set" can
// show. It changes what Arrive shows, not the phone's actual permission. Release builds
// (TestFlight, the App Store) never read it.

const KEY = 'dev-pretend-always-location';
let pretending = false;
const listeners = new Set<() => void>();
function publish(on: boolean) {
  pretending = on;
  listeners.forEach((fn) => fn());
}
if (__DEV__) void read<boolean>(KEY, false).then(publish, () => {});

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const current = () => pretending;
function set(next: boolean) {
  if (!__DEV__) return;
  publish(next);
  void write(KEY, next).catch(() => {});
}

/** Whether to act as if Always location is on, and a setter. Always false outside development. */
export function usePretendAlwaysLocation() {
  const on = useSyncExternalStore(subscribe, current, current);
  return [__DEV__ && on, set] as const;
}
