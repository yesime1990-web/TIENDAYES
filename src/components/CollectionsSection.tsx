import React from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import type { Collection, DesignAsset, Product } from '../types';
import { AuthorArtworkSvg } from './AuthorArtworks';
import { isSafeMediaUrl } from '../lib/format';
import { useStoreTexts } from '../lib/storeTexts';
import { resolveApiUrl } from '../lib/api';

interface CollectionsSectionProps {
  collections: Collection[];
  products: Product[];
  designs?: DesignAsset[];
  onExploreCollection: (collectionId: string) => void;
  onTryOnDesign?: (design: DesignAsset) => void;
}

export const CollectionsSection: React.FC<CollectionsSectionProps> = ({
  collections,
  products,
  designs = [],
  onExploreCollection,
  onTryOnDesign,
}) => {
  const { tx, tAttr } = useStoreTexts();
  const eyebrow = tx('collections.eyebrow', 'Archivo curado');
  const title = tx('collections.title', 'Colecciones de autor');
  const description = tx(
    'collections.description',
    'Ocho universos creativos que dialogan entre arte contemporáneo, arquitectura urbana y herencia colombiana. Nuevas cápsulas se incorporan dinámicamente desde el estudio.'
  );
  const cta = tx('collections.cta', 'Explorar colección');
  const pieceSingular = tx('collections.pieceSingular', 'pieza');
  const piecePlural = tx('collections.piecePlural', 'piezas');

  const collectionArtworks = designs
    .filter((d) => d.active && d.showInCollections === true)
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));

  return (
    <section id="colecciones" className="py-20 md:py-28 bg-[#FFFFFF] border-b border-[#D8C1A3]">
      <div className="max-w-[1440px] mx-auto px-5 md:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12 md:mb-16">
          <div>
            {eyebrow && (
              <p {...tAttr('collections.eyebrow')} className="text-[12px] tracking-[0.16em] uppercase text-[#4F4438] mb-3">
                {eyebrow}
              </p>
            )}
            {title && (
              <h2 {...tAttr('collections.title')} className="font-serif text-4xl md:text-5xl text-[#1A1A1A] font-medium leading-[1.05]">
                {title}
              </h2>
            )}
          </div>
          {description && (
            <p {...tAttr('collections.description')} className="text-[14px] md:text-[15px] text-[#4F4438] max-w-[46ch] leading-[1.6]">
              {description}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-12">
          {collections.map((col, idx) => {
            const count = products.filter((p) => p.collectionId === col.id).length;
            const isArtworkImage =
              col.coverFocal === 'artwork' && !col.artworkKey && isSafeMediaUrl(col.coverImage);
            const hasUploadedPhoto =
              !isArtworkImage &&
              isSafeMediaUrl(col.coverImage) &&
              (col.coverFocal === 'photo' ||
                Boolean(col.coverImage?.startsWith('/api/media/')) ||
                !(col.coverFocal === 'artwork' && col.artworkKey));
            const isArtworkFocus = !hasUploadedPhoto && !isArtworkImage && col.coverFocal === 'artwork' && col.artworkKey;

            return (
              <article
                key={col.id}
                className="group flex flex-col cursor-pointer"
                onClick={() => {
                  fetch(resolveApiUrl(`/api/collections/${encodeURIComponent(col.id)}/view`), { method: 'POST' }).catch(() => {});
                  onExploreCollection(col.id);
                }}
              >
                <div className="relative aspect-[4/5] overflow-hidden bg-[#FAF8F5] border border-[#D8C1A3]">
                  {isArtworkImage ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 md:p-8 bg-[#FAF8F5] group-hover:bg-[#F2ECE3] transition-colors duration-300">
                      <span className="absolute top-5 left-5 font-mono text-[11px] text-[#4F4438] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <img
                        src={col.coverImage}
                        alt={col.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                      <span className="absolute bottom-5 right-5 text-[11px] font-mono text-[#4F4438]">
                        {count} {count === 1 ? pieceSingular : piecePlural}
                      </span>
                    </div>
                  ) : isArtworkFocus ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-[#FAF8F5] group-hover:bg-[#F2ECE3] transition-colors duration-300">
                      <span className="absolute top-5 left-5 font-mono text-[11px] text-[#4F4438] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="w-[74%] h-[74%] transition-transform duration-500 group-hover:scale-[1.04]">
                        <AuthorArtworkSvg
                          artworkKey={col.artworkKey}
                          title={col.name}
                          watermarked={false}
                        />
                      </div>
                      <span className="absolute bottom-5 right-5 text-[11px] font-mono text-[#4F4438]">
                        {count} {count === 1 ? pieceSingular : piecePlural}
                      </span>
                    </div>
                  ) : (
                    <>
                      {isSafeMediaUrl(col.coverImage) && (
                        <img
                          src={col.coverImage}
                          alt={col.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.04]"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#1A1A1A]/70 via-transparent to-transparent" />
                      <span className="absolute top-5 left-5 font-mono text-[11px] text-[#F6E8D4]/90 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="absolute bottom-5 right-5 text-[11px] font-mono text-[#F6E8D4]/90">
                        {count} {count === 1 ? pieceSingular : piecePlural}
                      </span>
                    </>
                  )}
                </div>

                <div className="pt-5 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438]">
                      {col.subtitle}
                    </p>
                    <h3 className="font-serif text-[26px] text-[#1A1A1A] mt-1 leading-tight">
                      {col.name}
                    </h3>
                    <p className="mt-2 text-[13.5px] leading-[1.6] text-[#4F4438] line-clamp-2">
                      {col.description}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#D8C1A3] flex items-center justify-between text-[12px] tracking-[0.1em] uppercase text-[#1A1A1A] group-hover:opacity-65 transition-opacity">
                  <span {...tAttr('collections.cta')}>{cta}</span>
                  <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" strokeWidth={1.6} />
                </div>
              </article>
            );
          })}
        </div>

        {collectionArtworks.length > 0 && (
          <div className="mt-20 pt-14 border-t border-[#D8C1A3]">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-[11.5px] tracking-[0.16em] uppercase text-[#4F4438] mb-2">
                  Galería gráfica
                </p>
                <h3 className="font-serif text-3xl md:text-4xl text-[#1A1A1A] font-medium leading-tight">
                  Ilustraciones de autor
                </h3>
              </div>
              <p className="text-[13.5px] text-[#4F4438] max-w-[44ch] leading-[1.6]">
                Obras originales creadas para las colecciones YES. Selecciona cualquier ilustración para visualizarla en el probador virtual.
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {collectionArtworks.map((art) => {
                const col = collections.find((c) => c.id === art.collectionId);
                return (
                  <article
                    key={art.id}
                    onClick={() => onTryOnDesign?.(art)}
                    className={`group flex flex-col ${onTryOnDesign ? 'cursor-pointer' : ''}`}
                  >
                    <div className="relative aspect-[4/5] bg-[#FAF8F5] border border-[#D8C1A3] p-6 flex items-center justify-center overflow-hidden transition-colors duration-300 group-hover:bg-[#F2ECE3]">
                      <div className="w-full h-full flex items-center justify-center transition-transform duration-500 group-hover:scale-[1.04]">
                        <AuthorArtworkSvg
                          artworkKey={art.artworkKey}
                          previewImageUrl={art.previewImageUrl}
                          title={art.title}
                          watermarked
                        />
                      </div>
                      {onTryOnDesign && (
                        <span className="absolute bottom-3 right-3 px-2.5 py-1 bg-[#FFFFFF]/95 border border-[#D8C1A3] text-[10px] tracking-[0.1em] uppercase text-[#1A1A1A] inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Sparkles className="w-3 h-3" strokeWidth={1.6} />
                          Probar
                        </span>
                      )}
                    </div>
                    <div className="pt-3 space-y-1">
                      <p className="text-[10.5px] tracking-[0.12em] uppercase text-[#4F4438] truncate">
                        {col?.name || art.category}
                      </p>
                      <h4 className="font-serif text-[20px] text-[#1A1A1A] leading-snug truncate">
                        {art.title}
                      </h4>
                      {art.description && (
                        <p className="text-[12.5px] text-[#4F4438] line-clamp-2 leading-[1.5]">
                          {art.description}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
