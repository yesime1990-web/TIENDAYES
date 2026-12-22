import React, { useState } from 'react';
import { Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import type { NavLinkConfig, UserProfile } from '../types';
import { useStoreTexts } from '../lib/storeTexts';

interface HeaderProps {
  cartCount: number;
  user: UserProfile | null;
  navLinks?: NavLinkConfig[];
  logoUrl?: string;
  promoBanner?: string | null;
  onNavigate: (target: string) => void;
  onOpenSearch: () => void;
  onOpenAccount: () => void;
  onOpenCart: () => void;
}

const DEFAULT_NAV_LINKS: NavLinkConfig[] = [
  { id: 'inicio', label: 'Inicio', target: 'inicio', visible: true },
  { id: 'colecciones', label: 'Colecciones', target: 'colecciones', visible: true },
  { id: 'catalogo', label: 'Catálogo', target: 'catalogo', visible: true },
  { id: 'probador', label: 'Probador', target: 'probador', visible: true },
  { id: 'personalizar', label: 'Personalizar', target: 'personalizar', visible: true },
  { id: 'historia', label: 'Historia', target: 'historia', visible: true },
];

export const Header: React.FC<HeaderProps> = ({
  cartCount,
  user,
  navLinks,
  logoUrl,
  promoBanner,
  onNavigate,
  onOpenSearch,
  onOpenAccount,
  onOpenCart,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { tx, tAttr } = useStoreTexts();

  const resolveNavLabel = (link: NavLinkConfig) => {
    const k = `nav.${(link.target || link.id.replace(/^nav-/, '')).trim()}`;
    return { key: k, label: tx(k, link.label) };
  };

  const visibleLinks = (navLinks && navLinks.length > 0 ? navLinks : DEFAULT_NAV_LINKS).filter(
    (link) => link.visible && !link.target.startsWith('/admin') && link.target !== 'admin'
  );
  const resolvedLogo = logoUrl || '/assets/aistudio/yes_logo_cebcaf10.png';

  const handleLink = (link: NavLinkConfig) => {
    setMobileOpen(false);
    if (link.external && (link.target.startsWith('https://') || link.target.startsWith('http://'))) {
      window.open(link.target, '_blank', 'noopener,noreferrer');
      return;
    }
    onNavigate(link.target);
  };

  return (
    <>
      {promoBanner && (
        <div
          className="w-full py-2 px-4 text-center text-[11px] tracking-[0.14em] uppercase font-medium border-b-2"
          style={{
            backgroundColor: '#0B4D5C',
            color: '#F6E8D4',
            borderColor: '#D9A21B',
          }}
        >
          {promoBanner}
        </div>
      )}
      <header
        className="sticky top-0 z-40 w-full backdrop-blur-md border-b"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--yes-bg, #FFFFFF) 94%, transparent)',
          borderColor: 'var(--yes-border, #D8C1A3)',
        }}
      >
        <div className="max-w-[1440px] mx-auto px-5 md:px-10 h-16 md:h-20 flex items-center justify-between gap-6">
          {/* Zone 1: Brand mark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menú"
              className="lg:hidden p-2 -ml-2 hover:opacity-70 transition-opacity"
              style={{ color: 'var(--yes-ink, #1A1A1A)' }}
            >
              <Menu className="w-5 h-5" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate('inicio');
              }}
              className="flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#0B4D5C] cursor-pointer"
              aria-label="YES — Inicio"
            >
              <img
                src={resolvedLogo}
                alt="YES"
                className="h-9 md:h-11 w-auto object-contain invert mix-blend-multiply"
              />
            </button>
          </div>

          {/* Zone 2: Clean single-line navigation */}
          <nav
            aria-label="Navegación principal"
            className="hidden lg:flex items-center gap-7 xl:gap-9 text-[13px] tracking-[0.04em]"
            style={{ color: 'var(--yes-muted, #4F4438)' }}
          >
            {visibleLinks.map((link) => {
              const resolved = resolveNavLabel(link);
              if (!resolved.label) return null;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleLink(link)}
                  {...tAttr(resolved.key)}
                  className="whitespace-nowrap shrink-0 py-1 hover:text-[#0B4D5C] transition-colors relative after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-0 after:h-[1.5px] after:bg-[#C4512E] hover:after:w-full after:transition-all after:duration-200 cursor-pointer"
                >
                  {resolved.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Functional utilities */}
          <div className="flex items-center gap-1 md:gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Buscar prendas"
              className="p-2.5 hover:bg-[#F2ECE3]/75 transition-colors rounded-none cursor-pointer"
              style={{ color: 'var(--yes-ink, #1A1A1A)' }}
            >
              <Search className="w-[18px] h-[18px]" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label="Mi cuenta"
              className="p-2.5 hover:bg-[#F2ECE3]/75 transition-colors flex items-center gap-1.5 cursor-pointer"
              style={{ color: 'var(--yes-ink, #1A1A1A)' }}
            >
              <User className="w-[18px] h-[18px]" strokeWidth={1.6} />
              {user && (
                <span className="hidden xl:inline text-[12px] tracking-[0.02em] max-w-[90px] truncate">
                  {user.name.split(' ')[0]}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Carrito de compras (${cartCount} artículos)`}
              className="p-2.5 hover:bg-[#F2ECE3]/75 transition-colors flex items-center gap-1.5 cursor-pointer"
              style={{ color: 'var(--yes-ink, #1A1A1A)' }}
            >
              <ShoppingBag className="w-[18px] h-[18px]" strokeWidth={1.6} />
              <span className="font-mono text-[12px] tabular-nums text-[#0B4D5C] font-semibold">{cartCount}</span>
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B4D5C] via-[#D9A21B] to-[#C4512E]" aria-hidden="true" />
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1A1A1A]/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div
            className="relative z-10 w-[82%] max-w-xs h-full flex flex-col justify-between p-6 border-r"
            style={{
              backgroundColor: 'var(--yes-bg, #FFFFFF)',
              borderColor: 'var(--yes-border, #D8C1A3)',
            }}
          >
            <div>
              <div
                className="flex items-center justify-between pb-6 border-b"
                style={{ borderColor: 'var(--yes-border, #D8C1A3)' }}
              >
                <img
                  src={resolvedLogo}
                  alt="YES"
                  className="h-9 w-auto object-contain invert mix-blend-multiply"
                />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Cerrar menú"
                  className="p-2"
                  style={{ color: 'var(--yes-ink, #1A1A1A)' }}
                >
                  <X className="w-5 h-5" strokeWidth={1.6} />
                </button>
              </div>
              <nav className="mt-6 flex flex-col divide-y divide-[#D8C1A3]">
                {visibleLinks.map((link) => {
                  const resolved = resolveNavLabel(link);
                  if (!resolved.label) return null;
                  return (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => handleLink(link)}
                      {...tAttr(resolved.key)}
                      className="py-4 text-left font-serif text-2xl hover:text-[#0B4D5C] transition-colors cursor-pointer"
                      style={{ color: 'var(--yes-ink, #1A1A1A)' }}
                    >
                      {resolved.label}
                    </button>
                  );
                })}
              </nav>
            </div>
            <div
              className="pt-6 border-t"
              style={{ borderColor: 'var(--yes-border, #D8C1A3)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAccount();
                }}
                {...tAttr('header.accountLabel')}
                className="w-full py-3 bg-[#0B4D5C] text-[#F6E8D4] hover:bg-[#083A45] transition-colors text-[13px] tracking-[0.06em] cursor-pointer"
              >
                {user ? `Cuenta · ${user.name}` : tx('header.accountLabel', 'Mi cuenta')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

