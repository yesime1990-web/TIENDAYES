import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FittingPrintAlign } from '../../types';
import { AuthorArtworkSvg } from '../AuthorArtworks';
import { isSafeMediaUrl } from '../../lib/format';

export interface MaskedShirtLayerProps {
  baseImageUrl?: string | null;
  maskUrl?: string | null;
  recolorHex?: string | null;
  baseFitMode?: 'cover-top' | 'contain';
  enabled?: boolean;
}

export interface FabricPrintCanvasProps {
  baseImageUrl?: string | null;
  baseFitMode?: 'cover-top' | 'contain';
  maskUrl?: string | null;
  recolorHex?: string | null;
  enableMaskRecolor?: boolean;
  artworkUrl?: string | null;
  artworkKey?: string;
  artworkTitle?: string;
  onDark?: boolean;
  watermarked?: boolean;
  preserveOriginalColors?: boolean;
  box: { top: number; left: number; width: number; height: number };
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  align: FittingPrintAlign;
  blendOnLight: boolean;
  customText?: string;
  textColor?: string;
  textFont?: 'serif' | 'sans' | 'mono';
  customTextFontFamily?: string;
  customTextSize?: number;
  customTextAlign?: FittingPrintAlign;
  customTextBold?: boolean;
  customTextItalic?: boolean;
  showText?: boolean;
}

const ALIGN_SHIFT: Record<FittingPrintAlign, number> = {
  left: -8,
  center: 0,
  right: 8,
};

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Allow CORS sampling on remote URLs without breaking same-origin/data URLs
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cw: number,
  ch: number,
  fitMode: 'cover-top' | 'contain'
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  if (fitMode === 'contain') {
    const pad = Math.min(cw, ch) * 0.04;
    const availW = cw - pad * 2;
    const availH = ch - pad * 2;
    const ratio = Math.min(availW / iw, availH / ih);
    const dw = iw * ratio;
    const dh = ih * ratio;
    ctx.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    return;
  }

  // cover-top: matches Tailwind `object-cover object-top`
  const ratio = Math.max(cw / iw, ch / ih);
  const sw = cw / ratio;
  const sh = ch / ratio;
  const sx = Math.max(0, (iw - sw) / 2);
  ctx.drawImage(img, sx, 0, sw, sh, 0, 0, cw, ch);
}

/**
 * Client-side masked garment recoloring layer.
 * Supports both transparent PNG alpha masks and grayscale white-on-black masks.
 * Only pixels inside the shirt mask are recolored, preserving real fabric luminance,
 * folds, shadows, creases, and texture while leaving face, hair, skin, and background untouched.
 */
export const MaskedShirtLayer: React.FC<MaskedShirtLayerProps> = ({
  baseImageUrl,
  maskUrl,
  recolorHex,
  baseFitMode = 'cover-top',
  enabled = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);

  const safeBaseUrl = useMemo(
    () => (baseImageUrl && isSafeMediaUrl(baseImageUrl) ? baseImageUrl : null),
    [baseImageUrl]
  );
  const safeMaskUrl = useMemo(
    () => (maskUrl && isSafeMediaUrl(maskUrl) ? maskUrl : null),
    [maskUrl]
  );
  const targetRgb = useMemo(() => (recolorHex ? parseHexRgb(recolorHex) : null), [recolorHex]);

  useEffect(() => {
    let cancelled = false;
    if (!enabled || !safeBaseUrl || !safeMaskUrl || !targetRgb) {
      setReady(false);
      return;
    }

    const runRecolor = async () => {
      try {
        const [baseImg, maskImg] = await Promise.all([
          loadImage(safeBaseUrl),
          loadImage(safeMaskUrl),
        ]);
        if (cancelled) return;

        const outCanvas = canvasRef.current;
        if (!outCanvas) return;

        const stageW = 540;
        const stageH = 720;

        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = stageW;
        baseCanvas.height = stageH;
        const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
        if (!baseCtx) return;
        drawFittedImage(baseCtx, baseImg, stageW, stageH, baseFitMode);

        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = stageW;
        maskCanvas.height = stageH;
        const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
        if (!maskCtx) return;
        maskCtx.clearRect(0, 0, stageW, stageH);
        drawFittedImage(maskCtx, maskImg, stageW, stageH, baseFitMode);

        const baseData = baseCtx.getImageData(0, 0, stageW, stageH).data;
        const maskData = maskCtx.getImageData(0, 0, stageW, stageH).data;

        // Detect whether mask is an alpha cutout mask or a grayscale luminance mask
        let transparentCount = 0;
        let opaqueCount = 0;
        const sampleStep = 16;
        for (let i = 0; i < maskData.length; i += 4 * sampleStep) {
          if (maskData[i + 3] < 24) transparentCount++;
          else if (maskData[i + 3] > 230) opaqueCount++;
        }
        const totalSampled = transparentCount + opaqueCount || 1;
        const useAlphaMask = transparentCount / totalSampled > 0.08;

        const pixelCount = stageW * stageH;
        const rawMask = new Float32Array(pixelCount);

        let weightedLumSum = 0;
        let weightSum = 0;
        let minLum = 1;
        let maxLum = 0;

        for (let p = 0; p < pixelCount; p++) {
          const i = p * 4;
          const m = useAlphaMask
            ? maskData[i + 3] / 255
            : ((0.299 * maskData[i] + 0.587 * maskData[i + 1] + 0.114 * maskData[i + 2]) / 255) *
              (maskData[i + 3] / 255);
          const cleanM = m < 0.04 ? 0 : m > 0.96 ? 1 : m;
          rawMask[p] = cleanM;
          if (cleanM > 0.5) {
            const lum = (0.299 * baseData[i] + 0.587 * baseData[i + 1] + 0.114 * baseData[i + 2]) / 255;
            weightedLumSum += lum * cleanM;
            weightSum += cleanM;
            if (lum < minLum) minLum = lum;
            if (lum > maxLum) maxLum = lum;
          }
        }

        if (weightSum < 10) {
          if (!cancelled) setReady(false);
          return;
        }

        // Subtle 1px edge feathering so shirt seam edges never look jagged
        const featheredMask = new Float32Array(pixelCount);
        for (let y = 0; y < stageH; y++) {
          for (let x = 0; x < stageW; x++) {
            const p = y * stageW + x;
            const c = rawMask[p];
            if (c === 0 || c === 1) {
              // Only feather boundary pixels
              const l = x > 0 ? rawMask[p - 1] : c;
              const r = x < stageW - 1 ? rawMask[p + 1] : c;
              const u = y > 0 ? rawMask[p - stageW] : c;
              const d = y < stageH - 1 ? rawMask[p + stageW] : c;
              if (l !== c || r !== c || u !== c || d !== c) {
                featheredMask[p] = c * 0.5 + (l + r + u + d) * 0.125;
              } else {
                featheredMask[p] = c;
              }
            } else {
              featheredMask[p] = c;
            }
          }
        }

        const meanLum = Math.max(0.08, weightedLumSum / weightSum);
        const lumSpread = Math.max(0.18, maxLum - minLum);
        const [tr, tg, tb] = targetRgb;
        const targetLum = (0.299 * tr + 0.587 * tg + 0.114 * tb) / 255;

        const outImg = baseCtx.createImageData(stageW, stageH);
        const out = outImg.data;

        for (let p = 0; p < pixelCount; p++) {
          const alphaM = featheredMask[p];
          if (alphaM <= 0.01) continue;

          const i = p * 4;
          const r0 = baseData[i];
          const g0 = baseData[i + 1];
          const b0 = baseData[i + 2];
          const srcLum = (0.299 * r0 + 0.587 * g0 + 0.114 * b0) / 255;

          // Relative luminance ratio preserves real folds, creases, highlights & cotton weave
          const relRatio = srcLum / meanLum;
          const contrastDelta = (srcLum - meanLum) / lumSpread;

          // Adapt curve gently for very dark or very light target fabrics so folds stay legible
          let rr: number;
          let gg: number;
          let bb: number;

          if (targetLum < 0.2) {
            // Deep/black fabrics: retain crisp specular highlights on folds without washing out
            const lift = Math.max(0, contrastDelta) * 48;
            const shade = Math.max(0.28, Math.min(1.55, Math.pow(relRatio, 1.15)));
            rr = tr * shade + lift * 0.92;
            gg = tg * shade + lift * 0.92;
            bb = tb * shade + lift * 0.96;
          } else if (targetLum > 0.8) {
            // Ivory/white fabrics: retain soft shadow depth inside creases
            const shade = Math.max(0.58, Math.min(1.08, Math.pow(relRatio, 0.92)));
            const microGrain = (srcLum - meanLum) * 28;
            rr = tr * shade + microGrain;
            gg = tg * shade + microGrain;
            bb = tb * shade + microGrain;
          } else {
            // Mid-tone fabrics: natural multiplicative + subtle highlight preservation
            const shade = Math.max(0.35, Math.min(1.42, Math.pow(relRatio, 1.02)));
            const spec = Math.max(0, relRatio - 1.16) * 52;
            rr = tr * shade + spec;
            gg = tg * shade + spec;
            bb = tb * shade + spec;
          }

          out[i] = Math.max(0, Math.min(255, Math.round(rr)));
          out[i + 1] = Math.max(0, Math.min(255, Math.round(gg)));
          out[i + 2] = Math.max(0, Math.min(255, Math.round(bb)));
          out[i + 3] = Math.max(0, Math.min(255, Math.round(alphaM * 255)));
        }

        if (cancelled) return;
        outCanvas.width = stageW;
        outCanvas.height = stageH;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) return;
        outCtx.clearRect(0, 0, stageW, stageH);
        outCtx.putImageData(outImg, 0, 0);
        setReady(true);
      } catch {
        if (!cancelled) setReady(false);
      }
    };

    runRecolor();

    return () => {
      cancelled = true;
    };
  }, [enabled, safeBaseUrl, safeMaskUrl, targetRgb, baseFitMode]);

  if (!enabled || !safeBaseUrl || !safeMaskUrl || !targetRgb) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full transition-opacity duration-150 ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  );
};

/**
 * Surface-aware fabric print preview compositor.
 * Reads real luminance and crease gradients from the garment/model photo on an offscreen canvas
 * and subtly displaces + shades the artwork so it sits inside the fabric rather than floating flat.
 * Preserves original RGB hue/saturation, PNG transparency, and never alters original source files.
 */
export const FabricPrintCanvas: React.FC<FabricPrintCanvasProps> = ({
  baseImageUrl,
  baseFitMode = 'cover-top',
  maskUrl,
  recolorHex,
  enableMaskRecolor = false,
  artworkUrl,
  artworkKey,
  artworkTitle = 'Diseño YES',
  onDark = false,
  watermarked = false,
  preserveOriginalColors = true,
  box,
  offsetX,
  offsetY,
  scale,
  rotation,
  align,
  blendOnLight,
  customText,
  textColor,
  textFont = 'serif',
  customTextFontFamily,
  customTextSize = 13,
  customTextAlign = 'center',
  customTextBold = false,
  customTextItalic = false,
  showText = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);

  const safeArtworkUrl = useMemo(
    () => (artworkUrl && isSafeMediaUrl(artworkUrl) ? artworkUrl : null),
    [artworkUrl]
  );

  const safeBaseUrl = useMemo(
    () => (baseImageUrl && isSafeMediaUrl(baseImageUrl) ? baseImageUrl : null),
    [baseImageUrl]
  );

  const alignShift = ALIGN_SHIFT[align] || 0;
  const finalTop = box.top + offsetY;
  const finalLeft = box.left + offsetX + alignShift;
  const clampedScale = Math.max(0.35, Math.min(1.5, scale || 1));

  // Slightly enlarge canvas bleed around the print box so rotations never clip
  const bleedPct = 0.24;
  const compLeft = finalLeft - box.width * bleedPct;
  const compTop = finalTop - box.height * bleedPct;
  const compWidth = box.width * (1 + bleedPct * 2);
  const compHeight = box.height * (1 + bleedPct * 2);

  useEffect(() => {
    let cancelled = false;

    if (!safeArtworkUrl || !safeBaseUrl) {
      setCanvasReady(false);
      return;
    }

    const runComposite = async () => {
      try {
        const [baseImg, artImg] = await Promise.all([
          loadImage(safeBaseUrl),
          loadImage(safeArtworkUrl),
        ]);
        if (cancelled) return;

        const outCanvas = canvasRef.current;
        if (!outCanvas) return;

        // Logical 3:4 stage reference coordinates for accurate fabric sampling
        const stageW = 540;
        const stageH = 720;

        const pxLeft = Math.round((compLeft / 100) * stageW);
        const pxTop = Math.round((compTop / 100) * stageH);
        const pxW = Math.max(48, Math.round((compWidth / 100) * stageW));
        const pxH = Math.max(48, Math.round((compHeight / 100) * stageH));

        // 1. Sample underlying garment/model fabric region
        const bgCanvas = document.createElement('canvas');
        bgCanvas.width = stageW;
        bgCanvas.height = stageH;
        const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });
        if (!bgCtx) return;

        bgCtx.fillStyle = blendOnLight ? '#EFECE6' : '#242320';
        bgCtx.fillRect(0, 0, stageW, stageH);
        drawFittedImage(bgCtx, baseImg, stageW, stageH, baseFitMode);

        const bgPixels = new Float32Array(pxW * pxH);
        const bgData = bgCtx.getImageData(0, 0, stageW, stageH).data;

        let lumSum = 0;
        let lumCount = 0;
        for (let y = 0; y < pxH; y++) {
          const sy = Math.max(0, Math.min(stageH - 1, pxTop + y));
          for (let x = 0; x < pxW; x++) {
            const sx = Math.max(0, Math.min(stageW - 1, pxLeft + x));
            const i = (sy * stageW + sx) * 4;
            const lum = (0.299 * bgData[i] + 0.587 * bgData[i + 1] + 0.114 * bgData[i + 2]) / 255;
            bgPixels[y * pxW + x] = lum;
            if (x > pxW * 0.2 && x < pxW * 0.8 && y > pxH * 0.2 && y < pxH * 0.8) {
              lumSum += lum;
              lumCount++;
            }
          }
        }
        const meanLum = lumCount > 0 ? Math.max(0.12, lumSum / lumCount) : 0.5;

        // Mild box blur on luminance map to separate garment folds from camera noise
        const smoothLum = new Float32Array(pxW * pxH);
        const blurRadius = 2;
        for (let y = 0; y < pxH; y++) {
          for (let x = 0; x < pxW; x++) {
            let sum = 0;
            let count = 0;
            for (let by = -blurRadius; by <= blurRadius; by++) {
              const ny = Math.max(0, Math.min(pxH - 1, y + by));
              for (let bx = -blurRadius; bx <= blurRadius; bx++) {
                const nx = Math.max(0, Math.min(pxW - 1, x + bx));
                sum += bgPixels[ny * pxW + nx];
                count++;
              }
            }
            smoothLum[y * pxW + x] = sum / count;
          }
        }

        // 2. Render transformed artwork preserving exact aspect ratio, colors & transparency
        const artCanvas = document.createElement('canvas');
        artCanvas.width = pxW;
        artCanvas.height = pxH;
        const artCtx = artCanvas.getContext('2d', { willReadFrequently: true });
        if (!artCtx) return;

        const baseDrawW = (box.width / 100) * stageW * clampedScale * 0.82;
        const baseDrawH = (box.height / 100) * stageH * clampedScale * 0.82;
        const aw = artImg.naturalWidth || artImg.width || 1;
        const ah = artImg.naturalHeight || artImg.height || 1;
        const fitRatio = Math.min(baseDrawW / aw, baseDrawH / ah);
        const drawW = aw * fitRatio;
        const drawH = ah * fitRatio;

        artCtx.save();
        artCtx.translate(pxW / 2, pxH / 2);
        artCtx.rotate((rotation * Math.PI) / 180);
        // Subtle natural horizontal curvature feel when aligned left/right
        if (align === 'left') {
          artCtx.transform(0.97, 0.018, 0, 1, 0, 0);
        } else if (align === 'right') {
          artCtx.transform(0.97, -0.018, 0, 1, 0, 0);
        }
        artCtx.imageSmoothingEnabled = true;
        artCtx.imageSmoothingQuality = 'high';
        artCtx.drawImage(artImg, -drawW / 2, -drawH / 2, drawW, drawH);
        artCtx.restore();

        const srcData = artCtx.getImageData(0, 0, pxW, pxH).data;
        const outImg = artCtx.createImageData(pxW, pxH);
        const out = outImg.data;

        // 3. Surface-aware fold displacement + subtle luminance shading
        // When preserveOriginalColors is true, keep exact original RGB hues and crisp transparency.
        const dispStrength = preserveOriginalColors ? 1.8 : 3.2;
        for (let y = 0; y < pxH; y++) {
          const yNorm = (y / pxH) * 2 - 1;
          for (let x = 0; x < pxW; x++) {
            const xNorm = (x / pxW) * 2 - 1;
            const idx = y * pxW + x;

            const lx1 = smoothLum[y * pxW + Math.min(pxW - 1, x + 2)];
            const lx0 = smoothLum[y * pxW + Math.max(0, x - 2)];
            const ly1 = smoothLum[Math.min(pxH - 1, y + 2) * pxW + x];
            const ly0 = smoothLum[Math.max(0, y - 2) * pxW + x];
            const gradX = lx1 - lx0;
            const gradY = ly1 - ly0;

            const curveX = xNorm * xNorm * xNorm * (preserveOriginalColors ? 0.9 : 1.4);
            const curveY = (xNorm * xNorm) * yNorm * (preserveOriginalColors ? 0.7 : 1.1);

            const sx = Math.round(x - gradX * dispStrength * 2.2 - curveX);
            const sy = Math.round(y - gradY * dispStrength * 2.2 - curveY);
            if (sx < 0 || sx >= pxW || sy < 0 || sy >= pxH) continue;

            const sIdx = (sy * pxW + sx) * 4;
            const alpha = srcData[sIdx + 3];
            if (alpha < 4) continue;

            const oIdx = idx * 4;
            const r = srcData[sIdx];
            const g = srcData[sIdx + 1];
            const b = srcData[sIdx + 2];

            if (preserveOriginalColors) {
              // Ultra-gentle fold shading only, strictly preserving original artwork colors and saturation
              const localLum = smoothLum[idx];
              const relDelta = Math.max(-0.18, Math.min(0.12, (localLum - meanLum) / Math.max(0.24, meanLum)));
              const shadeFactor = Math.max(0.88, Math.min(1.06, 1 + relDelta * 0.28));
              out[oIdx] = Math.max(0, Math.min(255, Math.round(r * shadeFactor)));
              out[oIdx + 1] = Math.max(0, Math.min(255, Math.round(g * shadeFactor)));
              out[oIdx + 2] = Math.max(0, Math.min(255, Math.round(b * shadeFactor)));
              out[oIdx + 3] = alpha;
            } else {
              const localLum = smoothLum[idx];
              const relDelta = Math.max(-0.34, Math.min(0.24, (localLum - meanLum) / Math.max(0.22, meanLum)));
              const flankShade = 1 - Math.min(0.11, xNorm * xNorm * 0.085);
              const weave = ((x + y) % 2 === 0 ? 0.008 : -0.008) + ((x * 3 + y * 5) % 7 === 0 ? -0.006 : 0.004);
              const shadeFactor = Math.max(
                0.72,
                Math.min(1.1, (1 + relDelta * (blendOnLight ? 0.62 : 0.38)) * flankShade + weave)
              );
              const edgeCrease = Math.min(1, Math.hypot(gradX, gradY) * 2.4);
              const creaseShadow = 1 - edgeCrease * 0.06;
              const finalMul = shadeFactor * creaseShadow;

              out[oIdx] = Math.max(0, Math.min(255, Math.round(r * finalMul)));
              out[oIdx + 1] = Math.max(0, Math.min(255, Math.round(g * finalMul)));
              out[oIdx + 2] = Math.max(0, Math.min(255, Math.round(b * finalMul)));
              const baseInkOpacity = blendOnLight ? 0.94 : 0.95;
              out[oIdx + 3] = Math.max(0, Math.min(255, Math.round(alpha * baseInkOpacity)));
            }
          }
        }

        if (cancelled) return;

        outCanvas.width = pxW;
        outCanvas.height = pxH;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) return;
        outCtx.clearRect(0, 0, pxW, pxH);
        outCtx.putImageData(outImg, 0, 0);

        if (watermarked) {
          outCtx.save();
          outCtx.translate(pxW / 2, pxH / 2);
          outCtx.rotate(-0.38);
          outCtx.font = '600 10px "IBM Plex Mono", monospace';
          outCtx.textAlign = 'center';
          outCtx.fillStyle = blendOnLight ? 'rgba(20,20,19,0.16)' : 'rgba(250,250,250,0.18)';
          outCtx.fillText('© YES', 0, 3);
          outCtx.restore();
        }

        setCanvasReady(true);
      } catch {
        if (!cancelled) setCanvasReady(false);
      }
    };

    runComposite();

    return () => {
      cancelled = true;
    };
  }, [
    safeBaseUrl,
    safeArtworkUrl,
    baseFitMode,
    compLeft,
    compTop,
    compWidth,
    compHeight,
    box.width,
    box.height,
    clampedScale,
    rotation,
    align,
    blendOnLight,
    watermarked,
    preserveOriginalColors,
  ]);

  const fallbackTransform = [
    `perspective(760px)`,
    `rotateY(${align === 'left' ? 11 : align === 'right' ? -11 : 0}deg)`,
    `rotate(${rotation}deg)`,
    `scale(${clampedScale * 0.78})`,
  ].join(' ');

  const resolvedFontFamily = customTextFontFamily
    ? `"${customTextFontFamily}", sans-serif`
    : textFont === 'mono'
    ? 'IBM Plex Mono, monospace'
    : textFont === 'sans'
    ? 'Manrope, sans-serif'
    : 'Cormorant Garamond, serif';

  const justifyClass =
    customTextAlign === 'left'
      ? 'justify-start text-left'
      : customTextAlign === 'right'
      ? 'justify-end text-right'
      : 'justify-center text-center';

  const hasPrintOrText = Boolean(safeArtworkUrl || artworkKey || (showText && customText));

  return (
    <>
      {/* Optional masked shirt fabric recoloring layer (when enabled by caller) */}
      {enableMaskRecolor && (
        <MaskedShirtLayer
          baseImageUrl={baseImageUrl}
          maskUrl={maskUrl}
          recolorHex={recolorHex}
          baseFitMode={baseFitMode}
          enabled={enableMaskRecolor}
        />
      )}

      {/* Surface-aware HTML5 canvas overlay (for bitmap PNG/JPG/WEBP artwork on cors-clean photos) */}
      {safeArtworkUrl && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute transition-opacity duration-150 ${
            canvasReady ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            top: `${compTop}%`,
            left: `${compLeft}%`,
            width: `${compWidth}%`,
            height: `${compHeight}%`,
            mixBlendMode: preserveOriginalColors ? 'normal' : blendOnLight ? 'multiply' : 'normal',
          }}
        />
      )}

      {/* Fallback integrated layer for vector artwork or CORS-blocked remote images */}
      {hasPrintOrText && (safeArtworkUrl ? !canvasReady : Boolean(artworkKey)) && (
        <div
          className="pointer-events-none absolute flex flex-col items-center justify-center"
          style={{
            top: `${finalTop}%`,
            left: `${finalLeft}%`,
            width: `${box.width}%`,
            height: `${box.height}%`,
            transform: fallbackTransform,
            transformOrigin: 'center center',
            mixBlendMode: preserveOriginalColors ? 'normal' : blendOnLight ? 'multiply' : 'normal',
            opacity: preserveOriginalColors ? 1 : blendOnLight ? 0.89 : 0.94,
            filter: preserveOriginalColors
              ? 'none'
              : blendOnLight
              ? 'contrast(1.03) drop-shadow(0 1px 2px rgba(0,0,0,0.09))'
              : 'drop-shadow(0 2px 3px rgba(0,0,0,0.18))',
          }}
        >
          {safeArtworkUrl ? (
            <img
              src={safeArtworkUrl}
              alt={artworkTitle}
              draggable={false}
              className="w-full h-full object-contain"
            />
          ) : artworkKey ? (
            <AuthorArtworkSvg
              artworkKey={artworkKey}
              title={artworkTitle}
              onDark={onDark}
              watermarked={watermarked}
              className="w-full h-full"
            />
          ) : null}
        </div>
      )}

      {/* Optional custom text layered directly over the fabric area */}
      {showText && customText && (
        <div
          className={`pointer-events-none absolute flex items-end pb-1 ${justifyClass}`}
          style={{
            top: `${finalTop}%`,
            left: `${finalLeft}%`,
            width: `${box.width}%`,
            height: `${box.height}%`,
            transform: `rotate(${rotation}deg)`,
          }}
        >
          <span
            className="px-1.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.15)] leading-tight break-words max-w-full"
            style={{
              color: textColor || (blendOnLight ? '#141413' : '#F4F1EC'),
              fontFamily: resolvedFontFamily,
              fontSize: `${Math.max(10, Math.min(48, customTextSize))}px`,
              fontWeight: customTextBold ? 700 : 500,
              fontStyle: customTextItalic ? 'italic' : 'normal',
            }}
          >
            {customText}
          </span>
        </div>
      )}
    </>
  );
};
