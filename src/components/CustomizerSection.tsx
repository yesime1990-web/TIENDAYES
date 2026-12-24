import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenterHorizontal,
  AlignCenterVertical,
  Bookmark,
  CheckCircle2,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CustomDesignConfig,
  DesignAsset,
  GarmentSilhouette,
  Product,
  ProductColor,
  UserProfile,
} from '../types';
import { formatCop, isLightHex } from '../lib/format';
import { apiRequest } from '../lib/api';
import { GarmentVisual } from './GarmentVisual';
import { AuthorArtworkSvg } from './AuthorArtworks';
import { useStoreTexts } from '../lib/storeTexts';

interface CustomizerSectionProps {
  products: Product[];
  designs: DesignAsset[];
  user: UserProfile | null;
  initialProduct?: Product | null;
  initialColor?: ProductColor | null;
  onAddCustomToCart: (product: Product, customConfig: CustomDesignConfig) => void;
  onTryOnCustom?: (product: Product, customConfig: CustomDesignConfig) => void;
  onRequireLogin: () => void;
}

const CUSTOM_GARMENTS: Array<{
  silhouette: GarmentSilhouette;
  label: string;
  defaultSkuHint: string;
  studioPhotoUrl?: string;
  nativeHex?: string;
}> = [
  {
    silhouette: 'camiseta_oversize',
    label: 'Camiseta Oversize',
    defaultSkuHint: 'YES-CUS',
    studioPhotoUrl: '/assets/aistudio/Camiseta_crema_con_etiqueta_YES-3_2586ce91.png',
    nativeHex: '#F3EFE7',
  },
  {
    silhouette: 'camiseta_clasica',
    label: 'Camiseta Clásica',
    defaultSkuHint: 'YES-ESS',
    studioPhotoUrl: '/assets/aistudio/Camiseta_marfil_con_etiqueta_YES-4_ac4c8580.png',
    nativeHex: '#F3EFE7',
  },
  {
    silhouette: 'camiseta_mujer',
    label: 'Camiseta Mujer',
    defaultSkuHint: 'YES-WOM-008',
    studioPhotoUrl: '/assets/aistudio/Camiseta_crema_con_etiqueta_YES-1_08b03423.png',
    nativeHex: '#F3EFE7',
  },
  {
    silhouette: 'crop_top',
    label: 'Crop Top',
    defaultSkuHint: 'YES-WOM-006',
    studioPhotoUrl: '/assets/aistudio/Camiseta_corta_rosa_pastel_con_etiqueta_YES_fcf333b4.png',
    nativeHex: '#F2AFC6',
  },
  {
    silhouette: 'tote_bag',
    label: 'Tote Bag',
    defaultSkuHint: 'YES-ACC-010',
    studioPhotoUrl: '/assets/aistudio/image_2e2d69f7.png',
    nativeHex: '#F3EFE7',
  },
];

const CUSTOM_COLORS: ProductColor[] = [
  { name: 'Marfil Atelier', hex: '#F3EFE7', code: 'ivory' },
  { name: 'Blanco Puro', hex: '#FFFFFF', code: 'white' },
  { name: 'Rosa Pastel', hex: '#F2AFC6', code: 'pink' },
  { name: 'Negro Carbón', hex: '#1A1A1A', code: 'black' },
  { name: 'Azul Petróleo', hex: '#0B4D5C', code: 'petrol' },
  { name: 'Terracota', hex: '#C4512E', code: 'terracotta' },
  { name: 'Mostaza', hex: '#D9A21B', code: 'mustard' },
  { name: 'Arena Cartagena', hex: '#D8C1A3', code: 'sand' },
  { name: 'Gris Ceniza', hex: '#7A7874', code: 'ash' },
  { name: 'Oliva Mineral', hex: '#4B5046', code: 'olive' },
  { name: 'Azul Pizarra', hex: '#2F3D4B', code: 'slate' },
];

export const CustomizerSection: React.FC<CustomizerSectionProps> = ({
  products,
  designs,
  user,
  initialProduct,
  initialColor,
  onAddCustomToCart,
  onTryOnCustom,
  onRequireLogin,
}) => {
  const { tx, tAttr } = useStoreTexts();
  const [silhouette, setSilhouette] = useState<GarmentSilhouette>('camiseta_oversize');
  const [color, setColor] = useState<ProductColor>(CUSTOM_COLORS[0]);
  const [size, setSize] = useState<string>('M');
  const [placement, setPlacement] = useState<'pecho' | 'espalda' | 'manga'>('pecho');

  const [artworkSource, setArtworkSource] = useState<'library' | 'upload' | 'text_only'>('library');
  const [selectedDesignId, setSelectedDesignId] = useState<string>(designs[0]?.id || '');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | undefined>(undefined);
  const [uploadedDims, setUploadedDims] = useState<{ w: number; h: number } | null>(null);
  const [dpiStatus, setDpiStatus] = useState<'optimal' | 'acceptable' | 'low' | undefined>(
    undefined
  );

  const [customText, setCustomText] = useState<string>('');
  const [textColor, setTextColor] = useState<string>('#141413');
  const [textFont, setTextFont] = useState<'serif' | 'sans' | 'mono'>('serif');
  const [textSize, setTextSize] = useState<number>(26);

  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [scale, setScale] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);

  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialProduct) {
      if (CUSTOM_GARMENTS.some((g) => g.silhouette === initialProduct.silhouette)) {
        setSilhouette(initialProduct.silhouette);
      }
    }
  }, [initialProduct]);

  useEffect(() => {
    if (initialColor) {
      setColor(initialColor);
      setTextColor(isLightHex(initialColor.hex) ? '#141413' : '#F4F1EC');
    }
  }, [initialColor]);

  const baseProduct =
    products.find((p) => p.sku.startsWith('YES-CUS')) ||
    products.find((p) => p.silhouette === silhouette) ||
    products[0];

  const activeDesign = designs.find((d) => d.id === selectedDesignId);
  const activeGarmentOption =
    CUSTOM_GARMENTS.find((g) => g.silhouette === silhouette) || CUSTOM_GARMENTS[0];

  const handleUploadArtwork = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const valid = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'];
    if (!valid.includes(file.type)) {
      setSaveMessage('Formato no soportado. Usa PNG, JPG, WEBP o SVG.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setUploadedDataUrl(dataUrl);
      setArtworkSource('upload');
      setSaveMessage(null);

      if (file.type === 'image/svg+xml') {
        setUploadedDims(null);
        setDpiStatus('optimal'); // vector always sharp!
        return;
      }

      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        setUploadedDims({ w, h });
        if (Math.min(w, h) >= 1500) {
          setDpiStatus('optimal');
        } else if (Math.min(w, h) >= 800) {
          setDpiStatus('acceptable');
        } else {
          setDpiStatus('low');
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartRef.current = { x: e.clientX, y: e.clientY, origX: offsetX, origY: offsetY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = ((e.clientX - dragStartRef.current.x) / 140) * 100;
    const dy = ((e.clientY - dragStartRef.current.y) / 160) * 100;
    setOffsetX(Math.max(-45, Math.min(45, Math.round(dragStartRef.current.origX + dx))));
    setOffsetY(Math.max(-45, Math.min(45, Math.round(dragStartRef.current.origY + dy))));
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const buildConfig = (): CustomDesignConfig => ({
    garmentLabel: activeGarmentOption.label,
    silhouette,
    colorName: color.name,
    colorHex: color.hex,
    size,
    placement,
    artworkSource,
    designId: artworkSource === 'library' ? activeDesign?.id : undefined,
    artworkKey: artworkSource === 'library' ? activeDesign?.artworkKey : undefined,
    uploadedDataUrl: artworkSource === 'upload' ? uploadedDataUrl : undefined,
    uploadedWidth: uploadedDims?.w,
    uploadedHeight: uploadedDims?.h,
    customText: customText.trim() || undefined,
    textColor,
    textFont,
    textSize,
    offsetX,
    offsetY,
    scale,
    rotation,
    dpiWarning: dpiStatus,
  });

  const handleSaveDesign = async () => {
    if (!user) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    setSaveMessage(null);
    try {
      await apiRequest('/api/custom-designs', {
        method: 'POST',
        body: JSON.stringify({
          title: `${activeGarmentOption.label} · ${color.name}`,
          ...buildConfig(),
        }),
      });
      setSaveMessage('Diseño guardado en tu cuenta YES.');
    } catch (error) {
      setSaveMessage(
        error instanceof Error ? error.message : 'No fue posible guardar tu diseño.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddToCart = () => {
    if (!baseProduct) return;
    onAddCustomToCart(baseProduct, buildConfig());
  };

  const viewKey: 'front' | 'back' | 'sleeve' =
    placement === 'espalda' ? 'back' : placement === 'manga' ? 'sleeve' : 'front';

  return (
    <section id="personalizar" className="py-20 md:py-28 bg-[#FFFFFF] border-b border-[#D8C1A3]">
      <div className="max-w-[1440px] mx-auto px-5 md:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 pb-8 border-b border-[#D8C1A3]">
          <div>
            {tx('customizer.eyebrow', 'Estudio creativo YES') && (
              <p {...tAttr('customizer.eyebrow')} className="text-[12px] tracking-[0.16em] uppercase text-[#4F4438] mb-3">
                {tx('customizer.eyebrow', 'Estudio creativo YES')}
              </p>
            )}
            {tx('customizer.title', 'Personaliza tu prenda') && (
              <h2 {...tAttr('customizer.title')} className="font-serif text-4xl md:text-5xl text-[#1A1A1A] font-medium leading-tight">
                {tx('customizer.title', 'Personaliza tu prenda')}
              </h2>
            )}
          </div>
          {tx('customizer.description', 'Sube tu propia ilustración (PNG, JPG o SVG), combina arte exclusivo YES o añade tipografía de autor. Arrastra sobre la prenda para ubicar con precisión.') && (
            <p {...tAttr('customizer.description')} className="text-[14px] text-[#4F4438] max-w-[46ch] leading-[1.6]">
              {tx('customizer.description', 'Sube tu propia ilustración (PNG, JPG o SVG), combina arte exclusivo YES o añade tipografía de autor. Arrastra sobre la prenda para ubicar con precisión.')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: Live interactive mockup stage */}
          <div className="lg:col-span-7">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1 bg-[#FAF8F5] p-1">
                {(['pecho', 'espalda', 'manga'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setPlacement(pos)}
                    className={`px-4 py-1.5 text-[11px] tracking-[0.1em] uppercase transition-colors cursor-pointer ${
                      placement === pos ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'text-[#4F4438]'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
              {tx('customizer.dragHint', 'Arrastra sobre la prenda para mover el estampado') && (
                <span {...tAttr('customizer.dragHint')} className="text-[11px] text-[#4F4438]">
                  {tx('customizer.dragHint', 'Arrastra sobre la prenda para mover el estampado')}
                </span>
              )}
            </div>

            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative aspect-[4/4.3] bg-[#FAF8F5] border border-[#D8C1A3] flex items-center justify-center p-4 md:p-8 cursor-move select-none touch-none"
            >
              <GarmentVisual
                silhouette={silhouette}
                colorHex={color.hex}
                view={viewKey}
                externalPhotoUrl={activeGarmentOption.studioPhotoUrl}
                tintPhoto={Boolean(activeGarmentOption.studioPhotoUrl)}
                nativePhotoHex={activeGarmentOption.nativeHex}
                allowOverlayOnPhoto={Boolean(activeGarmentOption.studioPhotoUrl)}
                artworkKey={artworkSource === 'library' ? activeDesign?.artworkKey : undefined}
                designPreviewUrl={
                  artworkSource === 'library' ? activeDesign?.previewImageUrl : undefined
                }
                uploadedArtworkUrl={artworkSource === 'upload' ? uploadedDataUrl : undefined}
                customText={customText}
                textColor={textColor}
                textFont={textFont}
                textSize={textSize}
                offsetX={offsetX}
                offsetY={offsetY}
                scale={scale}
                rotation={rotation}
                alt={`${activeGarmentOption.label} ${color.name}`}
              />

              {/* Subtle print area indicator */}
              <div className="absolute bottom-4 left-4 text-[10px] font-mono text-[#4F4438] tracking-[0.12em] uppercase">
                {activeGarmentOption.label} · {color.name} · Ubicación: {placement}
              </div>
            </div>

            {/* Alignment toolbar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOffsetX(0)}
                  className="px-3 py-2 border border-[#D8C1A3] text-[11px] text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                  Centrar H
                </button>
                <button
                  type="button"
                  onClick={() => setOffsetY(0)}
                  className="px-3 py-2 border border-[#D8C1A3] text-[11px] text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer"
                >
                  <AlignCenterVertical className="w-3.5 h-3.5" />
                  Centrar V
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOffsetX(0);
                    setOffsetY(0);
                    setScale(1);
                    setRotation(0);
                  }}
                  className="px-3 py-2 border border-[#D8C1A3] text-[11px] text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restablecer
                </button>
              </div>
              <span className="font-mono text-[11px] text-[#4F4438] tabular-nums">
                X {offsetX}% · Y {offsetY}% · {Math.round(scale * 100)}%
              </span>
            </div>

            {/* Print resolution warning */}
            {artworkSource === 'upload' && dpiStatus && (
              <div
                className={`mt-4 p-3.5 border text-[12.5px] flex items-start gap-2.5 ${
                  dpiStatus === 'low'
                    ? 'bg-[#FBF3ED] border-[#C99B79] text-[#5C3016]'
                    : 'bg-[#FAF8F5] border-[#D8C1A3] text-[#1A1A1A]'
                }`}
              >
                {dpiStatus === 'low' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div>
                  {dpiStatus === 'optimal' && (
                    <span>
                      <strong>Resolución óptima para impresión.</strong>{' '}
                      {uploadedDims
                        ? `(${uploadedDims.w} × ${uploadedDims.h} px).`
                        : 'Archivo vectorial SVG escalable sin pérdida de nitidez.'}
                    </span>
                  )}
                  {dpiStatus === 'acceptable' && (
                    <span>
                      <strong>Resolución aceptable ({uploadedDims?.w} × {uploadedDims?.h} px).</strong>{' '}
                      Recomendado para formatos medianos en pecho o manga.
                    </span>
                  )}
                  {dpiStatus === 'low' && (
                    <span>
                      <strong>Advertencia de resolución baja ({uploadedDims?.w} × {uploadedDims?.h} px).</strong>{' '}
                      Para una impresión nítida de autor en formato grande recomendamos mínimo 1500 × 1500 px o archivo SVG vectorial.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Controls */}
          <div className="lg:col-span-5 bg-[#FAF8F5] border border-[#D8C1A3] p-6 md:p-7 space-y-6">
            {/* Garment type */}
            <div>
              <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438] mb-2">
                1. Tipo y corte de prenda
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CUSTOM_GARMENTS.map((g) => (
                  <button
                    key={g.silhouette}
                    type="button"
                    onClick={() => setSilhouette(g.silhouette)}
                    className={`py-2.5 px-2.5 border text-[12px] transition-colors cursor-pointer ${
                      silhouette === g.silhouette
                        ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                        : 'bg-[#FFFFFF] border-[#D8C1A3] text-[#1A1A1A] hover:border-[#0B4D5C]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color & Size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <p className="text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                  2. Color ({color.name})
                </p>
                <div className="flex flex-wrap gap-2">
                  {CUSTOM_COLORS.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      title={c.name}
                      onClick={() => {
                        setColor(c);
                        setTextColor(isLightHex(c.hex) ? '#141413' : '#F4F1EC');
                      }}
                      className={`w-7 h-7 rounded-full border transition-all cursor-pointer ${
                        color.code === c.code
                          ? 'border-[#0B4D5C] ring-2 ring-[#0B4D5C] ring-offset-1'
                          : 'border-[#D8C1A3]'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                  3. Talla
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(silhouette === 'tote_bag' ? ['Única'] : ['XS', 'S', 'M', 'L', 'XL']).map(
                    (s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSize(s)}
                        className={`min-w-[40px] h-9 px-2 border font-mono text-[11px] transition-colors cursor-pointer ${
                          size === s
                            ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                            : 'bg-[#FFFFFF] border-[#D8C1A3] text-[#1A1A1A]'
                        }`}
                      >
                        {s}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Artwork Source */}
            <div>
              <p className="text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2.5">
                4. Diseño gráfico
              </p>
              <div className="flex items-center gap-1 bg-[#E7E2D8] p-1 mb-3">
                <button
                  type="button"
                  onClick={() => setArtworkSource('library')}
                  className={`flex-1 py-1.5 text-[11px] uppercase tracking-[0.08em] cursor-pointer ${
                    artworkSource === 'library' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'text-[#4F4438]'
                  }`}
                >
                  Archivo YES
                </button>
                <button
                  type="button"
                  onClick={() => setArtworkSource('upload')}
                  className={`flex-1 py-1.5 text-[11px] uppercase tracking-[0.08em] cursor-pointer ${
                    artworkSource === 'upload' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'text-[#4F4438]'
                  }`}
                >
                  Subir arte
                </button>
                <button
                  type="button"
                  onClick={() => setArtworkSource('text_only')}
                  className={`flex-1 py-1.5 text-[11px] uppercase tracking-[0.08em] cursor-pointer ${
                    artworkSource === 'text_only' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'text-[#4F4438]'
                  }`}
                >
                  Solo texto
                </button>
              </div>

              {artworkSource === 'library' && (
                <div className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto pr-1">
                  {designs.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDesignId(d.id)}
                      className={`p-1.5 bg-[#FFFFFF] border aspect-square cursor-pointer ${
                        selectedDesignId === d.id
                          ? 'border-[#0B4D5C] ring-1 ring-[#0B4D5C]'
                          : 'border-[#D8C1A3]'
                      }`}
                    >
                      <AuthorArtworkSvg
                        artworkKey={d.artworkKey}
                        previewImageUrl={d.previewImageUrl}
                        title={d.title}
                      />
                    </button>
                  ))}
                </div>
              )}

              {artworkSource === 'upload' && (
                <div className="space-y-3">
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp"
                    onChange={handleUploadArtwork}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="w-full py-5 border border-dashed border-[#9E978B] bg-[#FFFFFF] hover:border-[#0B4D5C] transition-colors flex flex-col items-center justify-center gap-1.5 text-[12px] text-[#4F4438] cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-[#1A1A1A]" strokeWidth={1.6} />
                    <span>
                      {uploadedDataUrl
                        ? 'Cambiar archivo cargado'
                        : 'Cargar PNG, JPG o SVG desde tu dispositivo'}
                    </span>
                  </button>
                  {uploadedDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedDataUrl(undefined);
                        setUploadedDims(null);
                        setDpiStatus(undefined);
                      }}
                      className="text-[11px] text-[#4F4438] hover:text-[#0B4D5C] flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Quitar imagen
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Custom Text */}
            <div className="space-y-3">
              <p className="text-[11px] tracking-[0.12em] uppercase text-[#4F4438]">
                5. Texto personalizado (opcional)
              </p>
              <input
                type="text"
                maxLength={60}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder="Ej: Want It, Own It."
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={textFont}
                  onChange={(e) => setTextFont(e.target.value as 'serif' | 'sans' | 'mono')}
                  className="bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2 text-[12px]"
                >
                  <option value="serif">Serif Editorial</option>
                  <option value="sans">Sans Urbana</option>
                  <option value="mono">Mono Taller</option>
                </select>
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  aria-label="Color del texto"
                  className="w-full h-[34px] border border-[#D8C1A3] bg-[#FFFFFF] px-1 cursor-pointer"
                />
                <input
                  type="number"
                  min={14}
                  max={48}
                  value={textSize}
                  onChange={(e) => setTextSize(Number(e.target.value))}
                  aria-label="Tamaño de texto"
                  className="bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2 text-[12px] font-mono"
                />
              </div>
            </div>

            {/* Scale & Rotation */}
            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#D8C1A3]">
              <div>
                <div className="flex justify-between text-[11px] text-[#4F4438] mb-1">
                  <span>Tamaño</span>
                  <span className="font-mono">{Math.round(scale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.9}
                  step={0.05}
                  value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                  className="w-full accent-[#0B4D5C]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-[#4F4438] mb-1">
                  <span>Rotación</span>
                  <span className="font-mono">{rotation}°</span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={rotation}
                  onChange={(e) => setRotation(Number(e.target.value))}
                  className="w-full accent-[#0B4D5C]"
                />
              </div>
            </div>

            {saveMessage && (
              <p className="text-[12px] text-[#1A1A1A] bg-[#FFFFFF] border border-[#D8C1A3] p-2.5">
                {saveMessage}
              </p>
            )}

            {/* Actions */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={handleAddToCart}
                className="w-full py-4 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" strokeWidth={1.6} />
                Añadir diseño al carrito · {formatCop(baseProduct?.priceCop || 155000)}
              </button>
              {onTryOnCustom && (
                <button
                  type="button"
                  onClick={() => {
                    if (!baseProduct) return;
                    onTryOnCustom(baseProduct, buildConfig());
                  }}
                  className="w-full py-3.5 bg-[#FAF8F5] border border-[#0B4D5C] text-[#1A1A1A] text-[11.5px] tracking-[0.12em] uppercase hover:bg-[#E7E2D8] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Probar en YES Virtual Fitting
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveDesign}
                className="w-full py-3 border border-[#D8C1A3] text-[#1A1A1A] text-[11.5px] tracking-[0.12em] uppercase hover:border-[#0B4D5C] hover:bg-[#F2ECE3] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" strokeWidth={1.6} />
                {saving ? 'Guardando...' : user ? 'Guardar en mi cuenta' : 'Inicia sesión para guardar'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
