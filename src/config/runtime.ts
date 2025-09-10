// Runtime configuration loader for atlas-studio overrides.
// Allows providing styles and tilesets via env-specified URLs at runtime.

// Configuration can come from in-order priority:
// 1) window.__ATLAS_CONFIG__ (runtime injected)
// 2) /config/app-config.json (runtime mounted file)
// 3) Vite env vars (build-time)
// 4) bundled defaults

type AtlasConfig = {
  stylesUrl?: string;
  tilesetsUrl?: string;
  defaultStyleUrl?: string;
};

function readWindowConfig(): AtlasConfig | undefined {
  if (typeof window !== "undefined" && (window as any).__ATLAS_CONFIG__) {
    return (window as any).__ATLAS_CONFIG__ as AtlasConfig;
  }
  return undefined;
}

async function readFileConfig(): Promise<AtlasConfig | undefined> {
  try {
    const res = await fetch("/config/app-config.json", {
      credentials: "same-origin",
    });
    if (!res.ok) return undefined;
    return (await res.json()) as AtlasConfig;
  } catch {
    return undefined;
  }
}

// Vite exposes env vars via import.meta.env, but only those prefixed with VITE_
const ENV_STYLES_URL = (import.meta as any).env?.VITE_ATLAS_STYLES_URL as
  | string
  | undefined;
const ENV_TILESETS_URL = (import.meta as any).env?.VITE_ATLAS_TILESETS_URL as
  | string
  | undefined;
const ENV_DEFAULT_STYLE_URL = (import.meta as any).env
  ?.VITE_ATLAS_DEFAULT_STYLE_URL as string | undefined;

export let DEFAULT_STYLE_URL: string | undefined = ENV_DEFAULT_STYLE_URL;

export async function resolveDefaultStyleUrl(
  bundledFirstUrl?: string
): Promise<string | undefined> {
  const winCfg = readWindowConfig();
  const fileCfg = await readFileConfig();
  const url =
    winCfg?.defaultStyleUrl ||
    fileCfg?.defaultStyleUrl ||
    ENV_DEFAULT_STYLE_URL ||
    bundledFirstUrl;
  DEFAULT_STYLE_URL = url;
  return url;
}

// Static fallbacks bundled with the app
import bundledStyles from "./styles.json";
import bundledTilesets from "./tilesets.json";

export type PublicStyle = any;
export type PublicTilesets = Record<string, any>;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function loadPublicStyles(): Promise<PublicStyle[]> {
  const winCfg = readWindowConfig();
  const fileCfg = await readFileConfig();
  const stylesUrl = winCfg?.stylesUrl || fileCfg?.stylesUrl || ENV_STYLES_URL;
  DEFAULT_STYLE_URL =
    winCfg?.defaultStyleUrl || fileCfg?.defaultStyleUrl || DEFAULT_STYLE_URL;

  // Try to load from our API first
  const STYLE_API_URL = process.env.STYLE_API_URL || "http://localhost:3000";
  if (STYLE_API_URL) {
    try {
      const response = await fetch(`${STYLE_API_URL}/api/styles`);
      if (response.ok) {
        const styles = await response.json();
        // Convert our API format to Maputnik's expected format
        return styles.map((style: any) => ({
          id: style.id,
          name: style.name,
          url: style.url,
        }));
      }
    } catch (err) {
      console.warn("[atlas] Failed to load styles from API:", err);
    }
  } // Fallback to original behavior
  if (stylesUrl) {
    try {
      return await fetchJson<PublicStyle[]>(stylesUrl);
    } catch (err) {
      console.warn("[atlas] Failed to load styles from override URL:", err);
    }
  }
  return bundledStyles as PublicStyle[];
}

export async function loadPublicTilesets(): Promise<PublicTilesets> {
  const winCfg = readWindowConfig();
  const fileCfg = await readFileConfig();
  const tilesetsUrl =
    winCfg?.tilesetsUrl || fileCfg?.tilesetsUrl || ENV_TILESETS_URL;

  // Try to load from our API first
  const STYLE_API_URL = process.env.STYLE_API_URL || "http://localhost:3000";
  if (STYLE_API_URL) {
    try {
      const response = await fetch(`${STYLE_API_URL}/api/sources`);
      if (response.ok) {
        const sources = await response.json();
        // Convert array format to object format expected by Maputnik
        const tilesets: PublicTilesets = {};
        sources.forEach((source: any) => {
          tilesets[source.title.toLowerCase().replace(/\s+/g, "_")] = {
            title: source.title,
            url: source.url,
            type: source.type,
          };
        });
        return tilesets;
      }
    } catch (err) {
      console.warn("[atlas] Failed to load tilesets from API:", err);
    }
  }

  // Fallback to original behavior
  if (tilesetsUrl) {
    try {
      return await fetchJson<PublicTilesets>(tilesetsUrl);
    } catch (err) {
      console.warn("[atlas] Failed to load tilesets from override URL:", err);
    }
  }
  return bundledTilesets as PublicTilesets;
}
