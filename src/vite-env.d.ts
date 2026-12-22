/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Nakama HTTP origin. Unset or empty in a build: the page's own origin. Unset under `vite dev`: `http://127.0.0.1:7350`. */
  readonly VITE_NAKAMA_URL?: string;
  readonly VITE_NAKAMA_SERVER_KEY?: string;
  /** Absolute hub page in production (`https://<domain>/hub`). Dev default is `/hub/`. */
  readonly VITE_HUB_URL?: string;
  /**
   * Vite `base` for this build. Unset keeps `./` (see vite.config.ts), so the same build is served
   * from `/play/sproto-duel/` and from `https://play.<domain>/sproto-duel/`.
   */
  readonly VITE_BASE?: string;
}

/** `<package version>+<short commit>` (vite.config.ts `buildId`). */
declare const __BUILD_ID__: string;
/** Version of the server sim built from the same source (vite.config.ts), or 'dev' without a bundle. */
declare const __DUEL_SIM_VERSION__: string;

declare module 'virtual:asset-index' {
  const files: string[];
  export default files;
}
