import React, { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import type {
  BootstrapPayload,
  CartItem,
  CustomDesignConfig,
  CustomPage,
  DesignAsset,
  Order,
  PageSectionConfig,
  Product,
  ProductColor,
  UserProfile,
} from './types';
import { apiRequest } from './lib/api';
import { getEffectivePrice } from './lib/format';
import { applyTypographyToDocument } from './lib/typography';
import { StoreTextsProvider } from './lib/storeTexts';
import { Header } from './components/Header';
import { StoreAnnouncementsOverlay } from './components/StoreAnnouncementsOverlay';
import { HeroSection } from './components/HeroSection';
import { CollectionsSection } from './components/CollectionsSection';
import { CatalogSection } from './components/CatalogSection';
import { VirtualTryOnSection } from './components/VirtualTryOnSection';
import { CustomizerSection } from './components/CustomizerSection';
import { BrandStorySection } from './components/BrandStorySection';
import { Footer } from './components/Footer';
import { SearchModal } from './components/SearchModal';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer, type AppliedPromo } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { AccountModal } from './components/AccountModal';
import { AdminShell } from './components/admin/AdminShell';

const CART_STORAGE_KEY = 'yes_boutique_cart_v1';

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

const DEFAULT_SECTION_ORDER: PageSectionConfig[] = [
  { id: 'hero', type: 'hero', label: 'Portada principal', visible: true },
  { id: 'collections', type: 'collections', label: 'Colecciones', visible: true },
  { id: 'catalog', type: 'catalog', label: 'Catálogo', visible: true },
  { id: 'tryon', type: 'tryon', label: 'Probador virtual', visible: true },
  { id: 'customizer', type: 'customizer', label: 'Personalización', visible: true },
  { id: 'story', type: 'story', label: 'Nuestra historia', visible: true },
];

export default function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'store' | 'admin'>(() =>
    typeof window !== 'undefined' && isAdminPath(window.location.pathname) ? 'admin' : 'store'
  );
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('all');

  const [searchOpen, setSearchOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [activePage, setActivePage] = useState<CustomPage | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');

  // Try-On & Customizer pre-selected state
  const [tryOnInit, setTryOnInit] = useState<{
    product?: Product | null;
    design?: DesignAsset | null;
    color?: ProductColor | null;
    customDesign?: CustomDesignConfig | null;
  }>({});
  const [customInit, setCustomInit] = useState<{
    product?: Product | null;
    color?: ProductColor | null;
  }>({});

  const [user, setUser] = useState<UserProfile | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota
    }
    if (cart.length === 0 && appliedPromo) {
      setAppliedPromo(null);
    }
  }, [cart, appliedPromo]);

  useEffect(() => {
    const onPopState = () => {
      setViewMode(isAdminPath(window.location.pathname) ? 'admin' : 'store');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const exitAdminToStore = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setViewMode('store');
  }, []);

  const openAdmin = useCallback(() => {
    if (window.location.pathname !== '/admin') {
      window.history.pushState({}, '', '/admin');
    }
    setViewMode('admin');
    window.scrollTo({ top: 0 });
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const payload = await apiRequest<BootstrapPayload>('/api/bootstrap');
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la tienda.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Apply published CMS theme variables dynamically to :root
  useEffect(() => {
    const theme = data?.site?.theme;
    if (!theme) return;
    const root = document.documentElement;
    root.style.setProperty('--yes-bg', theme.bgColor || '#F6E8D4');
    root.style.setProperty('--yes-surface', theme.surfaceColor || '#EFE0C9');
    root.style.setProperty('--yes-ink', theme.inkColor || '#1A1A1A');
    root.style.setProperty('--yes-muted', theme.mutedInkColor || '#4F4438');
    root.style.setProperty('--yes-accent', theme.accentColor || '#C4512E');
    root.style.setProperty('--yes-btn-bg', theme.buttonBgColor || '#0B4D5C');
    root.style.setProperty('--yes-btn-text', theme.buttonTextColor || '#F6E8D4');
    root.style.setProperty('--yes-border', theme.borderColor || '#D8C1A3');
    root.style.setProperty(
      '--yes-btn-radius',
      theme.buttonStyle === 'rounded' ? '999px' : theme.buttonStyle === 'soft' ? '6px' : '0px'
    );
    root.style.setProperty(
      '--yes-hero-size',
      theme.titleScale === 'compact'
        ? 'clamp(2.4rem, 4.2vw, 3.8rem)'
        : theme.titleScale === 'editorial'
        ? 'clamp(3.2rem, 6vw, 5.4rem)'
        : 'clamp(2.9rem, 5.2vw, 4.75rem)'
    );
    if (theme.headingFont) {
      root.style.setProperty(
        '--font-serif',
        `"${theme.headingFont}", Georgia, "Times New Roman", serif`
      );
    }
    if (theme.bodyFont) {
      root.style.setProperty(
        '--font-sans',
        `"${theme.bodyFont}", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
      );
    }
  }, [data?.site?.theme]);

  // Apply published YES Typography & Content Studio fonts and CSS variables
  useEffect(() => {
    if (!data?.typography && !data?.customFonts) return;
    applyTypographyToDocument(data?.typography, data?.customFonts);
  }, [data?.typography, data?.customFonts]);

  // Apply published SEO meta tags dynamically on storefront
  useEffect(() => {
    const seo = data?.site?.seo;
    if (!seo || viewMode === 'admin') return;
    if (seo.title) document.title = seo.title;
    const setMeta = (selector: string, attr: string, content: string) => {
      if (!content) return;
      let el = document.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        const keyMatch = selector.match(/\[(name|property)="([^"]+)"\]/);
        if (keyMatch) el.setAttribute(keyMatch[1], keyMatch[2]);
        document.head.appendChild(el);
      }
      el.setAttribute(attr, content);
    };
    setMeta('meta[name="description"]', 'content', seo.description);
    setMeta('meta[name="keywords"]', 'content', seo.keywords);
    setMeta('meta[name="robots"]', 'content', seo.robotsIndex ? 'index, follow' : 'noindex, nofollow');
    setMeta('meta[property="og:title"]', 'content', seo.title);
    setMeta('meta[property="og:description"]', 'content', seo.description);
    if (seo.ogImageUrl) setMeta('meta[property="og:image"]', 'content', seo.ogImageUrl);
  }, [data?.site?.seo, viewMode]);

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 2800);
  };

  const scrollToSection = (rawTarget: string) => {
    const target = rawTarget.replace(/^#/, '').trim();
    if (!target) return;
    // Match custom page slug
    const pageMatch = data?.pages?.find((p) => p.visible && (p.slug === target || `/pagina/${p.slug}` === target));
    if (pageMatch) {
      setActivePage(pageMatch);
      return;
    }
    if (viewMode !== 'store') {
      exitAdminToStore();
      setTimeout(() => {
        document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleAddToCart = ({
    product,
    color,
    size,
    quantity,
    design,
    customDesign,
  }: {
    product: Product;
    color: ProductColor;
    size: string;
    quantity: number;
    design?: DesignAsset;
    customDesign?: CustomDesignConfig;
  }) => {
    const effectiveBasePrice = getEffectivePrice(product);
    if (customDesign) {
      const surcharge = product.sku.startsWith('YES-CUS') ? 0 : 15000;
      const key = `custom_${product.id}_${Date.now()}`;
      setCart((prev) => [
        ...prev,
        {
          key,
          productId: product.id,
          sku: product.sku,
          name: `${customDesign.garmentLabel} Personalizada`,
          unitPriceCop: effectiveBasePrice + surcharge,
          quantity,
          size: customDesign.size || size,
          colorName: customDesign.colorName || color.name,
          colorHex: customDesign.colorHex || color.hex,
          silhouette: customDesign.silhouette || product.silhouette,
          artworkKey: customDesign.artworkKey || design?.artworkKey,
          customDesign,
        },
      ]);
      showToast('Diseño personalizado añadido a tu bolsa');
      setCartOpen(true);
      return;
    }

    const key = `${product.id}_${color.code}_${size}_${design?.id || 'base'}`;
    setCart((prev) => {
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) =>
          it.key === key ? { ...it, quantity: it.quantity + quantity } : it
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          sku: product.sku,
          name: product.name,
          unitPriceCop: effectiveBasePrice,
          quantity,
          size,
          colorName: color.name,
          colorHex: color.hex,
          silhouette: product.silhouette,
          designId: design?.id,
          designTitle: design?.title,
          artworkKey: design?.artworkKey,
        },
      ];
    });
    showToast(`Añadido a tu bolsa: ${product.name}`);
    setCartOpen(true);
  };

  const handleAddCustomToCart = (product: Product, customConfig: CustomDesignConfig) => {
    const key = `custom_${product.id}_${Date.now()}`;
    const surcharge = product.sku.startsWith('YES-CUS') ? 0 : 15000;
    setCart((prev) => [
      ...prev,
      {
        key,
        productId: product.id,
        sku: product.sku,
        name: `${customConfig.garmentLabel} Personalizada`,
        unitPriceCop: getEffectivePrice(product) + surcharge,
        quantity: 1,
        size: customConfig.size,
        colorName: customConfig.colorName,
        colorHex: customConfig.colorHex,
        silhouette: customConfig.silhouette,
        artworkKey: customConfig.artworkKey,
        customDesign: customConfig,
      },
    ]);
    showToast('Diseño personalizado añadido a tu bolsa');
    setCartOpen(true);
  };

  const handleUpdateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  };

  const handleRemoveItem = (key: string) => {
    setCart((prev) => prev.filter((it) => it.key !== key));
  };

  const handleOrderCreated = (_order: Order) => {
    setCart([]);
    setAppliedPromo(null);
    loadBootstrap();
  };

  const totalCartCount = cart.reduce((sum, it) => sum + it.quantity, 0);

  if (viewMode === 'admin') {
    return (
      <AdminShell
        onExit={exitAdminToStore}
        onDataChanged={loadBootstrap}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6E8D4] flex flex-col items-center justify-center gap-5">
        <img
          src="/assets/aistudio/yes_logo_cebcaf10.png"
          alt="YES"
          className="h-12 w-auto object-contain invert mix-blend-multiply opacity-90"
        />
        <p className="text-[11px] font-mono tracking-[0.2em] uppercase text-[#4F4438]">
          Cargando boutique...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F6E8D4] flex flex-col items-center justify-center px-6 text-center gap-4">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">YES — Want It, Own It.</h1>
        <p className="text-[14px] text-[#4F4438]">{error || 'Error al cargar el catálogo.'}</p>
        <button
          type="button"
          onClick={loadBootstrap}
          className="px-6 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const sections =
    data.site?.sections && data.site.sections.length > 0
      ? data.site.sections
      : DEFAULT_SECTION_ORDER;

  const activeBannerPromo = data.activePromotions?.find((p) => p.showBanner && p.bannerLabel);
  const logoUrl = data.site?.theme?.logoDarkUrl || undefined;

  const renderSection = (section: PageSectionConfig) => {
    if (!section.visible) return null;

    switch (section.type) {
      case 'hero':
        return (
          <HeroSection
            key={section.id}
            hero={data.site?.hero}
            onNavigate={scrollToSection}
            onDiscoverCollections={() => scrollToSection('colecciones')}
            onOpenCustomizer={() => scrollToSection('personalizar')}
            onOpenTryOn={() => scrollToSection('probador')}
          />
        );
      case 'collections':
        return (
          <CollectionsSection
            key={section.id}
            collections={data.collections}
            products={data.products}
            designs={data.designs}
            onExploreCollection={(colId) => {
              setSelectedCollectionId(colId);
              scrollToSection('catalogo');
            }}
            onTryOnDesign={(design) => {
              setTryOnInit((prev) => ({ ...prev, design, customDesign: null }));
              scrollToSection('probador');
            }}
          />
        );
      case 'catalog':
        return (
          <CatalogSection
            key={section.id}
            collections={data.collections}
            products={data.products}
            designs={data.designs}
            selectedCollectionId={selectedCollectionId}
            onChangeCollection={setSelectedCollectionId}
            onSelectProduct={(p) => setActiveProduct(p)}
            onQuickAdd={(product, color, size) =>
              handleAddToCart({
                product,
                color,
                size,
                quantity: 1,
                design: data.designs.find((d) => d.id === product.featuredDesignId),
              })
            }
            onTryOnProduct={(p) => {
              setTryOnInit({
                product: p,
                design: data.designs.find((d) => d.id === p.featuredDesignId),
                customDesign: null,
              });
              scrollToSection('probador');
            }}
            onCustomizeProduct={(p) => {
              setCustomInit({ product: p });
              scrollToSection('personalizar');
            }}
          />
        );
      case 'tryon':
        if (!data.tryOnEnabled) return null;
        return (
          <VirtualTryOnSection
            key={section.id}
            fittingCatalog={data.fittingCatalog}
            products={data.products}
            designs={data.designs}
            models={data.models}
            integrations={data.integrations}
            initialProduct={tryOnInit.product}
            initialDesign={tryOnInit.design}
            initialColor={tryOnInit.color}
            initialCustomDesign={tryOnInit.customDesign}
            onClearCustomDesign={() =>
              setTryOnInit((prev) => ({ ...prev, customDesign: null }))
            }
            onAddToCart={handleAddToCart}
          />
        );
      case 'customizer':
        return (
          <CustomizerSection
            key={section.id}
            products={data.products}
            designs={data.designs}
            user={user}
            initialProduct={customInit.product}
            initialColor={customInit.color}
            onAddCustomToCart={handleAddCustomToCart}
            onTryOnCustom={(p, cfg) => {
              setTryOnInit({ product: p, customDesign: cfg });
              scrollToSection('probador');
            }}
            onRequireLogin={() => setAccountOpen(true)}
          />
        );
      case 'story':
        return (
          <BrandStorySection
            key={section.id}
            community={data.community}
            onOpenCustomizer={() => scrollToSection('personalizar')}
          />
        );
      case 'promo_banner':
        return (
          <section
            key={section.id}
            id={section.id}
            className="py-16 md:py-20 border-b border-[#D8C1A3] bg-[#0B4D5C] text-[#F6E8D4]"
          >
            <div className="max-w-[1440px] mx-auto px-5 md:px-10 text-center space-y-4">
              {section.eyebrow && (
                <p className="text-[11px] font-mono tracking-[0.18em] uppercase text-[#C8B8A2]">
                  {section.eyebrow}
                </p>
              )}
              <h2 className="font-serif text-3xl md:text-5xl font-medium">
                {section.title || section.label}
              </h2>
              {section.subtitle && (
                <p className="text-[15px] text-[#DED8CD] max-w-[54ch] mx-auto">
                  {section.subtitle}
                </p>
              )}
              {section.ctaLabel && (
                <button
                  type="button"
                  onClick={() => scrollToSection(section.ctaTarget || 'catalogo')}
                  className="mt-4 px-7 py-3.5 bg-[#F6E8D4] text-[#1A1A1A] text-[12px] tracking-[0.14em] uppercase hover:bg-[#E5D2B7] transition-colors cursor-pointer"
                >
                  {section.ctaLabel}
                </button>
              )}
            </div>
          </section>
        );
      case 'editorial_gallery':
        return (
          <section
            key={section.id}
            id={section.id}
            className="py-16 md:py-24 border-b border-[#D8C1A3] bg-[#EFE0C9]"
          >
            <div className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-8">
              <div className="max-w-xl">
                {section.eyebrow && (
                  <p className="text-[11px] tracking-[0.16em] uppercase text-[#4F4438] mb-2">
                    {section.eyebrow}
                  </p>
                )}
                <h2 className="font-serif text-3xl md:text-5xl text-[#1A1A1A]">
                  {section.title || section.label}
                </h2>
                {section.subtitle && (
                  <p className="mt-3 text-[14px] text-[#4F4438]">{section.subtitle}</p>
                )}
              </div>
              {section.imageUrl && (
                <div className="aspect-[16/7] overflow-hidden border border-[#D8C1A3] bg-[#E5D2B7]">
                  <img
                    src={section.imageUrl}
                    alt={section.title || section.label}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>
          </section>
        );
      case 'testimonials':
        return (
          <section
            key={section.id}
            id={section.id}
            className="py-16 md:py-24 border-b border-[#D8C1A3] bg-[#F6E8D4]"
          >
            <div className="max-w-[1440px] mx-auto px-5 md:px-10 space-y-8 text-center">
              {section.eyebrow && (
                <p className="text-[11px] tracking-[0.16em] uppercase text-[#4F4438]">
                  {section.eyebrow}
                </p>
              )}
              <h2 className="font-serif text-3xl md:text-4xl text-[#1A1A1A]">
                {section.title || 'Voces de la comunidad YES'}
              </h2>
              {section.subtitle && (
                <p className="text-[15px] italic text-[#4F4438] max-w-[54ch] mx-auto">
                  {section.subtitle}
                </p>
              )}
            </div>
          </section>
        );
      case 'newsletter':
        return (
          <section
            key={section.id}
            id={section.id}
            className="py-16 md:py-20 border-b border-[#D8C1A3] bg-[#EFE0C9]"
          >
            <div className="max-w-[680px] mx-auto px-5 text-center space-y-4">
              {section.eyebrow && (
                <p className="text-[11px] tracking-[0.16em] uppercase text-[#4F4438]">
                  {section.eyebrow}
                </p>
              )}
              <h2 className="font-serif text-3xl md:text-4xl text-[#1A1A1A]">
                {section.title || 'Recibe lanzamientos exclusivos'}
              </h2>
              {section.subtitle && (
                <p className="text-[14px] text-[#4F4438]">{section.subtitle}</p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newsletterEmail.trim()) return;
                  showToast('Gracias por suscribirte al boletín YES');
                  setNewsletterEmail('');
                }}
                className="flex flex-col sm:flex-row gap-2 max-w-md mx-auto pt-2"
              >
                <input
                  required
                  type="email"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="flex-1 bg-[#F6E8D4] border border-[#D8C1A3] px-4 py-3 text-[13px]"
                />
                <button
                  type="submit"
                  className="px-6 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.12em] uppercase cursor-pointer"
                >
                  {section.ctaLabel || 'Suscribirme'}
                </button>
              </form>
            </div>
          </section>
        );
      default:
        return null;
    }
  };

  return (
    <StoreTextsProvider entries={data.storeTexts}>
    <div
      className="min-h-screen flex flex-col bg-[var(--yes-bg, #F6E8D4)] text-[var(--yes-ink, #1A1A1A)]"
    >
      <StoreAnnouncementsOverlay />
      <Header
        cartCount={totalCartCount}
        user={user}
        navLinks={data.site?.navLinks}
        logoUrl={logoUrl}
        promoBanner={activeBannerPromo ? `${activeBannerPromo.bannerLabel} · Código ${activeBannerPromo.code}` : null}
        onNavigate={scrollToSection}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenAccount={() => setAccountOpen(true)}
        onOpenCart={() => setCartOpen(true)}
      />

      <main className="flex-1">
        {sections.map((section) => renderSection(section))}
      </main>

      <Footer
        footer={data.site?.footer}
        pages={data.pages}
        logoUrl={logoUrl}
        contactEmail={data.site?.general?.contactEmail}
        whatsapp={data.site?.general?.whatsapp}
        onNavigate={scrollToSection}
        onOpenPage={(pg) => setActivePage(pg)}
        onOpenAdmin={openAdmin}
      />

      {/* Interactive Modals & Drawers */}
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        products={data.products}
        collections={data.collections}
        designs={data.designs}
        onSelectProduct={(p) => setActiveProduct(p)}
        onSelectCollection={(colId) => {
          setSelectedCollectionId(colId);
          scrollToSection('catalogo');
        }}
      />

      <ProductDetailModal
        product={activeProduct}
        collections={data.collections}
        designs={data.designs}
        onClose={() => setActiveProduct(null)}
        onAddToCart={handleAddToCart}
        onOpenTryOn={(p, d, c) => {
          setTryOnInit({ product: p, design: d, color: c, customDesign: null });
          scrollToSection('probador');
        }}
        onOpenCustomizer={(p, c) => {
          setCustomInit({ product: p, color: c });
          scrollToSection('personalizar');
        }}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        freeShippingThresholdCop={data.shipping.freeThresholdCop}
        standardShippingCop={data.shipping.standardCop}
        appliedPromo={appliedPromo}
        onApplyPromo={setAppliedPromo}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={cart}
        user={user}
        integrations={data.integrations}
        payments={data.payments}
        freeShippingThresholdCop={data.shipping.freeThresholdCop}
        standardShippingCop={data.shipping.standardCop}
        appliedPromo={appliedPromo}
        onApplyPromo={setAppliedPromo}
        onClose={() => setCheckoutOpen(false)}
        onOrderCreated={handleOrderCreated}
      />

      <AccountModal
        open={accountOpen}
        user={user}
        onClose={() => setAccountOpen(false)}
        onAuthChange={(u) => setUser(u)}
      />

      {/* Dynamic Informational / Legal Page Modal */}
      {activePage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-6">
          <div
            className="fixed inset-0 bg-[#1A1A1A]/55 backdrop-blur-[2px]"
            onClick={() => setActivePage(null)}
          />
          <article className="relative z-10 w-full max-w-2xl h-full md:h-auto md:max-h-[85vh] bg-[#F6E8D4] border border-[#D8C1A3] overflow-y-auto">
            <div className="sticky top-0 bg-[#F6E8D4] px-6 py-5 border-b border-[#D8C1A3] flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono tracking-[0.14em] uppercase text-[#4F4438]">
                  {activePage.category}
                </p>
                <h2 className="font-serif text-2xl md:text-3xl text-[#1A1A1A]">
                  {activePage.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActivePage(null)}
                aria-label="Cerrar página"
                className="p-2 text-[#1A1A1A] hover:bg-[#E5D2B7] cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={1.6} />
              </button>
            </div>
            <div className="p-6 md:p-8 text-[14.5px] leading-[1.75] text-[#4F4438] whitespace-pre-line">
              {activePage.content}
            </div>
          </article>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0B4D5C] text-[#F6E8D4] px-5 py-3.5 text-[12.5px] flex items-center gap-2.5 border border-[#2E2D29] shadow-lg animate-fade-rise">
          <Check className="w-4 h-4 text-[#C8B8A2]" strokeWidth={2} />
          <span>{toast}</span>
        </div>
      )}
    </div>
    </StoreTextsProvider>
  );
}

