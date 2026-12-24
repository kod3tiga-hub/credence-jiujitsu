type ImagePreset = "content";

const PRESETS: Record<ImagePreset, { maxDim: number; quality: number }> = {
  content: { maxDim: 1400, quality: 0.85 },
};

export async function convertToWebP(input: File | Blob, preset: ImagePreset): Promise<File> {
  const originalName = input instanceof File ? input.name : `image-${Date.now()}`;
  const webpName = originalName.replace(/\.[^.]+$/, "") + ".webp";
  const { maxDim, quality } = PRESETS[preset];

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(input);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * scale);
        const h = Math.round(img.naturalHeight * scale);

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) { resolve(fallback(input, webpName)); return; }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) { resolve(fallback(input, webpName)); return; }
            resolve(new File([blob], webpName, { type: "image/webp" }));
          },
          "image/webp",
          quality,
        );
      } catch { resolve(fallback(input, webpName)); }
    };

    img.onerror = () => { URL.revokeObjectURL(objectUrl); resolve(fallback(input, webpName)); };
    img.src = objectUrl;
  });
}

function fallback(input: File | Blob, name: string): File {
  return input instanceof File ? input : new File([input], name, { type: "image/webp" });
}
