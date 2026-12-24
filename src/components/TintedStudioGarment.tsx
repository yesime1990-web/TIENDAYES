import React, { useEffect, useState } from 'react';
import { isSafeMediaUrl } from '../lib/format';

interface TintedStudioGarmentProps {
  src: string;
  colorHex: string;
  nativeHex?: string;
  alt?: string;
  className?: string;
}

interface MaskCacheEntry {
  width: number;
  height: number;
  origData: Uint8ClampedArray;
  mask: Float32Array; // 0 = background/label (keep original), 1 = shirt fabric (tint)
  refLum: number;
  refR: number;
  refG: number;
  refB: number;
}

const maskCache = new Map<string, Promise<MaskCacheEntry>>();
const tintedUrlCache = new Map<string, string>();

const ORIGINAL_CREAM_HEXES = new Set(['#f3efe7', '#f6e8d4', '#f4f1ec', '#efe8dc']);

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [243, 239, 231];
}

function getMedian(arr: number[]): number {
  if (arr.length === 0) return 220;
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function buildMask(src: string): Promise<MaskCacheEntry> {
  const cached = maskCache.get(src);
  if (cached) return cached;

  const promise = new Promise<MaskCacheEntry>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 760;
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / Math.max(iw, ih));
        const width = Math.max(1, Math.round(iw * scale));
        const height = Math.max(1, Math.round(ih * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('No 2D canvas context');
        ctx.drawImage(img, 0, 0, width, height);

        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        const origData = new Uint8ClampedArray(data);
        const total = width * height;

        // 1. Sample outer border (top, left, right strips) to identify studio backdrop
        const bgRs: number[] = [];
        const bgGs: number[] = [];
        const bgBs: number[] = [];
        const samplePixel = (x: number, y: number) => {
          const idx = (y * width + x) * 4;
          bgRs.push(data[idx]);
          bgGs.push(data[idx + 1]);
          bgBs.push(data[idx + 2]);
        };
        const edge = 3;
        for (let y = 0; y < height; y += 2) {
          for (let x = 0; x < edge; x++) {
            samplePixel(x, y);
            samplePixel(width - 1 - x, y);
          }
        }
        for (let x = 0; x < width; x += 2) {
          for (let y = 0; y < edge; y++) {
            samplePixel(x, y);
            samplePixel(x, height - 1 - y);
          }
        }
        const bgR = getMedian(bgRs);
        const bgG = getMedian(bgGs);
        const bgB = getMedian(bgBs);
        const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
        const bgWarm = bgR - bgB;
        const bgChroma = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);

        // 2. Sample center chest region to get reference shirt fabric color & luminance
        const shRs: number[] = [];
        const shGs: number[] = [];
        const shBs: number[] = [];
        const shLums: number[] = [];
        const cx0 = Math.floor(width * 0.35);
        const cx1 = Math.floor(width * 0.65);
        const cy0 = Math.floor(height * 0.35);
        const cy1 = Math.floor(height * 0.65);
        for (let y = cy0; y < cy1; y += 3) {
          for (let x = cx0; x < cx1; x += 3) {
            const idx = (y * width + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            shRs.push(r);
            shGs.push(g);
            shBs.push(b);
            shLums.push(0.299 * r + 0.587 * g + 0.114 * b);
          }
        }
        const refR = getMedian(shRs);
        const refG = getMedian(shGs);
        const refB = getMedian(shBs);
        const refLum = Math.max(120, getMedian(shLums));

        // 3. Border-connected BFS flood fill to mark exterior studio background + soft drop shadow
        const isBg = new Uint8Array(total);
        const queue = new Int32Array(total);
        let qHead = 0;
        let qTail = 0;

        const isBackgroundCandidate = (pIdx: number): boolean => {
          const i = pIdx * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const warmDelta = r - b - bgWarm;
          const lumDelta = lum - bgLum;
          const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          const isCloseNeutral = dist < 21 && warmDelta < 8 && lumDelta < 10;
          const isDropShadow = lum <= bgLum + 4 && warmDelta < 7 && Math.abs(chroma - bgChroma) < 11;
          return isCloseNeutral || isDropShadow;
        };

        const enqueue = (x: number, y: number) => {
          if (x < 0 || x >= width || y < 0 || y >= height) return;
          const p = y * width + x;
          if (isBg[p]) return;
          if (!isBackgroundCandidate(p)) return;
          isBg[p] = 1;
          queue[qTail++] = p;
        };

        for (let x = 0; x < width; x++) {
          enqueue(x, 0);
          enqueue(x, height - 1);
        }
        for (let y = 0; y < height; y++) {
          enqueue(0, y);
          enqueue(width - 1, y);
        }

        while (qHead < qTail) {
          const p = queue[qHead++];
          const x = p % width;
          const y = (p - x) / width;
          if (x > 0) enqueue(x - 1, y);
          if (x + 1 < width) enqueue(x + 1, y);
          if (y > 0) enqueue(x, y - 1);
          if (y + 1 < height) enqueue(x, y + 1);
        }

        // 4. Build soft shirt mask (excluding black YES M collar label at top center)
        const rawMask = new Float32Array(total);
        const lx0 = Math.floor(width * 0.4);
        const lx1 = Math.floor(width * 0.6);
        const ly0 = Math.floor(height * 0.04);
        const ly1 = Math.floor(height * 0.24);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const p = y * width + x;
            if (isBg[p]) {
              rawMask[p] = 0;
              continue;
            }
            const i = p * 4;
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            // Protect dark woven collar label + tiny white YES M lettering inside neckline
            if (x >= lx0 && x <= lx1 && y >= ly0 && y <= ly1 && lum < refLum * 0.36) {
              rawMask[p] = 0;
              continue;
            }
            rawMask[p] = 1;
          }
        }

        // 5. Tiny 1px feather blur on mask edges for anti-aliased studio silhouette
        const mask = new Float32Array(total);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const p = y * width + x;
            if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
              mask[p] = rawMask[p];
              continue;
            }
            const sum =
              rawMask[p] * 4 +
              rawMask[p - 1] +
              rawMask[p + 1] +
              rawMask[p - width] +
              rawMask[p + width];
            mask[p] = sum / 8;
          }
        }

        resolve({ width, height, origData, mask, refLum, refR, refG, refB });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Failed to load garment photo for tinting'));
    img.src = src;
  });

  maskCache.set(src, promise);
  return promise;
}

function renderTintedDataUrl(entry: MaskCacheEntry, colorHex: string): string {
  const { width, height, origData, mask, refLum } = entry;
  const [tr, tg, tb] = parseHexRgb(colorHex);
  const tLum = 0.299 * tr + 0.587 * tg + 0.114 * tb;
  const isDarkTarget = tLum < 85;
  const isVeryLightTarget = tLum > 235;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const out = ctx.createImageData(width, height);
  const dst = out.data;

  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    const oR = origData[i];
    const oG = origData[i + 1];
    const oB = origData[i + 2];
    const oA = origData[i + 3];
    const m = mask[p];

    if (m <= 0.01) {
      dst[i] = oR;
      dst[i + 1] = oG;
      dst[i + 2] = oB;
      dst[i + 3] = oA;
      continue;
    }

    const lum = 0.299 * oR + 0.587 * oG + 0.114 * oB;
    const rel = Math.max(0.28, Math.min(1.22, lum / refLum));

    let nR: number;
    let nG: number;
    let nB: number;

    if (isDarkTarget) {
      // Preserve cotton fold highlights & velvety dark depth so dark tees stay photographic
      const shade = Math.pow(rel, 1.35);
      const spec = Math.max(0, rel - 0.94) * 145;
      nR = tr * shade + spec * 0.6;
      nG = tg * shade + spec * 0.6;
      nB = tb * shade + spec * 0.65;
    } else if (isVeryLightTarget) {
      // Pure crisp white removing warm cream cast while retaining subtle shading folds
      const wShade = Math.min(255, Math.pow(rel, 1.08) * 246);
      nR = wShade;
      nG = wShade;
      nB = Math.min(255, wShade + 1);
    } else {
      // Midtone & vibrant dyes (Terracota, Mostaza, Petróleo, Arena, Oliva, Pizarra, Gris)
      const shade = Math.pow(rel, 1.15);
      const highlightLift = Math.max(0, rel - 1.0) * 60;
      nR = tr * shade + highlightLift;
      nG = tg * shade + highlightLift;
      nB = tb * shade + highlightLift;
    }

    dst[i] = Math.max(0, Math.min(255, oR * (1 - m) + nR * m));
    dst[i + 1] = Math.max(0, Math.min(255, oG * (1 - m) + nG * m));
    dst[i + 2] = Math.max(0, Math.min(255, oB * (1 - m) + nB * m));
    dst[i + 3] = oA;
  }

  ctx.putImageData(out, 0, 0);
  return canvas.toDataURL('image/png');
}

export const TintedStudioGarment: React.FC<TintedStudioGarmentProps> = ({
  src,
  colorHex,
  nativeHex,
  alt = 'Prenda YES',
  className = 'w-full h-full object-contain',
}) => {
  const normalizedHex = colorHex.trim().toLowerCase();
  const normalizedNative = nativeHex?.trim().toLowerCase();
  const isOriginal =
    (normalizedNative && normalizedHex === normalizedNative) ||
    (!normalizedNative && ORIGINAL_CREAM_HEXES.has(normalizedHex));
  const cacheKey = `${src}::${normalizedHex}`;

  const [displaySrc, setDisplaySrc] = useState<string>(() => {
    if (isOriginal) return src;
    return tintedUrlCache.get(cacheKey) || src;
  });

  useEffect(() => {
    if (!src || !isSafeMediaUrl(src)) return;
    if (isOriginal) {
      setDisplaySrc(src);
      return;
    }
    const hit = tintedUrlCache.get(cacheKey);
    if (hit) {
      setDisplaySrc(hit);
      return;
    }

    let cancelled = false;
    buildMask(src)
      .then((entry) => {
        if (cancelled) return;
        const dataUrl = renderTintedDataUrl(entry, normalizedHex);
        if (dataUrl) {
          tintedUrlCache.set(cacheKey, dataUrl);
          setDisplaySrc(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) setDisplaySrc(src);
      });

    return () => {
      cancelled = true;
    };
  }, [src, normalizedHex, isOriginal, cacheKey]);

  return (
    <img
      src={displaySrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      draggable={false}
    />
  );
};
