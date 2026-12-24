import React from 'react';
import type { GarmentSilhouette } from '../types';
import { isLightHex, isSafeMediaUrl } from '../lib/format';
import { AuthorArtworkSvg } from './AuthorArtworks';
import { TintedStudioGarment } from './TintedStudioGarment';

interface GarmentVisualProps {
  silhouette: GarmentSilhouette;
  colorHex: string;
  view?: 'front' | 'back' | 'sleeve';
  artworkKey?: string;
  uploadedArtworkUrl?: string;
  designPreviewUrl?: string;
  customText?: string;
  textColor?: string;
  textFont?: 'serif' | 'sans' | 'mono';
  textSize?: number;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  rotation?: number;
  watermarked?: boolean;
  className?: string;
  externalPhotoUrl?: string;
  tintPhoto?: boolean;
  nativePhotoHex?: string;
  allowOverlayOnPhoto?: boolean;
  alt?: string;
}

export const GarmentVisual: React.FC<GarmentVisualProps> = ({
  silhouette,
  colorHex,
  view = 'front',
  artworkKey,
  uploadedArtworkUrl,
  designPreviewUrl,
  customText,
  textColor,
  textFont = 'serif',
  textSize = 24,
  offsetX = 0,
  offsetY = 0,
  scale = 1,
  rotation = 0,
  watermarked = false,
  className = '',
  externalPhotoUrl,
  tintPhoto = false,
  nativePhotoHex,
  allowOverlayOnPhoto = false,
  alt = 'Prenda YES',
}) => {
  const hasExternalPhoto = Boolean(externalPhotoUrl && isSafeMediaUrl(externalPhotoUrl));
  if (hasExternalPhoto && !allowOverlayOnPhoto) {
    return (
      <div className={`relative w-full h-full flex items-center justify-center bg-[#FAF8F5] ${className}`}>
        {tintPhoto ? (
          <TintedStudioGarment src={externalPhotoUrl!} colorHex={colorHex} nativeHex={nativePhotoHex} alt={alt} />
        ) : (
          <img
            src={externalPhotoUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        )}
      </div>
    );
  }

  const isLight = isLightHex(colorHex);
  const strokeColor = isLight ? 'rgba(20,20,19,0.22)' : 'rgba(255,255,255,0.22)';
  const seamColor = isLight ? 'rgba(20,20,19,0.12)' : 'rgba(255,255,255,0.12)';
  const shadeId = `shade-${silhouette}-${colorHex.replace('#', '')}-${view}`;

  // Determine artwork print zone coordinates inside 320x360 canvas
  const getPrintZone = () => {
    if (view === 'sleeve') {
      return { top: '34%', left: '50%', width: '34%', height: '30%' };
    }
    switch (silhouette) {
      case 'crop_top':
        return { top: '42%', left: '50%', width: '34%', height: '26%' };
      case 'top_femenino':
        return { top: '45%', left: '50%', width: '34%', height: '30%' };
      case 'tote_bag':
        return { top: '57%', left: '50%', width: '40%', height: '36%' };
      case 'bolso':
        return { top: '58%', left: '50%', width: '32%', height: '26%' };
      case 'gorra':
        return { top: '44%', left: '50%', width: '24%', height: '22%' };
      case 'panuelo':
        return { top: '50%', left: '50%', width: '52%', height: '52%' };
      case 'camiseta_oversize':
        return { top: view === 'back' ? '45%' : '46%', left: '50%', width: '39%', height: '40%' };
      case 'camiseta_mujer':
        return { top: '46%', left: '50%', width: '34%', height: '36%' };
      case 'camiseta_clasica':
      default:
        return { top: view === 'back' ? '45%' : '46%', left: '50%', width: '36%', height: '38%' };
    }
  };

  const renderSilhouetteSvg = () => {
    const commonDefs = (
      <defs>
        <linearGradient id={shadeId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#000000" stopOpacity={isLight ? '0.07' : '0.26'} />
          <stop offset="22%" stopColor="#FFFFFF" stopOpacity={isLight ? '0.22' : '0.07'} />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity={isLight ? '0.08' : '0.04'} />
          <stop offset="78%" stopColor="#000000" stopOpacity={isLight ? '0.02' : '0.12'} />
          <stop offset="100%" stopColor="#000000" stopOpacity={isLight ? '0.09' : '0.32'} />
        </linearGradient>
        <filter id={`drop-${shadeId}`} x="-12%" y="-10%" width="124%" height="128%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#141413" floodOpacity="0.14" />
        </filter>
      </defs>
    );

    if (silhouette === 'tote_bag') {
      return (
        <svg viewBox="0 0 320 360" className="w-full h-full">
          {commonDefs}
          <g filter={`url(#drop-${shadeId})`}>
            {/* Reinforced handles */}
            <path d="M114 132 C114 48 206 48 206 132" stroke={colorHex} strokeWidth="14" fill="none" strokeLinecap="round" />
            <path d="M114 132 C114 48 206 48 206 132" stroke={strokeColor} strokeWidth="1.2" fill="none" />
            {/* Main canvas body */}
            <path d="M74 126 L246 126 L254 318 L66 318 Z" fill={colorHex} stroke={strokeColor} strokeWidth="1.2" />
            <path d="M74 126 L246 126 L254 318 L66 318 Z" fill={`url(#${shadeId})`} />
            <line x1="75" y1="142" x2="245" y2="142" stroke={seamColor} strokeWidth="1" strokeDasharray="3 3" />
          </g>
        </svg>
      );
    }

    if (silhouette === 'gorra') {
      return (
        <svg viewBox="0 0 320 360" className="w-full h-full">
          {commonDefs}
          <g filter={`url(#drop-${shadeId})`}>
            {/* Crown */}
            <path d="M62 204 C62 114 258 114 258 204 Z" fill={colorHex} stroke={strokeColor} strokeWidth="1.2" />
            <path d="M62 204 C62 114 258 114 258 204 Z" fill={`url(#${shadeId})`} />
            {/* Center seam & eyelet */}
            <path d="M160 116 L160 202" stroke={seamColor} strokeWidth="1.2" />
            <path d="M108 134 C118 164 118 188 118 202" stroke={seamColor} strokeWidth="1" />
            <path d="M212 134 C202 164 202 188 202 202" stroke={seamColor} strokeWidth="1" />
            <circle cx="160" cy="117" r="4" fill={colorHex} stroke={strokeColor} strokeWidth="1.2" />
            {/* Curved visor */}
            <path d="M62 202 C110 186 210 186 258 202 C268 232 232 246 160 246 C88 246 52 232 62 202 Z" fill={colorHex} stroke={strokeColor} strokeWidth="1.2" />
            <path d="M62 202 C110 186 210 186 258 202 C268 232 232 246 160 246 C88 246 52 232 62 202 Z" fill="#000" fillOpacity={isLight ? '0.06' : '0.18'} />
          </g>
        </svg>
      );
    }

    if (silhouette === 'bolso') {
      return (
        <svg viewBox="0 0 320 360" className="w-full h-full">
          {commonDefs}
          <g filter={`url(#drop-${shadeId})`}>
            {/* Crossbody strap */}
            <path d="M96 146 L112 48 L208 48 L224 146" stroke={isLight ? '#22211F' : '#111111'} strokeWidth="8" fill="none" />
            {/* Body */}
            <rect x="64" y="138" width="192" height="156" rx="10" fill={colorHex} stroke={strokeColor} strokeWidth="1.3" />
            <rect x="64" y="138" width="192" height="156" rx="10" fill={`url(#${shadeId})`} />
            {/* Flap */}
            <path d="M64 150 Q160 198 256 150" stroke={strokeColor} strokeWidth="1.2" fill="none" />
            <rect x="150" y="170" width="20" height="8" rx="2" fill={isLight ? '#333' : '#C8B8A2'} />
          </g>
        </svg>
      );
    }

    if (silhouette === 'panuelo') {
      return (
        <svg viewBox="0 0 320 360" className="w-full h-full">
          {commonDefs}
          <g filter={`url(#drop-${shadeId})`}>
            <rect x="52" y="72" width="216" height="216" fill={colorHex} stroke={strokeColor} strokeWidth="1.2" />
            <rect x="52" y="72" width="216" height="216" fill={`url(#${shadeId})`} />
            <rect x="64" y="84" width="192" height="192" stroke={seamColor} strokeWidth="1.2" />
          </g>
        </svg>
      );
    }

    if (silhouette === 'crop_top') {
      return (
        <svg viewBox="0 0 320 360" className="w-full h-full">
          {commonDefs}
          <g filter={`url(#drop-${shadeId})`}>
            <path
              d="M98 76 Q160 102 222 76 L264 102 L248 164 L218 156 L216 232 L104 232 L102 156 L72 164 L56 102 Z"
              fill={colorHex}
              stroke={strokeColor}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M98 76 Q160 102 222 76 L264 102 L248 164 L218 156 L216 232 L104 232 L102 156 L72 164 L56 102 Z"
              fill={`url(#${shadeId})`}
            />
            <path d={view === 'back' ? 'M122 78 Q160 92 198 78' : 'M118 78 Q160 112 202 78'} stroke={strokeColor} strokeWidth="5" fill="none" strokeLinecap="round" />
            <line x1="104" y1="222" x2="216" y2="222" stroke={seamColor} strokeWidth="1.2" />
          </g>
        </svg>
      );
    }

    if (silhouette === 'top_femenino') {
      return (
        <svg viewBox="0 0 320 360" className="w-full h-full">
          {commonDefs}
          <g filter={`url(#drop-${shadeId})`}>
            <path
              d="M108 66 L126 66 Q160 124 194 66 L212 66 L220 132 L212 276 L108 276 L100 132 Z"
              fill={colorHex}
              stroke={strokeColor}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M108 66 L126 66 Q160 124 194 66 L212 66 L220 132 L212 276 L108 276 L100 132 Z"
              fill={`url(#${shadeId})`}
            />
            <line x1="108" y1="264" x2="212" y2="264" stroke={seamColor} strokeWidth="1.2" />
          </g>
        </svg>
      );
    }

    // T-shirts (Oversize / Clasica / Mujer)
    const isOversize = silhouette === 'camiseta_oversize';
    const isWoman = silhouette === 'camiseta_mujer';
    const bodyPath = isOversize
      ? 'M106 54 L126 50 Q160 72 194 50 L214 54 L286 98 L266 176 L228 164 L228 312 L92 312 L92 164 L54 176 L34 98 Z'
      : isWoman
      ? 'M114 58 L130 54 Q160 78 190 54 L206 58 L266 96 L248 158 L212 146 C204 204 216 258 214 298 L106 298 C104 258 116 204 108 146 L72 158 L54 96 Z'
      : 'M110 56 L128 52 Q160 74 192 52 L210 56 L278 96 L256 168 L220 156 L220 306 L100 306 L100 156 L64 168 L42 96 Z';

    return (
      <svg viewBox="0 0 320 360" className="w-full h-full">
        {commonDefs}
        <g filter={`url(#drop-${shadeId})`}>
          {/* Inner neck shadow on front view */}
          {view === 'front' && (
            <path
              d="M126 54 Q160 44 194 54 Q160 78 126 54 Z"
              fill={isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.08)'}
            />
          )}
          <path d={bodyPath} fill={colorHex} stroke={strokeColor} strokeWidth="1.2" strokeLinejoin="round" />
          <path d={bodyPath} fill={`url(#${shadeId})`} />
          {/* Ribbed collar */}
          <path
            d={view === 'back' ? 'M126 54 Q160 66 194 54' : 'M126 54 Q160 90 194 54'}
            stroke={strokeColor}
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d={view === 'back' ? 'M126 54 Q160 66 194 54' : 'M126 54 Q160 90 194 54'}
            stroke={colorHex}
            strokeWidth="4.5"
            fill="none"
            strokeLinecap="round"
          />
          {/* Subtle shoulder / sleeve / hem seams */}
          <path d={isOversize ? 'M92 164 L96 98' : 'M100 156 L104 94'} stroke={seamColor} strokeWidth="1" />
          <path d={isOversize ? 'M228 164 L224 98' : 'M220 156 L216 94'} stroke={seamColor} strokeWidth="1" />
          <line x1={isOversize ? 92 : 100} y1={isOversize ? 298 : 292} x2={isOversize ? 228 : 220} y2={isOversize ? 298 : 292} stroke={seamColor} strokeWidth="1" strokeDasharray="3 3" />
          {/* Subtle interior label on front */}
          {view === 'front' && (
            <g opacity={isLight ? 0.5 : 0.45}>
              <rect x="148" y="64" width="24" height="8" fill={isLight ? '#141413' : '#F3EFE7'} />
              <text x="160" y="70" textAnchor="middle" fill={isLight ? '#FAFAFA' : '#111111'} fontSize="4.5" fontFamily="IBM Plex Mono, monospace" letterSpacing="1">
                YES
              </text>
            </g>
          )}
          {/* Sleeve view indicator badge when customizing sleeve */}
          {view === 'sleeve' && (
            <text x="160" y="34" textAnchor="middle" fill={isLight ? '#6F6B64' : '#B8B4AC'} fontSize="10" fontFamily="IBM Plex Mono, monospace" letterSpacing="2">
              DETALLE MANGA
            </text>
          )}
        </g>
      </svg>
    );
  };

  const zone = getPrintZone();
  const hasOverlay = Boolean(artworkKey || uploadedArtworkUrl || designPreviewUrl || customText);
  const resolvedTextColor = textColor || (isLight ? '#141413' : '#F4F1EC');
  const fontFamily =
    textFont === 'serif'
      ? 'Cormorant Garamond, serif'
      : textFont === 'mono'
      ? 'IBM Plex Mono, monospace'
      : 'Manrope, sans-serif';

  return (
    <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${className}`}>
      {hasExternalPhoto ? (
        tintPhoto ? (
          <TintedStudioGarment src={externalPhotoUrl!} colorHex={colorHex} nativeHex={nativePhotoHex} alt={alt} />
        ) : (
          <img
            src={externalPhotoUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
            draggable={false}
          />
        )
      ) : (
        renderSilhouetteSvg()
      )}
      {hasOverlay && (
        <div
          className="pointer-events-none absolute flex flex-col items-center justify-center"
          style={{
            top: zone.top,
            left: zone.left,
            width: zone.width,
            height: zone.height,
            transform: `translate(calc(-50% + ${offsetX}%), calc(-50% + ${offsetY}%)) scale(${scale}) rotate(${rotation}deg)`,
            mixBlendMode: isLight ? 'multiply' : 'normal',
            opacity: isLight ? 0.92 : 0.95,
          }}
        >
          {uploadedArtworkUrl && isSafeMediaUrl(uploadedArtworkUrl) ? (
            <img
              src={uploadedArtworkUrl}
              alt="Arte personalizado"
              className="w-full h-full object-contain"
              draggable={false}
            />
          ) : (artworkKey || designPreviewUrl) ? (
            <AuthorArtworkSvg
              artworkKey={artworkKey}
              previewImageUrl={designPreviewUrl}
              onDark={!isLight}
              watermarked={watermarked}
              className="w-full h-full"
            />
          ) : null}

          {customText && customText.trim() && (
            <div
              className="mt-1 text-center leading-tight break-words max-w-full px-1"
              style={{
                color: resolvedTextColor,
                fontFamily,
                fontSize: `${Math.max(10, Math.round(textSize * 0.65))}px`,
                letterSpacing: textFont === 'mono' ? '0.16em' : '0.06em',
                fontWeight: textFont === 'serif' ? 600 : 500,
              }}
            >
              {customText}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
