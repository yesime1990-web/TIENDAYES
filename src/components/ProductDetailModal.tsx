import React, { useState } from 'react';
import { Minus, Plus, Ruler, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { Collection, DesignAsset, Product, ProductColor } from '../types';
import { formatCop, getEffectivePrice, SIZE_GUIDE_ROWS } from '../lib/format';
import { GarmentVisual } from './GarmentVisual';
import { AuthorArtworkSvg } from './AuthorArtworks';
import { useStoreTexts } from '../lib/storeTexts';

interface ProductDetailModalProps {
  product: Product | null;
  collections: Collection[];
  designs: DesignAsset[];
  onClose: () => void;
  onAddToCart: (args: {
    product: Product;
    color: ProductColor;
    size: string;
    quantity: number;
    design?: DesignAsset;
  }) => void;
  onOpenTryOn: (product: Product, design?: DesignAsset, color?: ProductColor) => void;
  onOpenCustomizer: (product: Product, color?: ProductColor) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  collections,
  designs,
  onClose,
  onAddToCart,
  onOpenTryOn,
  onOpenCustomizer,
}) => {
  const [view, setView] = useState<'front' | 'back'>('front');
  const [selectedColorCode, setSelectedColorCode] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedDesignId, setSelectedDesignId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [showSizeGuide, setShowSizeGuide] = useState<boolean>(false);
  const { tx, tAttr } = useStoreTexts();

  if (!product) return null;

  const activeColor =
    product.colors.find((c) => c.code === (selectedColorCode || product.defaultColorCode)) ||
    product.colors[0];
  const activeSize = selectedSize && product.sizes.includes(selectedSize) ? selectedSize : product.sizes[Math.min(1, product.sizes.length - 1)] || 'M';
  const productDesigns = designs.filter((d) => product.designIds.includes(d.id));
  const activeDesign =
    productDesigns.find((d) => d.id === (selectedDesignId || product.featuredDesignId)) ||
    productDesigns[0];
  const collection = collections.find((c) => c.id === product.collectionId);

  const handleAdd = () => {
    onAddToCart({
      product,
      color: activeColor,
      size: activeSize,
      quantity,
      design: activeDesign,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-6">
      <div className="fixed inset-0 bg-[#1A1A1A]/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-[1160px] h-full md:h-auto md:max-h-[92vh] bg-[#FFFFFF] overflow-y-auto border border-[#D8C1A3]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ficha de producto"
          className="sticky top-4 float-right mr-4 z-20 p-2.5 bg-[#FFFFFF]/90 border border-[#D8C1A3] text-[#1A1A1A] hover:bg-[#F2ECE3] cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={1.6} />
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Gallery */}
          <div className="lg:col-span-6 bg-[#FAF8F5] p-6 md:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#D8C1A3]">
            <div className="aspect-[4/5] w-full flex items-center justify-center relative">
              <GarmentVisual
                silhouette={product.silhouette}
                colorHex={activeColor.hex}
                view={view}
                artworkKey={activeDesign?.artworkKey}
                designPreviewUrl={activeDesign?.previewImageUrl}
                externalPhotoUrl={view === 'front' ? product.frontImageUrl : product.backImageUrl}
                tintPhoto={product.category !== 'accesorios' && view === 'front' && !activeColor.imageUrl && Boolean(product.frontImageUrl)}
                nativePhotoHex={product.colors.find((c) => c.imageUrl === product.frontImageUrl)?.hex || '#F3EFE7'}
                watermarked
                alt={product.name}
              />
            </div>

            <div className="mt-6 flex items-center justify-between gap-4 pt-4 border-t border-[#D8C1A3]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setView('front')}
                  className={`px-4 py-2 text-[11px] tracking-[0.12em] uppercase border transition-colors cursor-pointer ${
                    view === 'front'
                      ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                      : 'border-[#D8C1A3] text-[#4F4438] hover:border-[#0B4D5C]'
                  }`}
                >
                  Frente
                </button>
                <button
                  type="button"
                  onClick={() => setView('back')}
                  className={`px-4 py-2 text-[11px] tracking-[0.12em] uppercase border transition-colors cursor-pointer ${
                    view === 'back'
                      ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                      : 'border-[#D8C1A3] text-[#4F4438] hover:border-[#0B4D5C]'
                  }`}
                >
                  Espalda
                </button>
              </div>
              <span className="font-mono text-[11px] text-[#4F4438]">
                {product.sku}
              </span>
            </div>
          </div>

          {/* Right Purchase Module */}
          <div className="lg:col-span-6 p-6 md:p-10 flex flex-col gap-6">
            <div>
              <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438]">
                {collection?.name || 'YES'} · {product.subcategory}
                {product.isLimited ? ' · Edición limitada' : ''}
              </p>
              <h2 className="font-serif text-3xl md:text-4xl text-[#1A1A1A] mt-2 leading-tight">
                {product.name}
              </h2>
              <div className="mt-3 flex items-baseline gap-3.5">
                <span className="font-mono text-2xl text-[#1A1A1A] tabular-nums">
                  {formatCop(getEffectivePrice(product))}
                </span>
                {product.promoPriceCop && product.promoPriceCop < product.priceCop && (
                  <span className="font-mono text-sm text-[#C4512E] line-through tabular-nums">
                    {formatCop(product.priceCop)}
                  </span>
                )}
                <span className="text-[12px] text-[#4F4438]">
                  {product.stock > 0 ? `${product.stock} unidades disponibles` : 'Agotado temporalmente'}
                </span>
              </div>
            </div>

            <p className="text-[14.5px] leading-[1.65] text-[#4F4438]">
              {product.description}
            </p>

            {/* Color selector */}
            <div>
              <div className="flex items-center justify-between text-[12px] mb-2.5">
                <span {...tAttr('product.colorLabel')} className="uppercase tracking-[0.1em] text-[#4F4438]">
                  {tx('product.colorLabel', 'Color')}
                </span>
                <span className="text-[#1A1A1A] font-medium">{activeColor.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {product.colors.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setSelectedColorCode(c.code)}
                    title={c.name}
                    className={`w-8 h-8 rounded-full border transition-all cursor-pointer ${
                      activeColor.code === c.code
                        ? 'border-[#0B4D5C] ring-2 ring-[#0B4D5C] ring-offset-2'
                        : 'border-[#D8C1A3]'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            {/* Design selector */}
            {productDesigns.length > 0 && (
              <div>
                <div className="flex items-center justify-between text-[12px] mb-2.5">
                  <span {...tAttr('product.artworkLabel')} className="uppercase tracking-[0.1em] text-[#4F4438]">
                    {tx('product.artworkLabel', 'Ilustración de autor')}
                  </span>
                  <span className="text-[#1A1A1A] font-medium">{activeDesign?.title}</span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {productDesigns.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDesignId(d.id)}
                      className={`w-16 h-20 p-1.5 bg-[#FAF8F5] border transition-colors cursor-pointer ${
                        activeDesign?.id === d.id
                          ? 'border-[#0B4D5C]'
                          : 'border-[#D8C1A3] hover:border-[#C4512E]'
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
              </div>
            )}

            {/* Size selector */}
            <div>
              <div className="flex items-center justify-between text-[12px] mb-2.5">
                <span {...tAttr('product.sizeLabel')} className="uppercase tracking-[0.1em] text-[#4F4438]">
                  {tx('product.sizeLabel', 'Talla')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSizeGuide((v) => !v)}
                  className="flex items-center gap-1.5 text-[#1A1A1A] underline underline-offset-4 cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Guía de tallas
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setSelectedSize(size)}
                    className={`min-w-[52px] h-11 px-3 border text-[13px] font-mono transition-colors cursor-pointer ${
                      activeSize === size
                        ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                        : 'border-[#D8C1A3] text-[#1A1A1A] hover:border-[#0B4D5C]'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>

              {showSizeGuide && (
                <div className="mt-4 p-4 bg-[#FAF8F5] border border-[#D8C1A3]">
                  <table className="w-full text-[12px] font-mono tabular-nums">
                    <thead>
                      <tr className="text-left text-[#4F4438] border-b border-[#D8C1A3]">
                        <th className="py-1.5">Talla</th>
                        <th className="py-1.5">Pecho</th>
                        <th className="py-1.5">Largo</th>
                        <th className="py-1.5">Hombro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8C1A3] text-[#1A1A1A]">
                      {SIZE_GUIDE_ROWS.map((row) => (
                        <tr key={row.size}>
                          <td className="py-1.5 font-medium">{row.size}</td>
                          <td className="py-1.5">{row.chest}</td>
                          <td className="py-1.5">{row.length}</td>
                          <td className="py-1.5">{row.shoulder}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {product.sizeGuideText && (
                    <p className="mt-3 text-[12px] text-[#4F4438] leading-relaxed">
                      {product.sizeGuideText}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Quantity & Add to Cart */}
            <div className="flex items-stretch gap-3 pt-2">
              <div className="flex items-center border border-[#D8C1A3] h-12">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Disminuir cantidad"
                  className="px-3.5 h-full text-[#1A1A1A] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-[13px] tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock || 1, q + 1))}
                  aria-label="Aumentar cantidad"
                  className="px-3.5 h-full text-[#1A1A1A] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                disabled={product.stock === 0}
                onClick={handleAdd}
                {...tAttr('product.addToCart')}
                className="flex-1 h-12 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] transition-colors disabled:opacity-40 cursor-pointer"
              >
                {product.stock === 0
                  ? tx('catalog.outOfStock', 'Agotado')
                  : `${tx('product.addToCart', 'Añadir a la bolsa')} · ${formatCop(getEffectivePrice(product) * quantity)}`}
              </button>
            </div>

            {/* Virtual Try-On & Customize shortcuts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTryOn(product, activeDesign, activeColor);
                }}
                className="py-3 border border-[#0B4D5C] text-[12px] tracking-[0.08em] uppercase text-[#1A1A1A] hover:bg-[#FAF8F5] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.6} />
                Probar en probador
              </button>
              {product.customizable && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCustomizer(product, activeColor);
                  }}
                  className="py-3 border border-[#D8C1A3] text-[12px] tracking-[0.08em] uppercase text-[#1A1A1A] hover:border-[#0B4D5C] transition-colors cursor-pointer"
                >
                  Personalizar diseño
                </button>
              )}
            </div>

            {/* Craftsmanship details */}
            <div className="pt-5 border-t border-[#D8C1A3] space-y-3 text-[13px] text-[#4F4438]">
              <div>
                <span {...tAttr('product.compositionLabel')} className="font-medium text-[#1A1A1A]">
                  {tx('product.compositionLabel', 'Composición:')}{' '}
                </span>
                {product.composition}
              </div>
              <div>
                <span {...tAttr('product.fitLabel')} className="font-medium text-[#1A1A1A]">
                  {tx('product.fitLabel', 'Hormado / Corte:')}{' '}
                </span>
                {product.fit}
              </div>
              <div>
                <span {...tAttr('product.careLabel')} className="font-medium text-[#1A1A1A]">
                  {tx('product.careLabel', 'Cuidado:')}{' '}
                </span>
                {product.careInstructions}
              </div>
              <div className="pt-2 flex items-start gap-2.5 text-[12px] text-[#4F4438]">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1A1A1A]" strokeWidth={1.5} />
                <span>{product.editorialStory}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
