import type { SignatureMark } from "@/services/registration/waiverService";

/** What the signature pad holds: the pad as a PNG data URL, or the typed full name. */
export type SignatureDraft = { kind: "drawn"; dataUrl: string } | { kind: "typed"; name: string };

/** A finished draft, or null while the pad is empty / the name too short. */
export function signatureReady(draft: SignatureDraft | null): draft is SignatureDraft {
  if (!draft) return false;
  return draft.kind === "drawn" ? draft.dataUrl.length > 0 : draft.name.trim().length >= 2;
}

/**
 * A `data:` URL as a Blob, decoded in place. Never `fetch(dataUrl)`: the site's CSP `connect-src`
 * (vercel.json) does not allow `data:`, so that fetch is refused in production and the waiver page
 * would wait forever. Do not add `data:` to the CSP instead.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || comma < 0) throw new Error("Not a data URL");
  const header = dataUrl.slice(5, comma);
  const body = dataUrl.slice(comma + 1);
  const type = header.split(";")[0] || "image/png";
  if (!/;base64$/i.test(header)) return new Blob([decodeURIComponent(body)], { type });
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** The draft as `signWaiver()` takes it (the PNG decoded from the pad's data URL). */
export async function signatureMark(draft: SignatureDraft): Promise<SignatureMark> {
  if (draft.kind === "typed") return { kind: "typed", name: draft.name.trim() };
  return { kind: "drawn", png: dataUrlToBlob(draft.dataUrl) };
}
