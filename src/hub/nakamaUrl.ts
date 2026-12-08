// Nakama's HTTP origin. A production build without VITE_NAKAMA_URL uses the page's own origin:
// Caddy proxies /v2 and /ws on play.<domain>, and the dev hub proxies them for the builds it serves
// from public/play/<slug>/. An empty VITE_NAKAMA_URL means the same. Only `vite dev` without the
// variable falls back to the hub's compose Nakama on this machine, never a production build.

export const LOCAL_NAKAMA_URL = 'http://127.0.0.1:7350';

export interface NakamaUrlInputs {
  envUrl?: string;
  prod?: boolean;
  origin?: string;
}

export function nakamaUrlFor({ envUrl, prod, origin }: NakamaUrlInputs = {}): string {
  const configured = envUrl?.trim();
  if (configured) return configured.replace(/\/$/, '');
  if (configured === '' || prod) return origin ?? '';
  return LOCAL_NAKAMA_URL;
}

/** Nakama's HTTP origin for this page. */
export function nakamaUrl(): string {
  return nakamaUrlFor({
    envUrl: import.meta.env.VITE_NAKAMA_URL,
    prod: import.meta.env.PROD,
    origin: typeof location !== 'undefined' ? location.origin : '',
  });
}
