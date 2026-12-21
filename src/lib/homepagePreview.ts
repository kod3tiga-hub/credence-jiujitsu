export const HOMEPAGE_PREVIEW_DESIGN_WIDTH = 1440;

export function getHomepagePreviewGeometry(containerWidth: number) {
  const safeContainerWidth =
    Number.isFinite(containerWidth) && containerWidth > 0
      ? containerWidth
      : HOMEPAGE_PREVIEW_DESIGN_WIDTH;

  return {
    designWidth: HOMEPAGE_PREVIEW_DESIGN_WIDTH,
    scale: Math.min(1, safeContainerWidth / HOMEPAGE_PREVIEW_DESIGN_WIDTH),
  };
}
