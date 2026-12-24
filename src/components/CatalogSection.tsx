import React, { useMemo, useState } from 'react';
import { SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { Collection, DesignAsset, GarmentCategory, Product, ProductColor } from '../types';
import { formatCop, getEffectivePrice } from '../lib/format';
import { GarmentVisual } from './GarmentVisual';
import { useStoreTexts } from '../lib/storeTexts';

interface CatalogSectionProps {
  collections: Collection[];
  products: Product[];
  designs: DesignAsset[];
  selectedCollectionId: string;
  onChangeCollection: (id: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, color: ProductColor, size: string) => void;
  onTryOnProduct: (product: Product) => void;
  onCustomizeProduct: (product: Product) => void;
}

const CATEGORIES: Array<{ id: 'all' | GarmentCategory; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'camisetas', label: 'Camisetas' },
  { id: 'tops', label: 'Tops' },
  { id: 'accesorios', label: 'Accesorios' },
];

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  collections,
  products,
  designs,
  selectedCollectionId,
  onChangeCollection,
  onSelectProduct,
  onQuickAdd,
  onTryOnProduct,
  onCustomizeProduct,
}) => {
  const [category, setCategory] = useState<'all' | GarmentCategory>('all');
  const [subcategory, setSubcategory] = useState<string>('all');
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [colorFilter, setColorFilter] = useState<string>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'hombre' | 'mujer' | 'unisex'>('all');
  const [customMaxPrice, setCustomMaxPrice] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [cardColors, setCardColors] = useState<Record<string, string>>({});
  const { tx, tAttr } = useStoreTexts();
  const catLabels: Record<'all' | GarmentCategory, { key: string; label: string }> = {
    all: { key: 'catalog.filterAll', label: tx('catalog.filterAll', 'Todo') },
    camisetas: { key: 'catalog.filterCamisetas', label: tx('catalog.filterCamisetas', 'Camisetas') },
    tops: { key: 'catalog.filterTops', label: tx('catalog.filterTops', 'Tops') },
    accesorios: { key: 'catalog.filterAccesorios', label: tx('catalog.filterAccesorios', 'Accesorios') },
  };

  const catalogMaxPrice = useMemo(() => {
    const highest = products.reduce((max, p) => Math.max(max, getEffectivePrice(p)), 250000);
    return Math.ceil(highest / 10000) * 10000;
  }, [products]);
  const maxPrice = customMaxPrice === null ? catalogMaxPrice : Math.min(customMaxPrice, catalogMaxPrice);

  const availableSubcategories = useMemo(() => {
    const base = category === 'all' ? products : products.filter((p) => p.category === category);
    return Array.from(new Set(base.map((p) => p.subcategory)));
  }, [products, category]);

  const allSizes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => p.sizes))),
    [products]
  );

  const allColors = useMemo(() => {
    const map = new Map<string, ProductColor>();
    products.forEach((p) => p.colors.forEach((c) => map.set(c.code, c)));
    return Array.from(map.values());
  }, [products]);

  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      if (selectedCollectionId !== 'all' && p.collectionId !== selectedCollectionId) return false;
      if (category !== 'all' && p.category !== category) return false;
      if (subcategory !== 'all' && p.subcategory !== subcategory) return false;
      if (sizeFilter !== 'all' && !p.sizes.includes(sizeFilter)) return false;
      if (colorFilter !== 'all' && !p.colors.some((c) => c.code === colorFilter)) return false;
      if (genderFilter !== 'all' && p.gender !== genderFilter) return false;
      if (customMaxPrice !== null && getEffectivePrice(p) > maxPrice) return false;
      return true;
    });
    if (sortBy === 'price_asc') return [...list].sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    if (sortBy === 'price_desc') return [...list].sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    return list;
  }, [products, selectedCollectionId, category, subcategory, sizeFilter, colorFilter, genderFilter, customMaxPrice, maxPrice, sortBy]);

  const resetFilters = () => {
    onChangeCollection('all');
    setCategory('all');
    setSubcategory('all');
    setSizeFilter('all');
    setColorFilter('all');
    setGenderFilter('all');
    setCustomMaxPrice(null);
    setSortBy('featured');
  };

  const activeCollection = collections.find((c) => c.id === selectedCollectionId);

  return (
    <section id="catalogo" className="py-20 md:py-28 bg-[#FFFFFF] border-b border-[#D8C1A3]">
      <div className="max-w-[1440px] mx-auto px-5 md:px-10">
        {/* Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#D8C1A3]">
          <div>
            {tx('catalog.eyebrow', 'Boutique · Precios en pesos colombianos (COP)') && (
              <p {...tAttr('catalog.eyebrow')} className="text-[12px] tracking-[0.16em] uppercase text-[#4F4438] mb-3">
                {tx('catalog.eyebrow', 'Boutique · Precios en pesos colombianos (COP)')}
              </p>
            )}
            <h2 {...tAttr('catalog.title')} className="font-serif text-4xl md:text-5xl text-[#1A1A1A] font-medium leading-tight">
              {activeCollection ? activeCollection.name : tx('catalog.title', 'Catálogo completo')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Category segmented buttons */}
            <div className="flex items-center gap-1 bg-[#FAF8F5] p-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    setSubcategory('all');
                  }}
                  {...tAttr(catLabels[cat.id].key)}
                  className={`px-4 py-2 text-[12px] tracking-[0.06em] transition-colors whitespace-nowrap cursor-pointer ${
                    category === cat.id
                      ? 'bg-[#0B4D5C] text-[#F6E8D4]'
                      : 'text-[#4F4438] hover:text-[#0B4D5C]'
                  }`}
                >
                  {catLabels[cat.id].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              {...tAttr('catalog.filtersBtn')}
              className="px-4 py-2.5 border border-[#D8C1A3] text-[12px] tracking-[0.06em] text-[#1A1A1A] hover:border-[#0B4D5C] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.6} />
              {tx('catalog.filtersBtn', 'Filtros')}
            </button>
          </div>
        </div>

        {/* Expanded filter bar */}
        {showFilters && (
          <div className="py-6 border-b border-[#D8C1A3] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-5 bg-[#FAF8F5] px-5 mt-4">
            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Colección
              </label>
              <select
                value={selectedCollectionId}
                onChange={(e) => onChangeCollection(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
              >
                <option value="all">Todas las colecciones</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Línea / Estilo
              </label>
              <select
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
              >
                <option value="all">Todos los estilos</option>
                {availableSubcategories.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Talla
              </label>
              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
              >
                <option value="all">Todas las tallas</option>
                {allSizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Color
              </label>
              <select
                value={colorFilter}
                onChange={(e) => setColorFilter(e.target.value)}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
              >
                <option value="all">Todos los colores</option>
                {allColors.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Género
              </label>
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as 'all' | 'hombre' | 'mujer' | 'unisex')}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
              >
                <option value="all">Todos</option>
                <option value="mujer">Mujer</option>
                <option value="hombre">Hombre</option>
                <option value="unisex">Unisex</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Precio máximo: {formatCop(maxPrice)}
              </label>
              <input
                type="range"
                min={60000}
                max={catalogMaxPrice}
                step={10000}
                value={maxPrice}
                onChange={(e) => setCustomMaxPrice(Number(e.target.value))}
                className="w-full accent-[#0B4D5C] mt-2"
              />
            </div>

            <div>
              <label className="block text-[11px] tracking-[0.12em] uppercase text-[#4F4438] mb-2">
                Ordenar por
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc')}
                className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
              >
                <option value="featured">Destacados</option>
                <option value="price_asc">Menor precio</option>
                <option value="price_desc">Mayor precio</option>
              </select>
            </div>
          </div>
        )}

        {/* Result count & clear filter */}
        <div className="py-5 flex flex-wrap items-center justify-between gap-4 text-[12px] text-[#4F4438]">
          <span className="font-mono tabular-nums">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'referencia' : 'referencias'}
          </span>
          {(selectedCollectionId !== 'all' ||
            category !== 'all' ||
            subcategory !== 'all' ||
            sizeFilter !== 'all' ||
            colorFilter !== 'all' ||
            genderFilter !== 'all' ||
            (customMaxPrice !== null && customMaxPrice < catalogMaxPrice)) && (
            <button
              type="button"
              onClick={resetFilters}
              {...tAttr('catalog.clearFilters')}
              className="flex items-center gap-1.5 text-[#1A1A1A] underline underline-offset-4 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.6} />
              {tx('catalog.clearFilters', 'Limpiar filtros')}
            </button>
          )}
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="py-20 text-center border border-[#D8C1A3] bg-[#FAF8F5]">
            <p {...tAttr('catalog.emptyMessage')} className="font-serif text-2xl text-[#1A1A1A]">
              {tx('catalog.emptyMessage', 'No hay prendas con esta combinación de filtros.')}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              {...tAttr('catalog.emptyCta')}
              className="mt-5 px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.12em] uppercase cursor-pointer"
            >
              {tx('catalog.emptyCta', 'Ver todo el catálogo')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12">
            {filteredProducts.map((product) => {
              const selectedCode = cardColors[product.id] || product.defaultColorCode;
              const activeColor =
                product.colors.find((c) => c.code === selectedCode) || product.colors[0];
              const featuredDesign = designs.find((d) => d.id === product.featuredDesignId);
              const collection = collections.find((c) => c.id === product.collectionId);

              return (
                <article
                  key={product.id}
                  className="group flex flex-col justify-between bg-[#FFFFFF]"
                >
                  <div>
                    <div
                      onClick={() => onSelectProduct(product)}
                      className="relative aspect-[4/5] bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden cursor-pointer transition-transform duration-300 group-hover:-translate-y-0.5"
                    >
                      <GarmentVisual
                        silhouette={product.silhouette}
                        colorHex={activeColor?.hex || '#F3EFE7'}
                        artworkKey={featuredDesign?.artworkKey}
                        designPreviewUrl={featuredDesign?.previewImageUrl}
                        externalPhotoUrl={activeColor?.imageUrl || product.frontImageUrl}
                        tintPhoto={product.category !== 'accesorios' && !activeColor?.imageUrl && Boolean(product.frontImageUrl)}
                        nativePhotoHex={product.colors.find((c) => c.imageUrl === product.frontImageUrl)?.hex || '#F3EFE7'}
                        watermarked
                        alt={product.name}
                      />

                      {product.isLimited && tx('catalog.limitedBadge', 'Edición limitada') && (
                        <span {...tAttr('catalog.limitedBadge')} className="absolute top-4 left-4 text-[10px] font-mono tracking-[0.16em] uppercase text-[#1A1A1A] bg-[#FFFFFF]/90 px-2.5 py-1 border border-[#D8C1A3]">
                          {tx('catalog.limitedBadge', 'Edición limitada')}
                        </span>
                      )}

                      {/* Subtle bottom action rail on hover */}
                      <div
                        className="absolute inset-x-0 bottom-0 p-3 bg-[#FFFFFF]/95 border-t border-[#D8C1A3] flex items-center gap-2 translate-y-full group-hover:translate-y-0 transition-transform duration-200"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onQuickAdd(product, activeColor, product.sizes[1] || product.sizes[0] || 'Única')}
                          {...tAttr('catalog.quickAddBtn')}
                          className="flex-1 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11px] tracking-[0.12em] uppercase hover:bg-[#083A45] transition-colors cursor-pointer"
                        >
                          {tx('catalog.quickAddBtn', 'Añadir rápido')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onTryOnProduct(product)}
                          title="Probar en probador virtual"
                          className="px-3 py-2.5 border border-[#0B4D5C] text-[#1A1A1A] hover:bg-[#F2ECE3] transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>

                    <div className="pt-4">
                      <div className="flex items-center justify-between gap-3 text-[11px] tracking-[0.08em] uppercase text-[#4F4438]">
                        <span className="truncate">
                          {collection?.name || product.category} · {product.subcategory}
                        </span>
                        <span {...tAttr('catalog.availableSuffix')} className="font-mono shrink-0">
                          {product.stock > 0 ? `${product.stock} ${tx('catalog.availableSuffix', 'disp.')}` : tx('catalog.outOfStock', 'Agotado')}
                        </span>
                      </div>

                      <h3
                        onClick={() => onSelectProduct(product)}
                        className="mt-1.5 text-[16px] font-medium text-[#1A1A1A] cursor-pointer hover:opacity-70 transition-opacity"
                      >
                        {product.name}
                      </h3>

                      <div className="mt-2.5 flex items-center justify-between gap-4">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[14px] text-[#1A1A1A] tabular-nums">
                            {formatCop(getEffectivePrice(product))}
                          </span>
                          {product.promoPriceCop && product.promoPriceCop < product.priceCop && (
                            <span className="font-mono text-[11.5px] text-[#C4512E] line-through tabular-nums">
                              {formatCop(product.priceCop)}
                            </span>
                          )}
                        </div>

                        {/* Interactive color swatches */}
                        <div className="flex items-center gap-1.5">
                          {product.colors.map((c) => (
                            <button
                              key={c.code}
                              type="button"
                              title={c.name}
                              aria-label={`Color ${c.name}`}
                              onClick={() =>
                                setCardColors((prev) => ({ ...prev, [product.id]: c.code }))
                              }
                              className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                                activeColor?.code === c.code
                                  ? 'border-[#0B4D5C] scale-115 ring-1 ring-[#0B4D5C] ring-offset-1'
                                  : 'border-[#D8C1A3]'
                              }`}
                              style={{ backgroundColor: c.hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#D8C1A3] flex items-center justify-between gap-3 text-[12px]">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      {...tAttr('catalog.viewDetails')}
                      className="text-[#4F4438] hover:text-[#0B4D5C] transition-colors cursor-pointer"
                    >
                      {tx('catalog.viewDetails', 'Ver ficha')}
                    </button>
                    {product.customizable && (
                      <button
                        type="button"
                        onClick={() => onCustomizeProduct(product)}
                        {...tAttr('catalog.customizeBtn')}
                        className="text-[#1A1A1A] underline underline-offset-4 hover:opacity-65 transition-opacity cursor-pointer"
                      >
                        {tx('catalog.customizeBtn', 'Personalizar')}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
