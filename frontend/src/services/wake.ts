// Render's free server sleeps after 15 idle minutes and takes about a minute to wake.
// So after a quiet spell, requests wait here until the server says it is up. A save is
// then sent once, to a server that is awake, and can never be saved twice.
import axios from 'axios';
import { create } from 'zustand';

const IDLE_MS = 10 * 60_000; // ask again well before the server's 15 minutes
const NOTICE_AFTER_MS = 2500;
const GIVE_UP_MS = 120_000;
const PAUSE_MS = 3000;

export const useWakeStore = create<{ waking: boolean }>(() => ({ waking: false }));

let lastHeard = 0;
let checking: Promise<void> | null = null; // shared, so many requests make one check

export const heard = () => {
  lastHeard = Date.now();
};
export const forget = () => {
  lastHeard = 0;
};

async function wakeUp(healthUrl: string) {
  const notice = setTimeout(() => useWakeStore.setState({ waking: true }), NOTICE_AFTER_MS);
  const giveUpAt = Date.now() + GIVE_UP_MS;
  try {
    for (;;) {
      try {
        const res = await axios.get(healthUrl, { timeout: 30_000 });
        // The loading page Render shows while starting is not this answer
        if (res.data?.status === 'ok') return heard();
      } catch {
        // Not up yet
      }
      if (!navigator.onLine || Date.now() >= giveUpAt) {
        throw new Error('Could not reach the server. Check your connection and try again.');
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  } finally {
    clearTimeout(notice);
    useWakeStore.setState({ waking: false });
  }
}

export function ensureAwake(baseURL: string): Promise<void> {
  if (Date.now() - lastHeard < IDLE_MS) return Promise.resolve();
  checking ??= wakeUp(`${baseURL}/health`).finally(() => {
    checking = null;
  });
  return checking;
}
