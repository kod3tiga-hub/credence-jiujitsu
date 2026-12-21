/**
 * Upload options for a file stored under a path that is new every time (a timestamp or random name)
 * and never overwritten.
 *
 * Supabase sends a file's `cacheControl` as its `Cache-Control` header, and its default is one
 * hour, so every repeat visit would download every photo again. A path that never changes can be kept
 * for a year. `upsert: false` is part of the promise: the upload fails instead of replacing a file
 * a visitor may already have cached.
 *
 * Never use this for a path that is written again under the same name - a visitor would keep seeing
 * the old file for up to a year.
 */
export const NEW_PATH_UPLOAD = { cacheControl: "31536000", upsert: false } as const;
