import style from "./style";
import { loadStyleUrl } from "./urlopen";
import publicStyles from "../config/styles.json";
import { DEFAULT_STYLE_URL, resolveDefaultStyleUrl } from "../config/runtime";
import type { StyleSpecification } from "maplibre-gl";

// Get API URL from environment or default
const STYLE_API_URL = process.env.STYLE_API_URL || "http://localhost:3000";
const storagePrefix = "maputnik";
const stylePrefix = "style";
const storageKeys = {
  latest: [storagePrefix, "latest_style"].join(":"),
  accessToken: [storagePrefix, "access_token"].join(":"),
};

const defaultStyleUrl =
  DEFAULT_STYLE_URL ||
  (publicStyles && publicStyles.length > 0 ? publicStyles[0].url : undefined);

// Fetch a default style via URL and return it or a fallback style via callback
export function loadDefaultStyle(cb: (...args: any[]) => void) {
  const fallback = () =>
    cb(
      style.ensureStyleValidity({
        version: 8,
        name: "Empty",
        sources: {},
        layers: [],
      } as any)
    );

  // Try to load from our API first
  if (STYLE_API_URL) {
    fetch(`${STYLE_API_URL}/api/styles`)
      .then((response) => {
        if (!response.ok) throw new Error("API not available");
        return response.json();
      })
      .then((styles) => {
        if (styles.length > 0) {
          // Load the first available style
          loadStyleUrl(`${STYLE_API_URL}/api/styles/${styles[0].id}`, cb);
        } else {
          fallback();
        }
      })
      .catch(() => {
        // Fallback to original behavior
        resolveDefaultStyleUrl(defaultStyleUrl)
          .then((url) => {
            if (!url) return fallback();
            loadStyleUrl(url, cb);
          })
          .catch(() => fallback());
      });
  } else {
    // Fallback to original behavior
    resolveDefaultStyleUrl(defaultStyleUrl)
      .then((url) => {
        if (!url) return fallback();
        loadStyleUrl(url, cb);
      })
      .catch(() => fallback());
  }
}

// Return style ids and dates of all styles stored in local storage
function loadStoredStyles() {
  const styles = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (isStyleKey(key!)) {
      styles.push(fromKey(key!));
    }
  }
  return styles;
}

function isStyleKey(key: string) {
  const parts = key.split(":");
  return (
    parts.length === 3 && parts[0] === storagePrefix && parts[1] === stylePrefix
  );
}

// Load style id from key
function fromKey(key: string) {
  if (!isStyleKey(key)) {
    throw "Key is not a valid style key";
  }

  const parts = key.split(":");
  const styleId = parts[2];
  return styleId;
}

// Calculate key that identifies the style with a version
function styleKey(styleId: string) {
  return [storagePrefix, stylePrefix, styleId].join(":");
}

// Manages many possible styles that are stored in the local storage
export class StyleStore {
  /**
   * List of style ids
   */
  mapStyles: string[];

  // Tile store will load all items from local storage and
  // assume they do not change will working on it
  constructor() {
    this.mapStyles = loadStoredStyles();
  }

  init(cb: (...args: any[]) => void) {
    cb(null);
  }

  // Delete entire style history
  purge() {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i) as string;
      if (key.startsWith(storagePrefix)) {
        window.localStorage.removeItem(key);
      }
    }
  }

  // Find the last edited style
  latestStyle(cb: (...args: any[]) => void) {
    if (this.mapStyles.length === 0) return loadDefaultStyle(cb);
    const styleId = window.localStorage.getItem(storageKeys.latest) as string;
    const styleItem = window.localStorage.getItem(styleKey(styleId));

    if (styleItem) return cb(JSON.parse(styleItem));
    loadDefaultStyle(cb);
  }

  // Save current style replacing previous version
  save(mapStyle: StyleSpecification & { id: string }) {
    mapStyle = style.ensureStyleValidity(mapStyle);
    const key = styleKey(mapStyle.id);

    // Always save to localStorage first
    const saveFn = () => {
      window.localStorage.setItem(key, JSON.stringify(mapStyle));
      window.localStorage.setItem(storageKeys.latest, mapStyle.id);
    };

    try {
      saveFn();
    } catch (e) {
      // Handle quota exceeded error
      if (
        e instanceof DOMException &&
        (e.code === 22 || // Firefox
          e.code === 1014 || // Firefox
          e.name === "QuotaExceededError" ||
          e.name === "NS_ERROR_DOM_QUOTA_REACHED")
      ) {
        this.purge();
        saveFn(); // Retry after clearing
      } else {
        throw e;
      }
    }

    // Try to save to API asynchronously (don't block the UI)
    console.log("api url: ", STYLE_API_URL);
    if (STYLE_API_URL) {
      fetch(`${STYLE_API_URL}/api/styles/${mapStyle.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(mapStyle),
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error(`API save failed: ${response.statusText}`);
          }
          console.log(`Style ${mapStyle.id} saved to API successfully`);
        })
        .catch((error) => {
          console.warn(
            "Failed to save style to API, using localStorage only:",
            error
          );
        });
    }

    return mapStyle;
  }
}
