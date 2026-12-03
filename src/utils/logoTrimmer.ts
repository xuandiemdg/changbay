const logoTrimCache = new Map<string, string>();
const pendingTrimPromises = new Map<string, Promise<string>>();

/**
 * Loads an airline logo from public assets, trims outer whitespace margins
 * (important for VN, SPA, VJ logos), and caches an inline PNG Data URL so
 * export to 2.5x PNG and Zalo clipboard copy remain crisp and race-free.
 */
export async function getTrimmedLogoUrl(src: string): Promise<string> {
  if (!src) return "";
  const cached = logoTrimCache.get(src);
  if (cached) return cached;

  const existing = pendingTrimPromises.get(src);
  if (existing) return existing;

  const task = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(src);
          return;
        }

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, w, h);

        let minX = w;
        let minY = h;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];

            const isNearWhite = r >= 244 && g >= 244 && b >= 244;
            if (a > 18 && !isNearWhite) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX < minX || maxY < minY) {
          const fallbackUrl = canvas.toDataURL("image/png");
          logoTrimCache.set(src, fallbackUrl);
          resolve(fallbackUrl);
          return;
        }

        const pad = Math.max(2, Math.round(Math.min(w, h) * 0.015));
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
        const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

        const outCanvas = document.createElement("canvas");
        outCanvas.width = cropW;
        outCanvas.height = cropH;
        const outCtx = outCanvas.getContext("2d");
        if (!outCtx) {
          resolve(src);
          return;
        }

        outCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

        // Convert pure near-white background pixels on JPG logos into transparent
        // so logos blend cleanly on both light and white card frames
        const outImgData = outCtx.getImageData(0, 0, cropW, cropH);
        const px = outImgData.data;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i] >= 246 && px[i + 1] >= 246 && px[i + 2] >= 246) {
            px[i + 3] = 0;
          }
        }
        outCtx.putImageData(outImgData, 0, 0);

        const dataUrl = outCanvas.toDataURL("image/png");
        logoTrimCache.set(src, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });

  pendingTrimPromises.set(src, task);
  return task;
}
