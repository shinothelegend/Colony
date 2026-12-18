/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the Colony server for deployed builds, e.g. https://colony-api.onrender.com. Unset in dev. */
  readonly VITE_API_URL?: string;
  /** URL of a text file holding the server's origin, read at page load (for a tunnel whose address changes). */
  readonly VITE_API_POINTER?: string;
}
