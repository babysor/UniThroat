/**
 * Lightweight, privacy-safe GA4 / GTM analytics wrapper for GitHub Pages.
 *
 * Activated automatically when `VITE_GA4_ID` (`G-XXXXXXXXXX` or `GTM-XXXXXXXX`) is provided
 * at build time (e.g. via GitHub Repository Variable `GA4_MEASUREMENT_ID` in `pages.yml`),
 * or when an existing `window.gtag` / `window.dataLayer` is already loaded on the host page.
 *
 * Strictly structural interaction telemetry only — zero PII, zero user text, zero audio content.
 */

type EventParamValue = string | number | boolean;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __UT_GA4_INITIALIZED__?: boolean;
  }
}

const RAW_GA4_ID = (import.meta.env?.VITE_GA4_ID as string | undefined)?.trim() ?? "";
const IS_GA4_ID = /^G-[A-Z0-9]{6,16}$/i.test(RAW_GA4_ID);
const IS_GTM_ID = /^GTM-[A-Z0-9]{5,12}$/i.test(RAW_GA4_ID);
const SRC_KEY = "ut_src";
const VALID_SRC = /^[a-z0-9_-]{1,32}$/i;

function isTrackableBrowser(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const proto = window.location?.protocol;
  return proto === "https:" || proto === "http:";
}

/** Read and persist minimal attribution tag (`?s=a1` or `?utm_source=a1`) for the session. */
export function getAttributionSource(): string | undefined {
  if (!isTrackableBrowser()) return undefined;
  try {
    const sp = new URLSearchParams(window.location.search);
    const raw = (sp.get("s") ?? sp.get("utm_source") ?? "").trim();
    if (VALID_SRC.test(raw)) {
      const clean = raw.toLowerCase();
      try {
        window.sessionStorage?.setItem(SRC_KEY, clean);
      } catch {
        // Private browsing / restricted storage
      }
      return clean;
    }
    const cached = window.sessionStorage?.getItem(SRC_KEY) ?? "";
    return VALID_SRC.test(cached) ? cached.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

/** Initialize GA4 (gtag.js) or GTM once on startup when configured via `VITE_GA4_ID`. */
export function initAnalytics(): void {
  if (!isTrackableBrowser()) return;
  if (window.__UT_GA4_INITIALIZED__) return;
  if (!IS_GA4_ID && !IS_GTM_ID) return;

  window.__UT_GA4_INITIALIZED__ = true;
  window.dataLayer = window.dataLayer || [];
  const src = getAttributionSource();

  if (IS_GA4_ID) {
    if (typeof window.gtag !== "function") {
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer!.push(args);
      };
      window.gtag("js", new Date());
      const cfg: Record<string, EventParamValue> = {
        anonymize_ip: true,
        send_page_view: true,
      };
      if (src) {
        cfg.ut_src = src;
        cfg.campaign_source = src;
        window.gtag("set", "user_properties", { ut_src: src });
      }
      window.gtag("config", RAW_GA4_ID, cfg);
    }
    const existing = document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${RAW_GA4_ID}"]`);
    if (!existing) {
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(RAW_GA4_ID)}`;
      document.head.appendChild(s);
    }
    return;
  }

  if (IS_GTM_ID) {
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js", ...(src ? { ut_src: src } : {}) });
    const existing = document.querySelector(`script[src*="googletagmanager.com/gtm.js?id=${RAW_GA4_ID}"]`);
    if (!existing) {
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(RAW_GA4_ID)}`;
      document.head.appendChild(s);
    }
  }
}

/** Emit a structured GA4 custom event (works with both direct gtag.js and GTM dataLayer). */
export function trackEvent(name: string, params: Record<string, EventParamValue | undefined> = {}): void {
  if (!isTrackableBrowser()) return;
  const clean: Record<string, EventParamValue> = {};
  const src = getAttributionSource();
  if (src) clean.ut_src = src;
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) clean[k] = v;
  }
  if (typeof window.gtag === "function") {
    window.gtag("event", name, clean);
    return;
  }
  if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push({ event: name, ...clean });
  }
}
