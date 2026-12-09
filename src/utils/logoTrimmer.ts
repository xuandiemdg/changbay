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
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = "anonymous";
    }

    img.onload = async () => {
      try {
        if (typeof img.decode === "function") {
          await img.decode().catch(() => {});
        }
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) {
          resolve(src);
          return;
        }

        // Downscale oversized 4000px logos before pixel scanning so mobile Safari
        // stays well below canvas backing-store memory limits.
        const maxScanDim = 640;
        const scale = Math.min(1, maxScanDim / Math.max(natW, natH));
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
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

        // Never cache or return an empty/blank canvas if scan found no visible pixels
        if (maxX < minX || maxY < minY) {
          resolve(src);
          return;
        }

        const pad = Math.max(2, Math.round(Math.min(w, h) * 0.02));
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
        let visibleCount = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i] >= 246 && px[i + 1] >= 246 && px[i + 2] >= 246) {
            px[i + 3] = 0;
          } else if (px[i + 3] > 20) {
            visibleCount++;
          }
        }

        if (visibleCount === 0) {
          resolve(src);
          return;
        }

        outCtx.putImageData(outImgData, 0, 0);

        const dataUrl = outCanvas.toDataURL("image/png");
        if (!dataUrl || dataUrl === "data:,") {
          resolve(src);
          return;
        }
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
