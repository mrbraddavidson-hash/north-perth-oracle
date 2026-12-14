/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Google Maps Platform browser key for Photorealistic 3D Tiles (optional)
  readonly VITE_GOOGLE_MAPS_KEY?: string;
}

// Set by vite.config.ts for each build; /version.json holds the id of the build that is live
declare const __BUILD_ID__: string;
