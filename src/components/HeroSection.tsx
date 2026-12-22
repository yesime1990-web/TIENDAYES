import React from 'react';
import { ArrowDownRight, ArrowRight } from 'lucide-react';
import type { HeroConfig } from '../types';
import { useStoreTexts } from '../lib/storeTexts';

interface HeroSectionProps {
  hero?: HeroConfig;
  onNavigate: (target: string) => void;
  onDiscoverCollections: () => void;
  onOpenCustomizer: () => void;
  onOpenTryOn: () => void;
}

const DEFAULT_HERO: HeroConfig = {
  layout: 'diptych',
  eyebrow: 'Moda urbana premium · Diseño de autor',
  titleLine1: 'YES',
  titleLine2: 'Want It, Own It.',
  description:
    'Moda con identidad propia. Diseños exclusivos. Arte que puedes vestir. Prendas que expresan quién eres.',
  primaryCtaLabel: 'Descubrir colecciones',
  primaryCtaTarget: 'colecciones',
  secondaryCtaLabel: 'Personaliza tu prenda',
  secondaryCtaTarget: 'personalizar',
  tertiaryLabel: 'Ir al probador virtual',
  tertiaryTarget: 'probador',
  footerCaption: 'Cartagena · Bogotá · Envíos Colombia',
  textPosition: 'left',
  overlayOpacity: 0.45,
  leftImageUrl: '/assets/aistudio/Gemini_Generated_Image_ta9l6nta9l6nta9l_220a8877.jpeg',
  leftImageLabel: 'Woman & Tote',
  leftImageTitle: 'Marfil Atelier',
  rightImageUrl: '/assets/aistudio/Gemini_Generated_Image_mbascfmbascfmbas_258a88e2.jpeg',
  rightImageLabel: 'Urban Essentials',
  rightImageTitle: 'Heavyweight 260',
};

export const HeroSection: React.FC<HeroSectionProps> = ({
  hero,
  onNavigate,
  onDiscoverCollections,
  onOpenCustomizer,
  onOpenTryOn,
}) => {
  const { tx, tAttr } = useStoreTexts();
  const baseCfg = hero || DEFAULT_HERO;
  const cfg: HeroConfig = {
    ...baseCfg,
    promoTag: tx('hero.promoTag', baseCfg.promoTag || ''),
    eyebrow: tx('hero.eyebrow', baseCfg.eyebrow),
    titleLine1: tx('hero.titleLine1', baseCfg.titleLine1),
    titleLine2: tx('hero.titleLine2', baseCfg.titleLine2),
    description: tx('hero.description', baseCfg.description),
    primaryCtaLabel: tx('hero.primaryCtaLabel', baseCfg.primaryCtaLabel),
    secondaryCtaLabel: tx('hero.secondaryCtaLabel', baseCfg.secondaryCtaLabel),
    tertiaryLabel: tx('hero.tertiaryLabel', baseCfg.tertiaryLabel),
    footerCaption: tx('hero.footerCaption', baseCfg.footerCaption),
    leftImageLabel: tx('hero.leftImageLabel', baseCfg.leftImageLabel),
    leftImageTitle: tx('hero.leftImageTitle', baseCfg.leftImageTitle),
    rightImageLabel: tx('hero.rightImageLabel', baseCfg.rightImageLabel),
    rightImageTitle: tx('hero.rightImageTitle', baseCfg.rightImageTitle),
  };
  const triggerTarget = (target: string, fallback: () => void) => {
    if (!target) return fallback();
    if (target.startsWith('https://') || target.startsWith('http://')) {
      window.open(target, '_blank', 'noopener,noreferrer');
      return;
    }
    onNavigate(target);
  };

  const primaryBg = {
    backgroundColor: 'var(--yes-btn-bg, #0B4D5C)',
    color: 'var(--yes-btn-text, #F6E8D4)',
    borderRadius: 'var(--yes-btn-radius, 0px)',
  };
  const secondaryStyle = {
    borderColor: '#0B4D5C',
    color: '#0B4D5C',
    borderRadius: 'var(--yes-btn-radius, 0px)',
  };

  if (cfg.layout === 'full_bleed' || cfg.layout === 'editorial_center') {
    const isCentered = cfg.layout === 'editorial_center' || cfg.textPosition === 'center';
    const overlayAlpha = Math.max(0.15, Math.min(0.85, cfg.overlayOpacity ?? 0.45));
    return (
      <section
        id="inicio"
        className="relative overflow-hidden border-b min-h-[calc(100vh-80px)] lg:min-h-[680px] lg:max-h-[840px] flex items-center"
        style={{ borderColor: 'var(--yes-border, #D8C1A3)' }}
      >
        {cfg.videoUrl ? (
          <video
            src={cfg.videoUrl}
            autoPlay
            muted
            loop
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <picture className="absolute inset-0 block w-full h-full">
            {cfg.mobileImageUrl && <source media="(max-width: 767px)" srcSet={cfg.mobileImageUrl} />}
            <img
              src={cfg.leftImageUrl || DEFAULT_HERO.leftImageUrl}
              alt={cfg.titleLine1}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </picture>
        )}
        <div
          className="absolute inset-0"
          style={{ backgroundColor: `rgba(11, 77, 92, ${Math.min(0.82, overlayAlpha + 0.08)})` }}
        />
        <div
          className={`relative z-10 max-w-[1440px] mx-auto w-full px-6 md:px-12 lg:px-16 py-20 ${
            isCentered ? 'text-center flex flex-col items-center' : ''
          }`}
        >
          {cfg.promoTag && (
            <p {...tAttr('hero.promoTag')} className="inline-block px-3 py-1 mb-5 text-[11px] font-mono tracking-[0.16em] uppercase bg-[#C4512E] text-[#FBF3E8]">
              {cfg.promoTag}
            </p>
          )}
          {cfg.eyebrow && (
            <p {...tAttr('hero.eyebrow')} className="text-[12px] tracking-[0.18em] uppercase text-[#D9A21B] font-medium mb-5">
              {cfg.eyebrow}
            </p>
          )}
          {(cfg.titleLine1 || cfg.titleLine2) && (
            <h1
              className="font-serif leading-[0.98] tracking-[-0.02em] text-[#F6E8D4] font-medium"
              style={{ fontSize: 'var(--yes-hero-size, clamp(2.9rem, 5.4vw, 5rem))' }}
            >
              {cfg.titleLine1 && <span {...tAttr('hero.titleLine1')}>{cfg.titleLine1}</span>}
              {cfg.titleLine2 && <span {...tAttr('hero.titleLine2')} className="block italic font-normal mt-1 text-[#FBF3E8]">{cfg.titleLine2}</span>}
            </h1>
          )}
          {cfg.description && (
            <p {...tAttr('hero.description')} className="mt-7 text-[15px] md:text-[17px] leading-[1.65] text-[#F6E8D4]/90 max-w-[52ch]">
              {cfg.description}
            </p>
          )}
          <div className={`mt-9 flex flex-wrap items-center gap-3.5 ${isCentered ? 'justify-center' : ''}`}>
            {cfg.primaryCtaLabel && (
              <button
                type="button"
                onClick={() => triggerTarget(cfg.primaryCtaTarget, onDiscoverCollections)}
                {...tAttr('hero.primaryCtaLabel')}
                className="px-7 py-3.5 bg-[#D9A21B] text-[#1A1A1A] text-[12px] tracking-[0.14em] uppercase font-semibold hover:bg-[#F6E8D4] transition-colors flex items-center gap-2.5 whitespace-nowrap cursor-pointer"
                style={{ borderRadius: 'var(--yes-btn-radius, 0px)' }}
              >
                {cfg.primaryCtaLabel}
                <ArrowDownRight className="w-4 h-4" strokeWidth={1.6} />
              </button>
            )}
            {cfg.secondaryCtaLabel && (
              <button
                type="button"
                onClick={() => triggerTarget(cfg.secondaryCtaTarget, onOpenCustomizer)}
                {...tAttr('hero.secondaryCtaLabel')}
                className="px-7 py-3.5 border border-[#F6E8D4] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#C4512E] hover:border-[#C4512E] transition-colors whitespace-nowrap cursor-pointer"
                style={{ borderRadius: 'var(--yes-btn-radius, 0px)' }}
              >
                {cfg.secondaryCtaLabel}
              </button>
            )}
          </div>
          <div className="mt-12 pt-5 border-t border-[#F6E8D4]/25 flex flex-wrap items-center gap-6 text-[12px] text-[#F6E8D4]/85">
            {cfg.footerCaption && <span {...tAttr('hero.footerCaption')}>{cfg.footerCaption}</span>}
            {cfg.tertiaryLabel && (
              <button
                type="button"
                onClick={() => triggerTarget(cfg.tertiaryTarget, onOpenTryOn)}
                {...tAttr('hero.tertiaryLabel')}
                className="text-[#D9A21B] flex items-center gap-1.5 hover:text-[#F6E8D4] transition-colors cursor-pointer"
              >
                {cfg.tertiaryLabel}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#0B4D5C] via-[#D9A21B] to-[#C4512E]" aria-hidden="true" />
      </section>
    );
  }

  return (
    <section
      id="inicio"
      className="relative border-b overflow-hidden"
      style={{
        backgroundColor: 'var(--yes-surface, #EFE0C9)',
        borderColor: 'var(--yes-border, #D8C1A3)',
      }}
    >
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[calc(100vh-80px)] lg:min-h-[680px] lg:max-h-[840px]">
        {/* Left editorial typography column */}
        <div
          className={`lg:col-span-5 px-6 md:px-12 lg:px-14 py-14 lg:py-20 flex flex-col justify-between ${
            cfg.textPosition === 'center' ? 'text-center items-center' : ''
          }`}
        >
          <div className="animate-fade-rise">
            {cfg.promoTag && (
              <p
                {...tAttr('hero.promoTag')}
                className="inline-block px-2.5 py-1 mb-5 text-[10.5px] font-mono tracking-[0.14em] uppercase bg-[#C4512E] text-[#FBF3E8]"
              >
                {cfg.promoTag}
              </p>
            )}
            {cfg.eyebrow && (
              <p
                {...tAttr('hero.eyebrow')}
                className="text-[12px] tracking-[0.18em] uppercase mb-6 font-medium text-[#0B4D5C]"
              >
                {cfg.eyebrow}
              </p>
            )}
            {(cfg.titleLine1 || cfg.titleLine2) && (
              <h1
                className="font-serif leading-[0.98] tracking-[-0.02em] font-medium"
                style={{
                  color: 'var(--yes-ink, #1A1A1A)',
                  fontSize: 'var(--yes-hero-size, clamp(2.9rem, 5.2vw, 4.75rem))',
                }}
              >
                {cfg.titleLine1 && <span {...tAttr('hero.titleLine1')}>{cfg.titleLine1}</span>}
                {cfg.titleLine2 && (
                  <span {...tAttr('hero.titleLine2')} className="block italic font-normal mt-1 text-[#0B4D5C]">
                    {cfg.titleLine2}
                  </span>
                )}
              </h1>
            )}
            {cfg.description && (
              <p
                {...tAttr('hero.description')}
                className="mt-7 text-[15px] md:text-[16px] leading-[1.65] max-w-[44ch]"
                style={{ color: 'var(--yes-muted, #4F4438)' }}
              >
                {cfg.description}
              </p>
            )}

            <div
              className={`mt-9 flex flex-wrap items-center gap-3.5 ${
                cfg.textPosition === 'center' ? 'justify-center' : ''
              }`}
            >
              {cfg.primaryCtaLabel && (
                <button
                  type="button"
                  onClick={() => triggerTarget(cfg.primaryCtaTarget, onDiscoverCollections)}
                  {...tAttr('hero.primaryCtaLabel')}
                  className="px-7 py-3.5 text-[12px] tracking-[0.14em] uppercase font-medium hover:opacity-90 transition-opacity flex items-center gap-2.5 whitespace-nowrap cursor-pointer"
                  style={primaryBg}
                >
                  {cfg.primaryCtaLabel}
                  <ArrowDownRight className="w-4 h-4" strokeWidth={1.6} />
                </button>
              )}
              {cfg.secondaryCtaLabel && (
                <button
                  type="button"
                  onClick={() => triggerTarget(cfg.secondaryCtaTarget, onOpenCustomizer)}
                  {...tAttr('hero.secondaryCtaLabel')}
                  className="px-7 py-3.5 border text-[12px] tracking-[0.14em] uppercase font-medium hover:opacity-75 transition-opacity whitespace-nowrap cursor-pointer"
                  style={secondaryStyle}
                >
                  {cfg.secondaryCtaLabel}
                </button>
              )}
            </div>
          </div>

          <div
            className="mt-12 pt-6 border-t w-full flex flex-wrap items-center justify-between gap-4 text-[12px]"
            style={{
              borderColor: 'var(--yes-border, #D8C1A3)',
              color: 'var(--yes-muted, #4F4438)',
            }}
          >
            <div className="flex items-center gap-3">
              <span className="inline-block w-2 h-2 bg-[#C4512E]" aria-hidden="true" />
              {cfg.footerCaption && <span {...tAttr('hero.footerCaption')}>{cfg.footerCaption}</span>}
            </div>
            {cfg.tertiaryLabel && (
              <button
                type="button"
                onClick={() => triggerTarget(cfg.tertiaryTarget, onOpenTryOn)}
                {...tAttr('hero.tertiaryLabel')}
                className="flex items-center gap-1.5 text-[#0B4D5C] font-medium hover:text-[#C4512E] transition-colors whitespace-nowrap cursor-pointer"
              >
                {cfg.tertiaryLabel}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}
          </div>
        </div>

        {/* Right editorial campaign diptych */}
        <div className="lg:col-span-7 grid grid-cols-2 min-h-[420px] lg:min-h-full">
          <div className="relative overflow-hidden border-l" style={{ borderColor: 'var(--yes-border, #D8C1A3)' }}>
            {cfg.videoUrl ? (
              <video
                src={cfg.videoUrl}
                autoPlay
                muted
                loop
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <picture>
                {cfg.mobileImageUrl && <source media="(max-width: 767px)" srcSet={cfg.mobileImageUrl} />}
                <img
                  src={cfg.leftImageUrl || DEFAULT_HERO.leftImageUrl}
                  alt={cfg.leftImageTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top transition-transform duration-700 hover:scale-[1.03]"
                />
              </picture>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1A1A1A]/80 via-[#0B4D5C]/25 to-transparent p-5 md:p-7">
              {cfg.leftImageLabel && (
                <p {...tAttr('hero.leftImageLabel')} className="text-[11px] tracking-[0.16em] uppercase text-[#D9A21B] font-medium">
                  {cfg.leftImageLabel}
                </p>
              )}
              {cfg.leftImageTitle && (
                <p {...tAttr('hero.leftImageTitle')} className="font-serif text-xl md:text-2xl text-[#F6E8D4] mt-0.5">
                  {cfg.leftImageTitle}
                </p>
              )}
            </div>
          </div>

          <div className="relative overflow-hidden border-l" style={{ borderColor: 'var(--yes-border, #D8C1A3)' }}>
            <img
              src={cfg.rightImageUrl || DEFAULT_HERO.rightImageUrl}
              alt={cfg.rightImageTitle}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top transition-transform duration-700 hover:scale-[1.03]"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1A1A1A]/80 via-[#0B4D5C]/25 to-transparent p-5 md:p-7">
              {cfg.rightImageLabel && (
                <p {...tAttr('hero.rightImageLabel')} className="text-[11px] tracking-[0.16em] uppercase text-[#D9A21B] font-medium">
                  {cfg.rightImageLabel}
                </p>
              )}
              {cfg.rightImageTitle && (
                <p {...tAttr('hero.rightImageTitle')} className="font-serif text-xl md:text-2xl text-[#F6E8D4] mt-0.5">
                  {cfg.rightImageTitle}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="h-[3px] w-full bg-gradient-to-r from-[#0B4D5C] via-[#D9A21B] to-[#C4512E]" aria-hidden="true" />
    </section>
  );
};

