/**
 * Returns the image URL for a class. No bundled stock fallback -
 * if no image is set, returns an empty string and the caller should
 * simply not render an image (or show a neutral placeholder).
 */
export function getClassImage(_classType: string, imageUrl?: string | null): string {
  return imageUrl || "";
}
