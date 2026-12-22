import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { Collection, DesignAsset, Product } from '../types';
import { formatCop } from '../lib/format';
import { GarmentVisual } from './GarmentVisual';
import { useStoreTexts } from '../lib/storeTexts';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  collections: Collection[];
  designs: DesignAsset[];
  onSelectProduct: (product: Product) => void;
  onSelectCollection: (collectionId: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  onClose,
  products,
  collections,
  designs,
  onSelectProduct,
  onSelectCollection,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const { tx, tAttr } = useStoreTexts();

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setQuery('');
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedCollections = collections.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.subtitle.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q)
  );
  const matchedProducts = products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.subcategory.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col">
      <div className="fixed inset-0 bg-[#1A1A1A]/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 bg-[#F6E8D4] border-b border-[#D8C1A3] max-h-[85vh] overflow-y-auto">
        <div className="max-w-[1160px] mx-auto px-5 md:px-10 py-6 md:py-10">
          <div className="flex items-center gap-4 border-b border-[#0B4D5C] pb-4">
            <Search className="w-5 h-5 text-[#4F4438] shrink-0" strokeWidth={1.6} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tx('search.placeholder', 'Buscar camisetas, tops, tote bags, Cartagena, oversize...')}
              className="w-full bg-transparent text-lg md:text-2xl font-serif text-[#1A1A1A] placeholder:text-[#9A958C] focus:outline-none"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar búsqueda"
              className="p-2 text-[#1A1A1A] hover:opacity-65 cursor-pointer"
            >
              <X className="w-5 h-5" strokeWidth={1.6} />
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4">
              <p {...tAttr('search.collectionsTitle')} className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438] mb-4">
                {tx('search.collectionsTitle', 'Colecciones')} ({matchedCollections.length})
              </p>
              <div className="space-y-2">
                {matchedCollections.slice(0, 6).map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => {
                      onSelectCollection(col.id);
                      onClose();
                    }}
                    className="w-full py-2 flex items-center justify-between text-left border-b border-[#D8C1A3] hover:border-[#0B4D5C] transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="block text-[13px] font-medium text-[#1A1A1A]">{col.name}</span>
                      <span className="block text-[12px] text-[#4F4438]">{col.subtitle}</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#4F4438]" strokeWidth={1.5} />
                  </button>
                ))}
                {matchedCollections.length === 0 && (
                  <p className="text-[13px] text-[#4F4438]">Sin colecciones que coincidan.</p>
                )}
              </div>
            </div>

            <div className="lg:col-span-8">
              <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438] mb-4">
                Prendas y accesorios ({matchedProducts.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {matchedProducts.slice(0, 6).map((product) => {
                  const defaultColor =
                    product.colors.find((c) => c.code === product.defaultColorCode) ||
                    product.colors[0];
                  const featured = designs.find((d) => d.id === product.featuredDesignId);
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => {
                        onSelectProduct(product);
                        onClose();
                      }}
                      className="flex items-center gap-4 p-3 bg-[#EFE0C9] hover:bg-[#E5D2B7] transition-colors text-left cursor-pointer"
                    >
                      <div className="w-16 h-20 bg-[#F6E8D4] shrink-0 overflow-hidden">
                        <GarmentVisual
                          silhouette={product.silhouette}
                          colorHex={defaultColor?.hex || '#F3EFE7'}
                          artworkKey={featured?.artworkKey}
                          designPreviewUrl={featured?.previewImageUrl}
                          externalPhotoUrl={product.frontImageUrl}
                          alt={product.name}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-[#4F4438]">{product.subcategory}</p>
                        <p className="text-[14px] font-medium text-[#1A1A1A] truncate">{product.name}</p>
                        <p className="font-mono text-[12px] text-[#1A1A1A] tabular-nums mt-1">
                          {formatCop(product.priceCop)}
                        </p>
                      </div>
                    </button>
                  );
                })}
                {matchedProducts.length === 0 && (
                  <p className="text-[13px] text-[#4F4438]">No encontramos prendas con "{query}".</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
