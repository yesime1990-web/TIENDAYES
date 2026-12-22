import React from 'react';
import { isSafeMediaUrl } from '../lib/format';

interface ArtworkProps {
  artworkKey?: string;
  previewImageUrl?: string;
  title?: string;
  onDark?: boolean;
  className?: string;
  watermarked?: boolean;
}

export const AuthorArtworkSvg: React.FC<ArtworkProps> = ({
  artworkKey = 'yes_emblem',
  previewImageUrl,
  title = 'Diseño YES',
  onDark = false,
  className = 'w-full h-full',
  watermarked = false,
}) => {
  const ink = onDark ? '#F5F2EB' : '#141413';
  const muted = onDark ? 'rgba(245,242,235,0.45)' : 'rgba(20,20,19,0.45)';
  const accentGold = '#B68D4C';
  const accentTerra = '#B35C3E';
  const accentSea = '#2E6270';

  if (previewImageUrl && isSafeMediaUrl(previewImageUrl)) {
    return (
      <div
        className={`relative overflow-hidden protected-art ${className}`}
        onContextMenu={(e) => watermarked && e.preventDefault()}
      >
        <img
          src={previewImageUrl}
          alt={title}
          draggable={false}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain pointer-events-none"
        />
        {watermarked && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-20 -rotate-24"
          >
            <span className="font-mono text-[9px] tracking-[0.26em] uppercase text-[#111] bg-white/50 px-2 py-0.5">
              © YES
            </span>
          </div>
        )}
      </div>
    );
  }

  const renderGraphic = () => {
    switch (artworkKey) {
      case 'la_luna':
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <text
              x="120"
              y="38"
              textAnchor="middle"
              fill={ink}
              fontFamily="Cormorant Garamond, serif"
              fontSize="24"
              fontWeight="600"
              letterSpacing="5"
            >
              THE MOON
            </text>
            <circle cx="120" cy="142" r="76" fill={onDark ? '#1E1D1A' : '#ECE7DF'} stroke={ink} strokeWidth="2.5" />
            <path d="M120 66 A76 76 0 0 0 120 218 A58 76 0 0 1 120 66 Z" fill={accentGold} fillOpacity="0.88" />
            {/* Editorial feminine silhouette profile */}
            <path
              d="M96 206 C96 180 105 162 118 156 C126 152 128 142 126 132 C131 126 132 117 125 110 C118 102 104 100 94 108 C84 116 80 132 82 146 C84 162 72 178 72 206 Z"
              fill={ink}
            />
            <path
              d="M90 106 C76 112 72 128 76 144 C70 140 65 130 68 118 C72 102 88 94 106 96 Z"
              fill={accentGold}
            />
            {/* Minimal botanical cayena flower */}
            <circle cx="136" cy="118" r="14" fill={accentTerra} />
            <circle cx="148" cy="108" r="10" fill={accentTerra} fillOpacity="0.85" />
            <circle cx="138" cy="102" r="9" fill={accentTerra} fillOpacity="0.85" />
            <circle cx="139" cy="112" r="4" fill={accentGold} />
            {/* Fine crescent stars */}
            <circle cx="166" cy="96" r="2.2" fill={ink} />
            <circle cx="72" cy="86" r="1.8" fill={ink} />
            <path d="M168 164 L170 172 L178 174 L170 176 L168 184 L166 176 L158 174 L166 172 Z" fill={ink} />
            <line x1="62" y1="232" x2="178" y2="232" stroke={muted} strokeWidth="1" />
            <text
              x="120"
              y="254"
              textAnchor="middle"
              fill={ink}
              fontFamily="Cormorant Garamond, serif"
              fontStyle="italic"
              fontSize="16"
              letterSpacing="1.5"
            >
              is magic here
            </text>
          </svg>
        );

      case 'cartagena_colonial':
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <rect x="28" y="34" width="184" height="212" stroke={ink} strokeWidth="1.2" strokeOpacity="0.3" />
            {/* Sun halo */}
            <circle cx="146" cy="108" r="34" fill={accentGold} fillOpacity="0.22" />
            {/* Colonial dome & belfry */}
            <path d="M108 112 C108 88 122 72 138 72 C154 72 168 88 168 112 Z" fill={ink} />
            <rect x="135" y="54" width="6" height="20" fill={ink} />
            <rect x="128" y="61" width="20" height="4" fill={ink} />
            <rect x="98" y="112" width="80" height="72" stroke={ink} strokeWidth="2.5" fill={onDark ? '#181816' : '#FAFAFA'} />
            <path d="M112 184 V142 A11 11 0 0 1 134 142 V184" stroke={ink} strokeWidth="2" />
            <path d="M144 184 V142 A11 11 0 0 1 166 142 V184" stroke={ink} strokeWidth="2" />
            {/* Palm silhouette */}
            <path d="M84 190 Q78 148 92 106" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
            <path d="M92 106 Q62 96 48 116" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
            <path d="M92 106 Q66 78 46 84" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M92 106 Q86 72 68 64" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M92 106 Q116 78 134 86" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="48" y1="190" x2="192" y2="190" stroke={ink} strokeWidth="2" />
            <text
              x="120"
              y="218"
              textAnchor="middle"
              fill={ink}
              fontFamily="Cormorant Garamond, serif"
              fontStyle="italic"
              fontSize="26"
              fontWeight="600"
              letterSpacing="1"
            >
              Cartagena
            </text>
            <text
              x="120"
              y="236"
              textAnchor="middle"
              fill={muted}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="9"
              letterSpacing="3"
            >
              COLOMBIA · EDICIÓN DE AUTOR
            </text>
          </svg>
        );

      case 'nativa':
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <text
              x="120"
              y="40"
              textAnchor="middle"
              fill={ink}
              fontFamily="Cormorant Garamond, serif"
              fontStyle="italic"
              fontSize="30"
              fontWeight="600"
              letterSpacing="3"
            >
              nativa
            </text>
            <rect x="44" y="56" width="152" height="178" fill={onDark ? '#1A1917' : '#F2EDE4'} stroke={ink} strokeWidth="2" />
            {/* Abstract cubist vertical portrait planes */}
            <path d="M84 188 C84 134 102 92 128 92 C154 92 164 134 164 188 Z" fill={accentTerra} />
            <path d="M128 92 C154 92 164 134 164 188 L128 188 Z" fill={accentSea} />
            <path d="M98 118 C110 92 146 92 152 118 C144 108 112 108 98 118 Z" fill={accentGold} />
            <path d="M90 120 Q120 74 156 112 L152 130 Q122 100 94 132 Z" fill={ink} />
            <path d="M108 144 Q118 139 124 144" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
            <path d="M134 144 Q142 139 148 144" stroke="#F5F2EB" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="80" cy="176" r="11" fill={accentGold} />
            <rect x="74" y="196" width="92" height="6" fill={ink} />
            <rect x="86" y="210" width="68" height="4" fill={accentGold} />
            <text
              x="120"
              y="258"
              textAnchor="middle"
              fill={muted}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="9"
              letterSpacing="3"
            >
              SERIE LIMITADA · 01/100
            </text>
          </svg>
        );

      case 'rostros_caribe':
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <g transform="translate(46, 36)">
              <rect x="0" y="0" width="148" height="196" stroke={ink} strokeWidth="2.2" fill={onDark ? '#181816' : '#FAFAFA'} />
              <rect x="0" y="0" width="74" height="98" fill={accentGold} fillOpacity="0.9" />
              <rect x="74" y="0" width="74" height="98" fill={accentSea} fillOpacity="0.88" />
              <rect x="0" y="98" width="74" height="98" fill={accentTerra} fillOpacity="0.88" />
              <rect x="74" y="98" width="74" height="98" fill={ink} fillOpacity="0.92" />
              {/* Sculptural face geometry */}
              <circle cx="48" cy="70" r="14" stroke="#FAFAFA" strokeWidth="2.2" />
              <circle cx="48" cy="70" r="4" fill="#FAFAFA" />
              <rect x="92" y="64" width="26" height="12" fill="#F5F2EB" />
              <circle cx="105" cy="70" r="4" fill={ink} />
              <path d="M74 64 L74 132 L58 132" stroke="#FAFAFA" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M46 154 Q74 176 102 154" stroke="#FAFAFA" strokeWidth="3.2" strokeLinecap="round" />
              <polygon points="74,8 96,36 52,36" fill={ink} fillOpacity="0.85" />
            </g>
            <text
              x="120"
              y="258"
              textAnchor="middle"
              fill={ink}
              fontFamily="Manrope, sans-serif"
              fontSize="13"
              fontWeight="600"
              letterSpacing="5"
            >
              CARTAGENA
            </text>
          </svg>
        );

      case 'yes_emblem':
        return (
          <svg viewBox="0 0 240 240" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <g transform="translate(120, 108)">
              <path
                d="M-56 -48 L-42 -60 L0 -46 L42 -60 L56 -48 L56 18 L0 56 L-56 18 Z"
                stroke={ink}
                strokeWidth="5"
                strokeLinejoin="miter"
              />
              <path
                d="M-38 -26 L-6 -42 L34 -24 L20 -12 L-8 -24 L-22 -14 L26 14 L8 32 L-36 12 L-22 0 L4 14 L18 4 L-28 -20 Z"
                fill={ink}
              />
            </g>
            <text
              x="120"
              y="194"
              textAnchor="middle"
              fill={ink}
              fontFamily="Manrope, sans-serif"
              fontSize="26"
              fontWeight="700"
              letterSpacing="10"
            >
              YES
            </text>
            <text
              x="120"
              y="214"
              textAnchor="middle"
              fill={muted}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="8.5"
              letterSpacing="3.5"
            >
              WANT IT, OWN IT.
            </text>
          </svg>
        );

      case 'botanica_sal':
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <ellipse cx="120" cy="126" rx="68" ry="86" stroke={ink} strokeWidth="1.5" />
            <path d="M120 212 C120 156 116 112 122 60" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M120 166 C92 156 76 138 74 120 C94 124 112 142 120 166 Z" stroke={ink} strokeWidth="1.6" fill="none" />
            <path d="M120 152 C148 142 164 124 166 106 C146 110 128 128 120 152 Z" stroke={ink} strokeWidth="1.6" fill={accentGold} fillOpacity="0.25" />
            <path d="M120 126 C94 114 82 96 84 78 C102 86 114 104 120 126 Z" stroke={ink} strokeWidth="1.6" fill={ink} fillOpacity="0.08" />
            <path d="M121 108 C144 96 154 80 154 64 C138 72 126 88 121 108 Z" stroke={ink} strokeWidth="1.6" fill="none" />
            <circle cx="122" cy="56" r="5" fill={accentGold} />
            <text
              x="120"
              y="242"
              textAnchor="middle"
              fill={ink}
              fontFamily="Cormorant Garamond, serif"
              fontSize="20"
              fontWeight="500"
              letterSpacing="3"
            >
              BOTÁNICA DE SAL
            </text>
            <text
              x="120"
              y="258"
              textAnchor="middle"
              fill={muted}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="8.5"
              letterSpacing="3"
            >
              YES · ART ARCHIVE
            </text>
          </svg>
        );

      case 'geometria_urbana':
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <rect x="44" y="42" width="152" height="152" stroke={ink} strokeWidth="2.5" />
            <rect x="44" y="42" width="76" height="76" fill={ink} />
            <circle cx="158" cy="80" r="36" fill={accentGold} fillOpacity="0.82" />
            <line x1="44" y1="194" x2="196" y2="42" stroke={ink} strokeWidth="2" />
            <rect x="82" y="136" width="90" height="40" fill={onDark ? '#181816' : '#FAFAFA'} stroke={ink} strokeWidth="2" />
            <text
              x="127"
              y="161"
              textAnchor="middle"
              fill={ink}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="14"
              fontWeight="500"
              letterSpacing="4"
            >
              NO.04
            </text>
            <text
              x="120"
              y="228"
              textAnchor="middle"
              fill={ink}
              fontFamily="Manrope, sans-serif"
              fontSize="12"
              fontWeight="600"
              letterSpacing="5"
            >
              GEOMETRÍA URBANA
            </text>
            <text
              x="120"
              y="246"
              textAnchor="middle"
              fill={muted}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="8.5"
              letterSpacing="3"
            >
              UNISEX EDITION
            </text>
          </svg>
        );

      case 'sol_marea':
      default:
        return (
          <svg viewBox="0 0 240 280" className="w-full h-full" fill="none" role="img" aria-label={title}>
            <circle cx="120" cy="116" r="56" fill={accentGold} fillOpacity="0.88" />
            {[130, 142, 154, 166, 178, 190].map((y, idx) => (
              <line
                key={y}
                x1={56 + idx * 4}
                y1={y}
                x2={184 - idx * 4}
                y2={y}
                stroke={ink}
                strokeWidth={idx < 2 ? 2.8 : 2}
              />
            ))}
            <text
              x="120"
              y="228"
              textAnchor="middle"
              fill={ink}
              fontFamily="Cormorant Garamond, serif"
              fontStyle="italic"
              fontSize="24"
              letterSpacing="2"
            >
              Sol y Marea
            </text>
            <text
              x="120"
              y="248"
              textAnchor="middle"
              fill={muted}
              fontFamily="IBM Plex Mono, monospace"
              fontSize="8.5"
              letterSpacing="3.5"
            >
              YES · CAPSULE
            </text>
          </svg>
        );
    }
  };

  return (
    <div
      className={`relative protected-art ${className}`}
      onContextMenu={(e) => watermarked && e.preventDefault()}
    >
      {renderGraphic()}
      {watermarked && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <span
            className="font-mono text-[8px] tracking-[0.28em] uppercase px-2 py-0.5 -rotate-22"
            style={{
              color: onDark ? 'rgba(255,255,255,0.28)' : 'rgba(14,14,13,0.22)',
              borderTop: onDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid rgba(14,14,13,0.14)',
              borderBottom: onDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid rgba(14,14,13,0.14)',
            }}
          >
            © YES · ARCHIVO DE AUTOR
          </span>
        </div>
      )}
    </div>
  );
};
