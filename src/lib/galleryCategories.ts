/** Gallery data rules shared by the `/gallery` page and the homepage Gallery section. */

export type GalleryItem = {
  id: string;
  image_url: string;
  title: string | null;
  description: string | null;
  category: string | null;
};

export type GalleryCategory = { value: string; label: string; count: number };

export const formatCategoryLabel = (value: string) =>
  value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// Each tile spans a fixed number of 10px grid rows so the grid stays controlled and
// cropped (object-cover) instead of ragged natural heights.
export const TILE_SPAN_PATTERN = [15, 20, 17, 22, 14, 18, 24, 16, 19];

/** "All Photos" first, then one entry per category that has a photo, with its count. */
export function buildGalleryCategories(items: GalleryItem[]): GalleryCategory[] {
  const counts: Record<string, number> = {};
  items.forEach((item) => {
    const cat = item.category || "";
    if (!cat) return;
    counts[cat] = (counts[cat] || 0) + 1;
  });
  return [
    { value: "all", label: "All Photos", count: items.length },
    ...Object.entries(counts).map(([value, count]) => ({ value, label: formatCategoryLabel(value), count })),
  ];
}

export const filterGalleryByCategory = (items: GalleryItem[], category: string) =>
  category === "all" ? items : items.filter((item) => item.category === category);
