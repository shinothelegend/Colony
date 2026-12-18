/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the Colony server for deployed builds, e.g. https://colony-api.onrender.com. Unset in dev. */
  readonly VITE_API_URL?: string;
}
