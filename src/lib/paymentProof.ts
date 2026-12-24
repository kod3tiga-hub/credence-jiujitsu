/**
 * How a payment proof (membership payment or merch order) is previewed. A proof is a photo or a
 * PDF; the PDF is shown inside the page from a `blob:` copy, so the storage address never shows.
 */

export type ProofPreviewKind = "none" | "image" | "pdf";

/** The private buckets proofs live in (a competition result's proof photo too). */
export const PROOF_BUCKETS = ["payment-proofs", "merch-payment-proofs", "competition-proofs"] as const;
export type ProofBucket = (typeof PROOF_BUCKETS)[number];

/** How long a link made to show a proof stays valid. */
export const PROOF_LINK_SECONDS = 300;

/**
 * What the database stores for a proof: `<bucket>/<path>`, never a signed URL. A stored link could
 * be opened by anyone holding it for a year, past any RLS or revoked grant.
 */
export const proofReference = (bucket: ProofBucket, path: string) => `${bucket}/${path}`;

/** Null for anything else (an outside address is shown as it is). */
export function proofStorageRef(value?: string | null): { bucket: ProofBucket; path: string } | null {
  if (!value) return null;
  const bucketGroup = PROOF_BUCKETS.join("|");
  const ref = new RegExp(`^(${bucketGroup})/([^?#]+)$`).exec(value);
  const signed = new RegExp(`/storage/v1/object/(?:sign|public|authenticated)/(${bucketGroup})/([^?#]+)`).exec(value);
  const match = ref ?? signed;
  if (!match) return null;
  let path = match[2];
  try {
    path = decodeURIComponent(path);
  } catch {
    // A malformed escape keeps the raw path.
  }
  return { bucket: match[1] as ProofBucket, path };
}

/** A proof URL whose path ends in `.pdf` (a signed URL's `?token=…` is ignored). */
export const isPdfUrl = (url?: string | null) => !!url && /\.pdf($|[?#])/i.test(url);

export function proofPreviewKind(url?: string | null): ProofPreviewKind {
  if (!url) return "none";
  return isPdfUrl(url) ? "pdf" : "image";
}

/**
 * The address the in-page viewer opens: the PDF fitted to the frame's width, without the
 * thumbnail sidebar (Chrome's viewer reads these from the fragment; other browsers ignore them).
 */
export const pdfViewerUrl = (objectUrl: string) => `${objectUrl}#view=FitH&navpanes=0`;

/** The file name a Download saves as: the stored name, else a plain fallback. */
export function proofFileName(url?: string | null, fallback = "payment-proof.pdf"): string {
  if (!url) return fallback;
  const path = url.split(/[?#]/)[0];
  const last = path.slice(path.lastIndexOf("/") + 1);
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // A malformed escape keeps the raw segment.
  }
  name = name.replace(/[\\/:*?"<>|]/g, "_").trim();
  if (!name) return fallback;
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}
