import React from 'react';
import type { CustomPage, FooterConfig } from '../types';
import { useStoreTexts } from '../lib/storeTexts';

interface FooterProps {
  footer?: FooterConfig;
  pages?: CustomPage[];
  logoUrl?: string;
  contactEmail?: string;
  whatsapp?: string;
  onNavigate: (sectionId: string) => void;
  onOpenPage?: (page: CustomPage) => void;
  onOpenAdmin?: () => void;
}

const DEFAULT_FOOTER: FooterConfig = {
  aboutText:
    'Moda urbana premium e ilustraciones exclusivas de autor. Prendas con identidad propia desde Colombia.',
  shippingLines: [
    'Ciudades principales: 2 a 4 días hábiles.',
    'Prendas personalizadas: 3 a 5 días hábiles de confección.',
    'Cambios por talla o defecto dentro de 30 días.',
    'Pagos en COP vía Wompi, Mercado Pago, PSE y transferencia.',
  ],
  legalTitle: 'Propiedad creativa',
  legalText:
    'Todas las ilustraciones, composiciones y piezas de autor son propiedad intelectual exclusiva de YES.',
  legalSubtext:
    'Los archivos maestros de producción se almacenan en acceso privado exclusivo para taller.',
  copyrightText: `© ${new Date().getFullYear()} YES — Want It, Own It. Todos los derechos reservados.`,
};

export const Footer: React.FC<FooterProps> = ({
  footer,
  pages,
  logoUrl,
  contactEmail,
  whatsapp,
  onNavigate,
  onOpenPage,
  onOpenAdmin,
}) => {
  const { tx, tAttr } = useStoreTexts();
  const cfg = footer || DEFAULT_FOOTER;
  const visiblePages = (pages || []).filter((p) => p.visible);
  const aboutText = tx('footer.aboutText', cfg.aboutText);
  const navTitle = tx('footer.navTitle', 'Navegación');
  const shippingTitle = tx('footer.shippingTitle', 'Envíos y garantías');
  const defaultLines = cfg.shippingLines || DEFAULT_FOOTER.shippingLines;
  const shippingLines = [
    tx('footer.shippingLine1', defaultLines[0] || ''),
    tx('footer.shippingLine2', defaultLines[1] || ''),
    tx('footer.shippingLine3', defaultLines[2] || ''),
    tx('footer.shippingLine4', defaultLines[3] || ''),
  ];
  const legalTitle = tx('footer.legalTitle', cfg.legalTitle);
  const legalText = tx('footer.legalText', cfg.legalText);
  const legalSubtext = tx('footer.legalSubtext', cfg.legalSubtext || '');
  const copyrightText = tx('footer.copyright', cfg.copyrightText);
  const originText = tx('footer.origin', 'Hecho en Colombia · COP');

  return (
    <footer className="bg-[#1A1A1A] text-[#F6E8D4] border-t-4 border-[#C4512E]">
      <div className="max-w-[1440px] mx-auto px-5 md:px-10 py-14 md:py-16 grid grid-cols-1 md:grid-cols-12 gap-10">
        <div className="md:col-span-4 space-y-4">
          <img
            src={logoUrl || '/assets/aistudio/yes_logo_cebcaf10.png'}
            alt="YES"
            className="h-11 w-auto object-contain"
          />
          {aboutText && (
            <p {...tAttr('footer.aboutText')} className="text-[13.5px] leading-[1.65] text-[#D8C1A3] max-w-[34ch]">
              {aboutText}
            </p>
          )}
          {(contactEmail || whatsapp) && (
            <div className="text-[12px] text-[#F6E8D4]/85 space-y-1 pt-1">
              {contactEmail && <p>{contactEmail}</p>}
              {whatsapp && <p>WhatsApp: {whatsapp}</p>}
            </div>
          )}
        </div>

        <div className="md:col-span-2 space-y-2.5 text-[13px]">
          {navTitle && (
            <p {...tAttr('footer.navTitle')} className="text-[11px] tracking-[0.14em] uppercase text-[#D9A21B] font-medium mb-3">
              {navTitle}
            </p>
          )}
          {[
            { id: 'colecciones', label: tx('nav.colecciones', 'Colecciones'), key: 'nav.colecciones' },
            { id: 'catalogo', label: tx('nav.catalogo', 'Catálogo'), key: 'nav.catalogo' },
            { id: 'probador', label: tx('nav.probador', 'Probador virtual'), key: 'nav.probador' },
            { id: 'personalizar', label: tx('nav.personalizar', 'Personalizar'), key: 'nav.personalizar' },
            { id: 'historia', label: tx('nav.historia', 'Nuestra historia'), key: 'nav.historia' },
          ].map((item) =>
            item.label ? (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                {...tAttr(item.key)}
                className="block text-[#F6E8D4]/85 hover:text-[#D9A21B] transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ) : null
          )}
        </div>

        <div className="md:col-span-3 space-y-2.5 text-[13px] text-[#D8C1A3]">
          {shippingTitle && (
            <p {...tAttr('footer.shippingTitle')} className="text-[11px] tracking-[0.14em] uppercase text-[#D9A21B] font-medium mb-3">
              {shippingTitle}
            </p>
          )}
          {shippingLines.map((line, i) =>
            line ? (
              <p key={i} {...tAttr(`footer.shippingLine${i + 1}`)}>
                {line}
              </p>
            ) : null
          )}
        </div>

        <div className="md:col-span-3 space-y-2.5 text-[13px] text-[#D8C1A3]">
          {legalTitle && (
            <p {...tAttr('footer.legalTitle')} className="text-[11px] tracking-[0.14em] uppercase text-[#D9A21B] font-medium mb-3">
              {legalTitle}
            </p>
          )}
          {legalText && <p {...tAttr('footer.legalText')}>{legalText}</p>}
          {legalSubtext && (
            <p {...tAttr('footer.legalSubtext')} className="text-[12px] text-[#F6E8D4]/70">
              {legalSubtext}
            </p>
          )}
          {visiblePages.length > 0 && onOpenPage && (
            <div className="pt-3 flex flex-wrap gap-x-4 gap-y-2 text-[12px]">
              {visiblePages.map((pg) => (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => onOpenPage(pg)}
                  className="underline underline-offset-4 text-[#F6E8D4]/85 hover:text-[#D9A21B] cursor-pointer"
                >
                  {pg.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-[#D8C1A3]/20">
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-[#D8C1A3]">
          {copyrightText && <span {...tAttr('footer.copyright')}>{copyrightText}</span>}
          <div className="flex items-center gap-4">
            {originText && <span {...tAttr('footer.origin')}>{originText}</span>}
            {onOpenAdmin && (
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenAdmin();
                }}
                className="text-[11px] text-[#F6E8D4]/75 hover:text-[#D9A21B] underline underline-offset-4 transition-colors cursor-pointer"
              >
                Admin
              </a>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};

