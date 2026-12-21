/**
 * Links shared on Instagram, Facebook (and some WhatsApp, TikTok and LINE builds) open in the
 * app's own browser - an embedded webview. Google refuses to sign anyone in from an embedded
 * webview ("disallowed_useragent"), so the sign-up hides Continue with Google there, points to
 * email sign-up, and explains how to open the page in the phone's own browser.
 *
 * WhatsApp on Android and iOS usually hands links to Chrome Custom Tabs / Safari View, which
 * Google accepts and which carry the normal browser's user agent - those are not flagged.
 */

export type InAppBrowser = "instagram" | "facebook" | "whatsapp" | "tiktok" | "line";

const PATTERNS: readonly [InAppBrowser, RegExp][] = [
  ["instagram", /\bInstagram\b/i],
  ["facebook", /\bFBAN\/|\bFBAV\/|\bFB_IAB\b|\bFBIOS\b|\[FB/i],
  ["whatsapp", /\bWhatsApp\b/i],
  ["tiktok", /\bmusical_ly\b|\bBytedanceWebview\b|\bTikTok\b/i],
  ["line", /\bLine\/\d/],
];

export function detectInAppBrowser(userAgent: string | null | undefined): InAppBrowser | null {
  if (!userAgent) return null;
  return PATTERNS.find(([, re]) => re.test(userAgent))?.[0] ?? null;
}

export function currentInAppBrowser(): InAppBrowser | null {
  try {
    return typeof navigator === "undefined" ? null : detectInAppBrowser(navigator.userAgent);
  } catch {
    return null;
  }
}

export const IN_APP_BROWSER_NAME: Record<InAppBrowser, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  line: "LINE",
};

export function isAndroid(userAgent: string | null | undefined): boolean {
  return !!userAgent && /\bAndroid\b/i.test(userAgent);
}

/**
 * An Android intent link that opens `url` in Chrome (Chrome falls back to the default browser
 * when it is missing). iOS has no such link: the page tells the person which menu to use.
 */
export function androidChromeIntent(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;end`;
  } catch {
    return null;
  }
}
