// OneSignal web push service worker. Must stay at the site root (scope "/"); Vercel serves
// it from the filesystem before the app.html rewrite. See src/lib/pushNotifications.ts.
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
