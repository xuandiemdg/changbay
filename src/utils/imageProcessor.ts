import type { ScanMode } from "../types/passenger";

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? "");
      const commaIdx = res.indexOf(",");
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không thể giải mã tệp ảnh."));
    img.src = url;
  });
}

export async function prepareImageForScan(
  file: File,
  mode: ScanMode
): Promise<{ mimeType: string; base64: string }> {
  const isJpeg =
    file.type === "image/jpeg" ||
    file.type === "image/jpg" ||
    /\.jpe?g$/i.test(file.name);

  // Skip compression in fast mode when JPEG is already small
  if (mode === "fast" && isJpeg && file.size > 0 && file.size <= 320 * 1024) {
    const base64 = await readBlobAsBase64(file);
    return { mimeType: "image/jpeg", base64 };
  }

  const maxDimension = mode === "detailed" ? 1600 : 960;
  const quality = mode === "detailed" ? 0.92 : 0.82;

  const objectUrl = URL.createObjectURL(file);
  try {
    let width = 0;
    let height = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        width = bitmap.width;
        height = bitmap.height;
        drawable = bitmap;
      } catch {
        const img = await loadImageElement(objectUrl);
        width = img.naturalWidth || img.width;
        height = img.naturalHeight || img.height;
        drawable = img;
      }
    } else {
      const img = await loadImageElement(objectUrl);
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawable = img;
    }

    const largestSide = Math.max(width, height);
    // If JPEG is already within target dimension & reasonable size, skip re-encoding
    if (isJpeg && largestSide <= maxDimension && file.size <= 650 * 1024) {
      if ("close" in drawable && typeof drawable.close === "function") {
        drawable.close();
      }
      const base64 = await readBlobAsBase64(file);
      return { mimeType: "image/jpeg", base64 };
    }

    const scale = largestSide > maxDimension ? maxDimension / largestSide : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const base64 = await readBlobAsBase64(file);
      return { mimeType: file.type || "image/jpeg", base64 };
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(drawable, 0, 0, targetW, targetH);

    if ("close" in drawable && typeof drawable.close === "function") {
      drawable.close();
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Không thể nén ảnh."));
        },
        "image/jpeg",
        quality
      );
    });

    const base64 = await readBlobAsBase64(blob);
    return { mimeType: "image/jpeg", base64 };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
