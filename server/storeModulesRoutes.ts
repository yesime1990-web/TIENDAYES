import crypto from 'crypto';
import type { Express, Request } from 'express';
import type {
  ShippingZone,
  StoreAnnouncement,
  StoreDatabase,
  StoreTextEntry,
  TypographyElementStyle,
} from './types.ts';
import { requirePermission, type SessionRecord } from './auth.ts';
import { appendAuditLog, getStore, persistStore } from './store.ts';

function sanitizeString(input: unknown, maxLen = 400): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function safeHex(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
}

function safeUrl(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim().slice(0, 320);
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return trimmed;
    return '';
  } catch {
    return '';
  }
}

function getActor(req: Request): { actor: string; actorRole: string } {
  const s = (req as Request & { session?: SessionRecord }).session;
  return {
    actor: s?.username || s?.email || 'admin',
    actorRole: s?.adminRole || 'owner',
  };
}

function safeFontFamily(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const clean = input.replace(/[^a-zA-Z0-9\s\-]/g, '').trim().slice(0, 60);
  return clean || undefined;
}

function sanitizeTextStyleOverride(raw: unknown): Partial<TypographyElementStyle> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: Partial<TypographyElementStyle> = {};
  const fam = safeFontFamily(r.fontFamily);
  if (fam) out.fontFamily = fam;
  if (r.sizeDesktop !== undefined && r.sizeDesktop !== null && r.sizeDesktop !== '') {
    const n = Number(r.sizeDesktop);
    if (Number.isFinite(n)) out.sizeDesktop = Math.max(9, Math.min(140, n));
  }
  if (r.sizeTablet !== undefined && r.sizeTablet !== null && r.sizeTablet !== '') {
    const n = Number(r.sizeTablet);
    if (Number.isFinite(n)) out.sizeTablet = Math.max(9, Math.min(120, n));
  }
  if (r.sizeMobile !== undefined && r.sizeMobile !== null && r.sizeMobile !== '') {
    const n = Number(r.sizeMobile);
    if (Number.isFinite(n)) out.sizeMobile = Math.max(9, Math.min(100, n));
  }
  if (r.weight !== undefined && r.weight !== null && r.weight !== '') {
    const n = Number(r.weight);
    if (Number.isFinite(n)) out.weight = Math.max(100, Math.min(900, Math.round(n / 100) * 100));
  }
  if (typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color.trim())) {
    out.color = r.color.trim();
  }
  if (r.lineHeight !== undefined && r.lineHeight !== null && r.lineHeight !== '') {
    const n = Number(r.lineHeight);
    if (Number.isFinite(n)) out.lineHeight = Math.max(0.8, Math.min(3, Number(n.toFixed(2))));
  }
  if (r.letterSpacing !== undefined && r.letterSpacing !== null && r.letterSpacing !== '') {
    const n = Number(r.letterSpacing);
    if (Number.isFinite(n)) out.letterSpacing = Math.max(-0.1, Math.min(0.6, Number(n.toFixed(3))));
  }
  if (['none', 'uppercase', 'lowercase', 'capitalize'].includes(String(r.textTransform))) {
    out.textTransform = r.textTransform as TypographyElementStyle['textTransform'];
  }
  if (['left', 'center', 'right', 'justify'].includes(String(r.textAlign))) {
    out.textAlign = r.textAlign as TypographyElementStyle['textAlign'];
  }
  if (typeof r.italic === 'boolean') out.italic = r.italic;
  if (typeof r.bold === 'boolean') out.bold = r.bold;
  if (typeof r.underline === 'boolean') out.underline = r.underline;
  if (r.paragraphSpacing !== undefined && r.paragraphSpacing !== null && r.paragraphSpacing !== '') {
    const n = Number(r.paragraphSpacing);
    if (Number.isFinite(n)) out.paragraphSpacing = Math.max(0, Math.min(80, n));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeEditableText(input: unknown, maxLen = 2000): string {
  if (typeof input !== 'string') return '';
  return input.slice(0, maxLen);
}

export function createDefaultStoreTexts(): StoreTextEntry[] {
  const year = new Date().getFullYear();
  const rows: Array<[string, string, string, string, boolean?]> = [
    // Marca y encabezado
    ['brand.name', 'Marca y encabezado', 'Nombre de la marca', 'YES'],
    ['brand.slogan', 'Marca y encabezado', 'Eslogan oficial', 'Want it, own it.'],
    ['header.accountLabel', 'Marca y encabezado', 'Botón Mi cuenta (móvil)', 'Mi cuenta'],

    // Menú principal
    ['nav.inicio', 'Menú principal', 'Enlace Inicio', 'Inicio'],
    ['nav.colecciones', 'Menú principal', 'Enlace Colecciones', 'Colecciones'],
    ['nav.catalogo', 'Menú principal', 'Enlace Catálogo', 'Catálogo'],
    ['nav.probador', 'Menú principal', 'Enlace Probador virtual', 'Probador'],
    ['nav.personalizar', 'Menú principal', 'Enlace Personalizar', 'Personalizar'],
    ['nav.historia', 'Menú principal', 'Enlace Historia', 'Historia'],

    // Portada (Hero)
    ['hero.promoTag', 'Portada (Hero)', 'Etiqueta promocional superior', ''],
    ['hero.eyebrow', 'Portada (Hero)', 'Etiqueta editorial superior', 'Moda urbana premium · Diseño de autor'],
    ['hero.titleLine1', 'Portada (Hero)', 'Título principal (línea 1)', 'YES'],
    ['hero.titleLine2', 'Portada (Hero)', 'Título principal (línea 2)', 'Want It, Own It.'],
    ['hero.description', 'Portada (Hero)', 'Descripción principal', 'Moda con identidad propia. Diseños exclusivos. Arte que puedes vestir. Prendas que expresan quién eres.', true],
    ['hero.primaryCtaLabel', 'Portada (Hero)', 'Botón principal', 'Descubrir colecciones'],
    ['hero.secondaryCtaLabel', 'Portada (Hero)', 'Botón secundario', 'Personaliza tu prenda'],
    ['hero.tertiaryLabel', 'Portada (Hero)', 'Enlace terciario', 'Ir al probador virtual'],
    ['hero.footerCaption', 'Portada (Hero)', 'Texto informativo inferior', 'Cartagena · Bogotá · Envíos Colombia'],
    ['hero.leftImageLabel', 'Portada (Hero)', 'Etiqueta imagen izquierda', 'Woman & Tote'],
    ['hero.leftImageTitle', 'Portada (Hero)', 'Título imagen izquierda', 'Marfil Atelier'],
    ['hero.rightImageLabel', 'Portada (Hero)', 'Etiqueta imagen derecha', 'Urban Essentials'],
    ['hero.rightImageTitle', 'Portada (Hero)', 'Título imagen derecha', 'Heavyweight 260'],

    // Colecciones
    ['collections.eyebrow', 'Colecciones', 'Etiqueta superior', 'Archivo curado'],
    ['collections.title', 'Colecciones', 'Título de sección', 'Colecciones de autor'],
    ['collections.description', 'Colecciones', 'Descripción de sección', 'Ocho universos creativos que dialogan entre arte contemporáneo, arquitectura urbana y herencia colombiana. Nuevas cápsulas se incorporan dinámicamente desde el estudio.', true],
    ['collections.cta', 'Colecciones', 'Botón explorar colección', 'Explorar colección'],
    ['collections.pieceSingular', 'Colecciones', 'Etiqueta 1 pieza', 'pieza'],
    ['collections.piecePlural', 'Colecciones', 'Etiqueta varias piezas', 'piezas'],

    // Catálogo y productos
    ['catalog.eyebrow', 'Catálogo y productos', 'Etiqueta superior', 'Boutique · Precios en pesos colombianos (COP)'],
    ['catalog.title', 'Catálogo y productos', 'Título sección catálogo', 'Catálogo completo'],
    ['catalog.filterAll', 'Catálogo y productos', 'Filtro Todo', 'Todo'],
    ['catalog.filterCamisetas', 'Catálogo y productos', 'Filtro Camisetas', 'Camisetas'],
    ['catalog.filterTops', 'Catálogo y productos', 'Filtro Tops', 'Tops'],
    ['catalog.filterAccesorios', 'Catálogo y productos', 'Filtro Accesorios', 'Accesorios'],
    ['catalog.filtersBtn', 'Catálogo y productos', 'Botón Filtros', 'Filtros'],
    ['catalog.clearFilters', 'Catálogo y productos', 'Botón Limpiar filtros', 'Limpiar filtros'],
    ['catalog.emptyMessage', 'Catálogo y productos', 'Mensaje sin resultados', 'No hay prendas con esta combinación de filtros.'],
    ['catalog.emptyCta', 'Catálogo y productos', 'Botón ver todo el catálogo', 'Ver todo el catálogo'],
    ['catalog.limitedBadge', 'Catálogo y productos', 'Etiqueta Edición limitada', 'Edición limitada'],
    ['catalog.quickAddBtn', 'Catálogo y productos', 'Botón Añadir rápido', 'Añadir rápido'],
    ['catalog.viewDetails', 'Catálogo y productos', 'Botón Ver ficha', 'Ver ficha'],
    ['catalog.customizeBtn', 'Catálogo y productos', 'Botón Personalizar', 'Personalizar'],
    ['catalog.availableSuffix', 'Catálogo y productos', 'Etiqueta disponibilidad', 'disp.'],
    ['catalog.outOfStock', 'Catálogo y productos', 'Etiqueta agotado', 'Agotado'],

    // Detalle de producto
    ['product.colorLabel', 'Detalle de producto', 'Etiqueta Color', 'Color'],
    ['product.artworkLabel', 'Detalle de producto', 'Etiqueta Ilustración', 'Ilustración de autor'],
    ['product.sizeLabel', 'Detalle de producto', 'Etiqueta Talla', 'Talla'],
    ['product.addToCart', 'Detalle de producto', 'Botón agregar al carrito', 'Agregar a la bolsa'],
    ['product.compositionLabel', 'Detalle de producto', 'Etiqueta Composición', 'Composición:'],
    ['product.fitLabel', 'Detalle de producto', 'Etiqueta Hormado', 'Hormado / Corte:'],
    ['product.careLabel', 'Detalle de producto', 'Etiqueta Cuidado', 'Cuidado:'],

    // Probador virtual
    ['tryon.guideTitle', 'Probador virtual', 'Título guía fotográfica', 'Guía para mejor resultado:'],
    ['tryon.guideLine1', 'Probador virtual', 'Consejo fotográfico 1', '· Encuadre de cuerpo completo o desde la cintura.'],
    ['tryon.guideLine2', 'Probador virtual', 'Consejo fotográfico 2', '· Iluminación frontal natural y uniforme.'],
    ['tryon.guideLine3', 'Probador virtual', 'Consejo fotográfico 3', '· Postura relajada con brazos ligeramente separados.'],
    ['tryon.guideLine4', 'Probador virtual', 'Consejo fotográfico 4', '· Fondo sencillo para preservar contornos.'],
    ['tryon.emptyModels', 'Probador virtual', 'Mensaje sin modelos compatibles', 'No hay modelos compatibles con ese filtro.'],
    ['tryon.designsLabel', 'Probador virtual', 'Etiqueta Diseños compatibles', 'Diseños YES compatibles'],
    ['tryon.privacyNotice', 'Probador virtual', 'Aviso de privacidad', 'No publicar ni usar mis imágenes para entrenar modelos de IA.', true],

    // Personalizador
    ['customizer.eyebrow', 'Personalizador', 'Etiqueta superior', 'Estudio creativo YES'],
    ['customizer.title', 'Personalizador', 'Título principal', 'Personaliza tu prenda'],
    ['customizer.description', 'Personalizador', 'Descripción', 'Sube tu propia ilustración (PNG, JPG o SVG), combina arte exclusivo YES o añade tipografía de autor. Arrastra sobre la prenda para ubicar con precisión.', true],
    ['customizer.dragHint', 'Personalizador', 'Indicación de arrastre', 'Arrastra sobre la prenda para mover el estampado'],

    // Nuestra historia y comunidad
    ['story.eyebrow', 'Nuestra historia', 'Etiqueta superior', 'Nuestra historia'],
    ['story.title', 'Nuestra historia', 'Título principal', 'Arte que puedes vestir. Identidad que permanece.'],
    ['story.paragraph1', 'Nuestra historia', 'Párrafo 1', 'YES nace de la unión entre moda, creatividad y expresión personal. Cada diseño representa una idea, una inspiración y una forma diferente de interpretar el mundo.', true],
    ['story.paragraph2', 'Nuestra historia', 'Párrafo 2', 'No buscamos producir prendas comunes. Creamos piezas con identidad, ilustraciones originales y propuestas visuales que convierten la ropa en una expresión artística.', true],
    ['story.slogan', 'Nuestra historia', 'Frase destacada', 'YES — Want It, Own It.'],
    ['story.cta', 'Nuestra historia', 'Botón acción', 'Crear una pieza propia'],
    ['community.eyebrow', 'Comunidad YES', 'Etiqueta superior', 'Comunidad YES'],
    ['community.title', 'Comunidad YES', 'Título galería', 'Así se viste el archivo'],
    ['community.note', 'Comunidad YES', 'Nota de autorización', 'Fotografías publicadas con autorización'],

    // Boletín / Newsletter
    ['newsletter.eyebrow', 'Boletín y redes', 'Etiqueta superior', 'Lista privada de lanzamientos'],
    ['newsletter.title', 'Boletín y redes', 'Título principal', 'Acceso anticipado a ediciones limitadas'],
    ['newsletter.description', 'Boletín y redes', 'Descripción', 'Recibe avisos cuando abrimos nuevas colecciones cápsula, ilustraciones seriadas y experiencias de taller. Sin spam.', true],
    ['newsletter.namePlaceholder', 'Boletín y redes', 'Placeholder nombre', 'Tu nombre'],
    ['newsletter.emailPlaceholder', 'Boletín y redes', 'Placeholder correo', 'tu@correo.com'],
    ['forms.newsletterBtn', 'Boletín y redes', 'Botón suscripción', 'Suscribirme'],
    ['newsletter.socialTitle', 'Boletín y redes', 'Título redes sociales', 'Conecta con el taller'],

    // Bolsa de compras (Carrito)
    ['cart.title', 'Bolsa de compra (Carrito)', 'Título de la bolsa', 'Tu bolsa'],
    ['cart.freeShippingUnlocked', 'Bolsa de compra (Carrito)', 'Envío gratis desbloqueado', 'Envío nacional gratis desbloqueado'],
    ['cart.empty', 'Bolsa de compra (Carrito)', 'Título bolsa vacía', 'Tu bolsa está vacía'],
    ['cart.emptyDescription', 'Bolsa de compra (Carrito)', 'Descripción bolsa vacía', 'Explora nuestras colecciones o crea una pieza única en el estudio de personalización.', true],
    ['cart.emptyCta', 'Bolsa de compra (Carrito)', 'Botón seguir explorando', 'Seguir explorando'],
    ['cart.promoPlaceholder', 'Bolsa de compra (Carrito)', 'Placeholder código promo', 'Código promocional'],
    ['cart.promoApplyBtn', 'Bolsa de compra (Carrito)', 'Botón aplicar código', 'Aplicar'],
    ['cart.subtotalLabel', 'Bolsa de compra (Carrito)', 'Etiqueta Subtotal', 'Subtotal'],
    ['cart.shippingLabel', 'Bolsa de compra (Carrito)', 'Etiqueta Envío estimado', 'Envío estimado'],
    ['cart.freeLabel', 'Bolsa de compra (Carrito)', 'Texto Gratis', 'Gratis'],
    ['cart.totalLabel', 'Bolsa de compra (Carrito)', 'Etiqueta Total estimado', 'Total estimado'],
    ['cart.checkoutBtn', 'Bolsa de compra (Carrito)', 'Botón ir a pagar', 'Continuar al pago'],
    ['cart.disclaimer', 'Bolsa de compra (Carrito)', 'Aviso cambios y confección', 'Cambios y garantías hasta 30 días en prendas sin uso. Prendas personalizadas bajo encargo: 3 a 5 días hábiles de confección.', true],

    // Checkout y pagos
    ['checkout.eyebrow', 'Checkout y pagos', 'Etiqueta superior', 'Checkout Colombia'],
    ['checkout.title', 'Checkout y pagos', 'Título principal', 'Finalizar pedido YES'],
    ['checkout.shippingLabel', 'Checkout y pagos', 'Texto envío', 'Envío nacional'],
    ['checkout.subtotalLabel', 'Checkout y pagos', 'Etiqueta Subtotal', 'Subtotal'],
    ['checkout.totalLabel', 'Checkout y pagos', 'Etiqueta Total a pagar', 'Total a pagar'],
    ['checkout.confirmBtn', 'Checkout y pagos', 'Botón confirmar pedido', 'Confirmar pedido'],
    ['checkout.successTitle', 'Checkout y pagos', 'Confirmación de pedido', '¡Pedido registrado!'],
    ['payments.notice', 'Checkout y pagos', 'Aviso general de pagos', 'Los pagos se confirman únicamente tras verificación real.', true],
    ['shipping.notice', 'Avisos y formularios', 'Aviso general de envíos', 'Envíos a toda Colombia desde nuestro taller.', true],
    ['forms.requiredError', 'Avisos y formularios', 'Error campo obligatorio', 'Por favor completa todos los campos obligatorios.'],

    // Búsqueda y cuenta
    ['search.placeholder', 'Búsqueda y cuenta', 'Placeholder buscador', 'Buscar camisetas, tops, tote bags, Cartagena, oversize...'],
    ['search.collectionsTitle', 'Búsqueda y cuenta', 'Título colecciones buscador', 'Colecciones'],
    ['account.eyebrow', 'Búsqueda y cuenta', 'Etiqueta área de clientes', 'Área de clientes'],

    // Pie de página
    ['footer.aboutText', 'Pie de página', 'Descripción de la marca', 'Moda urbana premium e ilustraciones exclusivas de autor. Prendas con identidad propia desde Colombia.', true],
    ['footer.navTitle', 'Pie de página', 'Título columna navegación', 'Navegación'],
    ['footer.shippingTitle', 'Pie de página', 'Título columna envíos', 'Envíos y garantías'],
    ['footer.shippingLine1', 'Pie de página', 'Línea de envíos 1', 'Ciudades principales: 2 a 4 días hábiles.'],
    ['footer.shippingLine2', 'Pie de página', 'Línea de envíos 2', 'Prendas personalizadas: 3 a 5 días hábiles de confección.'],
    ['footer.shippingLine3', 'Pie de página', 'Línea de envíos 3', 'Cambios por talla o defecto dentro de 30 días.'],
    ['footer.shippingLine4', 'Pie de página', 'Línea de envíos 4', 'Pagos en COP vía transferencia, Nequi o medios habilitados.'],
    ['footer.legalTitle', 'Pie de página', 'Título columna legal', 'Propiedad creativa'],
    ['footer.legalText', 'Pie de página', 'Texto legal principal', 'Todas las ilustraciones, composiciones y piezas de autor son propiedad intelectual exclusiva de YES.', true],
    ['footer.legalSubtext', 'Pie de página', 'Texto legal secundario', 'Los archivos maestros de producción se almacenan en acceso privado exclusivo para taller.', true],
    ['footer.copyright', 'Pie de página', 'Derechos reservados', `© ${year} YES — Want It, Own It. Todos los derechos reservados.`],
    ['footer.origin', 'Pie de página', 'Etiqueta origen y moneda', 'Hecho en Colombia · COP'],
  ];

  return rows.map(([key, group, label, defaultValue, multiline]) => ({
    key,
    group,
    label,
    defaultValue,
    value: defaultValue,
    ...(multiline ? { multiline: true } : {}),
  }));
}

function getSiteSeedValue(store: StoreDatabase, key: string): string | undefined {
  const hero = store.publishedSite?.hero;
  const footer = store.publishedSite?.footer;
  const nav = store.publishedSite?.navLinks || [];

  switch (key) {
    case 'hero.promoTag':
      return hero?.promoTag;
    case 'hero.eyebrow':
      return hero?.eyebrow;
    case 'hero.titleLine1':
      return hero?.titleLine1;
    case 'hero.titleLine2':
      return hero?.titleLine2;
    case 'hero.description':
      return hero?.description;
    case 'hero.primaryCtaLabel':
      return hero?.primaryCtaLabel;
    case 'hero.secondaryCtaLabel':
      return hero?.secondaryCtaLabel;
    case 'hero.tertiaryLabel':
      return hero?.tertiaryLabel;
    case 'hero.footerCaption':
      return hero?.footerCaption;
    case 'hero.leftImageLabel':
      return hero?.leftImageLabel;
    case 'hero.leftImageTitle':
      return hero?.leftImageTitle;
    case 'hero.rightImageLabel':
      return hero?.rightImageLabel;
    case 'hero.rightImageTitle':
      return hero?.rightImageTitle;
    case 'footer.aboutText':
      return footer?.aboutText;
    case 'footer.shippingLine1':
      return footer?.shippingLines?.[0];
    case 'footer.shippingLine2':
      return footer?.shippingLines?.[1];
    case 'footer.shippingLine3':
      return footer?.shippingLines?.[2];
    case 'footer.shippingLine4':
      return footer?.shippingLines?.[3];
    case 'footer.legalTitle':
      return footer?.legalTitle;
    case 'footer.legalText':
      return footer?.legalText;
    case 'footer.legalSubtext':
      return footer?.legalSubtext;
    case 'footer.copyright':
      return footer?.copyrightText;
    default:
      if (key.startsWith('nav.')) {
        const target = key.slice(4);
        const match = nav.find((n) => n.target === target || n.id === `nav-${target}` || n.id === target);
        return match?.label;
      }
      return undefined;
  }
}

function syncSiteFieldFromTextEntry(store: StoreDatabase, key: string, value: string): void {
  const apply = (site?: StoreDatabase['publishedSite']) => {
    if (!site) return;
    if (key.startsWith('hero.') && site.hero) {
      const field = key.slice(5) as keyof typeof site.hero;
      if (
        field === 'promoTag' ||
        field === 'eyebrow' ||
        field === 'titleLine1' ||
        field === 'titleLine2' ||
        field === 'description' ||
        field === 'primaryCtaLabel' ||
        field === 'secondaryCtaLabel' ||
        field === 'tertiaryLabel' ||
        field === 'footerCaption' ||
        field === 'leftImageLabel' ||
        field === 'leftImageTitle' ||
        field === 'rightImageLabel' ||
        field === 'rightImageTitle'
      ) {
        site.hero[field] = value;
      }
    }
    if (key.startsWith('footer.') && site.footer) {
      if (key === 'footer.aboutText') site.footer.aboutText = value;
      else if (key === 'footer.legalTitle') site.footer.legalTitle = value;
      else if (key === 'footer.legalText') site.footer.legalText = value;
      else if (key === 'footer.legalSubtext') site.footer.legalSubtext = value;
      else if (key === 'footer.copyright') site.footer.copyrightText = value;
      else if (key.startsWith('footer.shippingLine')) {
        const idx = Number(key.slice('footer.shippingLine'.length)) - 1;
        if (idx >= 0 && idx < 4) {
          const lines = [...(site.footer.shippingLines || ['', '', '', ''])];
          while (lines.length < 4) lines.push('');
          lines[idx] = value;
          site.footer.shippingLines = lines;
        }
      }
    }
    if (key.startsWith('nav.') && Array.isArray(site.navLinks)) {
      const target = key.slice(4);
      const match = site.navLinks.find(
        (n) => n.target === target || n.id === `nav-${target}` || n.id === target
      );
      if (match) match.label = value;
    }
  };
  apply(store.publishedSite);
  apply(store.draftSite);
}

export function mergeStoreTextsWithDefaults(
  existingList: StoreTextEntry[] | undefined,
  store: StoreDatabase
): StoreTextEntry[] {
  const defaults = createDefaultStoreTexts();
  const existingMap = new Map((existingList || []).map((row) => [row.key, row]));

  const merged: StoreTextEntry[] = defaults.map((def) => {
    const existing = existingMap.get(def.key);
    const siteSeed = getSiteSeedValue(store, def.key);
    const effectiveDefault = siteSeed !== undefined ? siteSeed : def.defaultValue;
    if (existing) {
      existingMap.delete(def.key);
      return {
        ...def,
        ...existing,
        group: def.group,
        label: def.label,
        multiline: def.multiline,
        defaultValue: existing.defaultValue !== undefined ? existing.defaultValue : effectiveDefault,
        value: typeof existing.value === 'string' ? existing.value : effectiveDefault,
      };
    }
    return {
      ...def,
      defaultValue: effectiveDefault,
      value: effectiveDefault,
    };
  });

  // Preserve any custom keys previously added by the admin
  for (const extra of existingMap.values()) {
    merged.push(extra);
  }
  return merged;
}

export function getPublishedStoreTexts(store: StoreDatabase): StoreTextEntry[] {
  return mergeStoreTextsWithDefaults(store.publishedTexts, store);
}

function isAnnouncementActiveNow(a: StoreAnnouncement): boolean {
  if (!a.active) return false;
  const now = Date.now();
  if (a.startDate) {
    const start = Date.parse(a.startDate);
    if (!Number.isNaN(start) && now < start) return false;
  }
  if (a.endDate) {
    const end = Date.parse(a.endDate);
    if (!Number.isNaN(end) && now > end) return false;
  }
  return true;
}

export function registerStoreModulesRoutes(app: Express): void {
  // === PUBLIC READ (published texts, scheduled active announcements, active shipping zones) ===
  app.get('/api/store-modules/public', async (_req, res) => {
    const store = await getStore();
    const texts = getPublishedStoreTexts(store);
    const textsMap: Record<string, string> = {};
    for (const row of texts) textsMap[row.key] = row.value;
    res.json({
      texts: textsMap,
      entries: texts,
      textsPublishedAt: store.textsPublishedAt || null,
      announcements: (store.announcements || []).filter(isAnnouncementActiveNow),
      shippingZones: (store.shippingZones || [])
        .filter((z) => z.active)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    });
  });

  // === STAGE 4: STOREFRONT TEXTS & PER-ELEMENT TYPOGRAPHY ===
  app.get('/api/admin/texts', requirePermission('typography'), async (_req, res) => {
    const store = await getStore();
    const draftMerged = mergeStoreTextsWithDefaults(store.draftTexts, store);
    const pubMerged = mergeStoreTextsWithDefaults(store.publishedTexts, store);
    store.draftTexts = draftMerged;
    store.publishedTexts = pubMerged;
    res.json({
      draftTexts: draftMerged,
      publishedTexts: pubMerged,
      publishedAt: store.textsPublishedAt || null,
    });
  });

  // Save a single text element (value may be completely empty ""!) + optional independent typography style
  app.put('/api/admin/texts/item', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const key = sanitizeString(req.body?.key, 100);
    if (!key) {
      res.status(400).json({ error: 'Clave de texto inválida.' });
      return;
    }

    const nextValue =
      typeof req.body?.value === 'string' ? sanitizeEditableText(req.body.value, 2000) : '';
    const hasStyleField = Object.prototype.hasOwnProperty.call(req.body || {}, 'style');
    const sanitizedStyle = hasStyleField ? sanitizeTextStyleOverride(req.body?.style) : undefined;
    const publishNow = req.body?.publishNow !== false;
    const now = new Date().toISOString();

    const draftList = mergeStoreTextsWithDefaults(store.draftTexts, store);
    const existing = draftList.find((it) => it.key === key);

    if (existing) {
      existing.previousValue = existing.value;
      existing.previousStyle = existing.style ? { ...existing.style } : undefined;
      existing.value = nextValue;
      if (hasStyleField) {
        existing.style = sanitizedStyle;
      }
      existing.updatedAt = now;
    } else {
      draftList.push({
        key,
        group: sanitizeString(req.body?.group, 60) || 'Personalizados',
        label: sanitizeString(req.body?.label, 100) || key,
        defaultValue: sanitizeEditableText(req.body?.defaultValue, 2000),
        value: nextValue,
        style: sanitizedStyle,
        multiline: Boolean(req.body?.multiline),
        updatedAt: now,
      });
    }

    store.draftTexts = draftList;

    if (publishNow) {
      const pubList = mergeStoreTextsWithDefaults(store.publishedTexts, store);
      const updatedEntry = draftList.find((it) => it.key === key)!;
      const pubIdx = pubList.findIndex((it) => it.key === key);
      if (pubIdx >= 0) {
        pubList[pubIdx] = JSON.parse(JSON.stringify(updatedEntry));
      } else {
        pubList.push(JSON.parse(JSON.stringify(updatedEntry)));
      }
      store.publishedTexts = pubList;
      store.textsPublishedAt = now;
      syncSiteFieldFromTextEntry(store, key, updatedEntry.value);
    }

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Textos y tipografía',
      action: publishNow ? 'save_and_publish_item' : 'save_item_draft',
      summary: `${publishNow ? 'Actualizó y publicó' : 'Guardó borrador de'} "${existing?.label || key}".`,
    });
    await persistStore(store);
    res.json({
      ok: true,
      entry: draftList.find((it) => it.key === key),
      draftTexts: store.draftTexts,
      publishedAt: store.textsPublishedAt || null,
    });
  });

  // Restore previous saved value/style or original default for a single element
  app.post('/api/admin/texts/item/restore', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const key = sanitizeString(req.body?.key, 100);
    const mode: 'previous' | 'default' = req.body?.mode === 'default' ? 'default' : 'previous';
    const draftList = mergeStoreTextsWithDefaults(store.draftTexts, store);
    const existing = draftList.find((it) => it.key === key);
    if (!existing) {
      res.status(404).json({ error: 'Elemento de texto no encontrado.' });
      return;
    }

    const now = new Date().toISOString();
    if (mode === 'default') {
      existing.previousValue = existing.value;
      existing.previousStyle = existing.style ? { ...existing.style } : undefined;
      existing.value = existing.defaultValue;
      existing.style = undefined;
    } else if (existing.previousValue !== undefined) {
      const prevVal = existing.previousValue;
      const prevSty = existing.previousStyle ? { ...existing.previousStyle } : undefined;
      existing.previousValue = existing.value;
      existing.previousStyle = existing.style ? { ...existing.style } : undefined;
      existing.value = prevVal;
      existing.style = prevSty;
    } else {
      existing.value = existing.defaultValue;
      existing.style = undefined;
    }
    existing.updatedAt = now;
    store.draftTexts = draftList;

    const pubList = mergeStoreTextsWithDefaults(store.publishedTexts, store);
    const pubIdx = pubList.findIndex((it) => it.key === key);
    if (pubIdx >= 0) pubList[pubIdx] = JSON.parse(JSON.stringify(existing));
    store.publishedTexts = pubList;
    store.textsPublishedAt = now;
    syncSiteFieldFromTextEntry(store, key, existing.value);

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Textos y tipografía',
      action: mode === 'default' ? 'restore_item_default' : 'restore_item_previous',
      summary: `Restauró "${existing.label}" (${mode === 'default' ? 'original' : 'versión anterior'}).`,
    });
    await persistStore(store);
    res.json({ ok: true, entry: existing, draftTexts: store.draftTexts, publishedAt: now });
  });

  app.put('/api/admin/texts/draft', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const updates = req.body?.entries;
    if (!Array.isArray(updates)) {
      res.status(400).json({ error: 'Formato inválido de textos.' });
      return;
    }
    const base = mergeStoreTextsWithDefaults(store.draftTexts, store);
    const byKey = new Map(base.map((row) => [row.key, row]));
    const now = new Date().toISOString();

    for (const raw of updates.slice(0, 260)) {
      if (!raw || typeof raw.key !== 'string') continue;
      const existing = byKey.get(raw.key);
      const nextValue = typeof raw.value === 'string' ? sanitizeEditableText(raw.value, 2000) : '';
      const hasStyle = Object.prototype.hasOwnProperty.call(raw, 'style');
      const nextStyle = hasStyle ? sanitizeTextStyleOverride(raw.style) : undefined;
      if (existing) {
        if (existing.value !== nextValue) existing.previousValue = existing.value;
        existing.value = nextValue;
        if (hasStyle) existing.style = nextStyle;
        existing.updatedAt = now;
      } else {
        const cleanKey = sanitizeString(raw.key, 80);
        if (!cleanKey) continue;
        byKey.set(cleanKey, {
          key: cleanKey,
          group: sanitizeString(raw.group, 60) || 'Personalizados',
          label: sanitizeString(raw.label, 100) || cleanKey,
          defaultValue: sanitizeEditableText(raw.defaultValue, 2000),
          value: nextValue,
          style: nextStyle,
          updatedAt: now,
        });
      }
    }
    store.draftTexts = Array.from(byKey.values());
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Textos y tipografía',
      action: 'save_draft',
      summary: `Borrador de textos guardado (${updates.length} entrada(s)).`,
    });
    await persistStore(store);
    res.json({ ok: true, draftTexts: store.draftTexts });
  });

  app.post('/api/admin/texts/publish', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const merged = mergeStoreTextsWithDefaults(store.draftTexts, store);
    store.draftTexts = merged;
    store.publishedTexts = JSON.parse(JSON.stringify(merged));
    store.textsPublishedAt = new Date().toISOString();
    for (const item of store.publishedTexts || []) {
      syncSiteFieldFromTextEntry(store, item.key, item.value);
    }
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Textos y tipografía',
      action: 'publish_texts',
      summary: 'Textos y estilos tipográficos publicados oficialmente.',
    });
    await persistStore(store);
    res.json({ ok: true, publishedTexts: store.publishedTexts, publishedAt: store.textsPublishedAt });
  });

  app.post('/api/admin/texts/reset', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const fresh = createDefaultStoreTexts();
    store.draftTexts = fresh;
    store.publishedTexts = JSON.parse(JSON.stringify(fresh));
    store.textsPublishedAt = new Date().toISOString();
    for (const item of fresh) {
      syncSiteFieldFromTextEntry(store, item.key, item.value);
    }
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Textos y tipografía',
      action: 'reset_draft',
      summary: 'Textos y tipografías restaurados a los valores originales.',
    });
    await persistStore(store);
    res.json({ ok: true, draftTexts: store.draftTexts, publishedAt: store.textsPublishedAt });
  });

  // === STAGE 5: ANNOUNCEMENTS & POPUPS ===
  app.get('/api/admin/announcements', requirePermission('promotions'), async (_req, res) => {
    const store = await getStore();
    res.json({ announcements: store.announcements || [] });
  });

  app.post('/api/admin/announcements', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const b = req.body || {};
    const title = sanitizeString(b.title, 100);
    const message = sanitizeString(b.message, 400);
    if (!title && !message) {
      res.status(400).json({ error: 'Ingresa al menos un título o mensaje para el aviso.' });
      return;
    }
    const now = new Date().toISOString();
    const item: StoreAnnouncement = {
      id: `ann-${crypto.randomBytes(4).toString('hex')}`,
      title: title || 'Aviso',
      message,
      type: ['top_bar', 'popup', 'banner', 'inline'].includes(b.type) ? b.type : 'top_bar',
      fontFamily: sanitizeString(b.fontFamily, 60) || 'Manrope',
      fontSizePx: Math.max(10, Math.min(36, Number(b.fontSizePx) || 12)),
      textColor: safeHex(b.textColor, '#FAFAFA'),
      bgColor: safeHex(b.bgColor, '#0E0E0D'),
      position: ['top', 'bottom', 'center'].includes(b.position) ? b.position : 'top',
      ctaLabel: sanitizeString(b.ctaLabel, 40),
      ctaUrl: safeUrl(b.ctaUrl),
      startDate: sanitizeString(b.startDate, 40),
      endDate: sanitizeString(b.endDate, 40),
      devices: ['all', 'desktop', 'mobile'].includes(b.devices) ? b.devices : 'all',
      placement: ['all', 'home', 'catalog', 'checkout'].includes(b.placement) ? b.placement : 'all',
      active: b.active !== false,
      createdAt: now,
      updatedAt: now,
    };
    if (!Array.isArray(store.announcements)) store.announcements = [];
    store.announcements.unshift(item);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Avisos',
      action: 'create',
      summary: `Aviso creado: ${item.title} (${item.type})`,
    });
    await persistStore(store);
    res.status(201).json({ announcement: item });
  });

  app.put('/api/admin/announcements/:id', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const item = (store.announcements || []).find((a) => a.id === String(req.params.id));
    if (!item) {
      res.status(404).json({ error: 'Aviso no encontrado.' });
      return;
    }
    const b = req.body || {};
    if (typeof b.title === 'string') item.title = sanitizeString(b.title, 100);
    if (typeof b.message === 'string') item.message = sanitizeString(b.message, 400);
    if (['top_bar', 'popup', 'banner', 'inline'].includes(b.type)) item.type = b.type;
    if (typeof b.fontFamily === 'string') item.fontFamily = sanitizeString(b.fontFamily, 60) || item.fontFamily;
    if (b.fontSizePx !== undefined) item.fontSizePx = Math.max(10, Math.min(36, Number(b.fontSizePx) || item.fontSizePx));
    if (b.textColor !== undefined) item.textColor = safeHex(b.textColor, item.textColor);
    if (b.bgColor !== undefined) item.bgColor = safeHex(b.bgColor, item.bgColor);
    if (['top', 'bottom', 'center'].includes(b.position)) item.position = b.position;
    if (typeof b.ctaLabel === 'string') item.ctaLabel = sanitizeString(b.ctaLabel, 40);
    if (typeof b.ctaUrl === 'string') item.ctaUrl = safeUrl(b.ctaUrl);
    if (typeof b.startDate === 'string') item.startDate = sanitizeString(b.startDate, 40);
    if (typeof b.endDate === 'string') item.endDate = sanitizeString(b.endDate, 40);
    if (['all', 'desktop', 'mobile'].includes(b.devices)) item.devices = b.devices;
    if (['all', 'home', 'catalog', 'checkout'].includes(b.placement)) item.placement = b.placement;
    if (typeof b.active === 'boolean') item.active = b.active;
    item.updatedAt = new Date().toISOString();
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Avisos',
      action: 'update',
      summary: `Aviso actualizado: ${item.title}`,
    });
    await persistStore(store);
    res.json({ announcement: item });
  });

  app.post('/api/admin/announcements/:id/duplicate', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const orig = (store.announcements || []).find((a) => a.id === String(req.params.id));
    if (!orig) {
      res.status(404).json({ error: 'Aviso no encontrado.' });
      return;
    }
    const now = new Date().toISOString();
    const copy: StoreAnnouncement = {
      ...orig,
      id: `ann-${crypto.randomBytes(4).toString('hex')}`,
      title: `${orig.title} (copia)`,
      active: false,
      createdAt: now,
      updatedAt: now,
    };
    store.announcements = store.announcements || [];
    store.announcements.unshift(copy);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Avisos',
      action: 'duplicate',
      summary: `Aviso duplicado: ${orig.title}`,
    });
    await persistStore(store);
    res.status(201).json({ announcement: copy });
  });

  app.delete('/api/admin/announcements/:id', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const list = store.announcements || [];
    const idx = list.findIndex((a) => a.id === String(req.params.id));
    if (idx < 0) {
      res.status(404).json({ error: 'Aviso no encontrado.' });
      return;
    }
    const [removed] = list.splice(idx, 1);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Avisos',
      action: 'delete',
      summary: `Aviso eliminado: ${removed.title}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === STAGE 6: SHIPPING ZONES & ORDER TRACKING ===
  app.get('/api/admin/shipping/zones', requirePermission('settings'), async (_req, res) => {
    const store = await getStore();
    const zones = [...(store.shippingZones || [])].sort((a, b) => a.sortOrder - b.sortOrder);
    res.json({
      zones,
      fallbackStandardCop: store.publishedSite.general.shippingStandardCop,
      fallbackFreeThresholdCop: store.publishedSite.general.freeShippingThresholdCop,
    });
  });

  app.post('/api/admin/shipping/zones', requirePermission('settings'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const b = req.body || {};
    const name = sanitizeString(b.name, 80);
    if (!name) {
      res.status(400).json({ error: 'El nombre de la zona es obligatorio.' });
      return;
    }
    const now = new Date().toISOString();
    const zone: ShippingZone = {
      id: `ship-${crypto.randomBytes(4).toString('hex')}`,
      name,
      regions: sanitizeString(b.regions, 240),
      rateCop: Math.max(0, Math.round(Number(b.rateCop) || 0)),
      freeThresholdCop: Math.max(0, Math.round(Number(b.freeThresholdCop) || 0)),
      estimatedDays: sanitizeString(b.estimatedDays, 60) || '2 a 5 días hábiles',
      carrierHint: sanitizeString(b.carrierHint, 80),
      active: b.active !== false,
      sortOrder: (store.shippingZones || []).length + 1,
      createdAt: now,
      updatedAt: now,
    };
    if (!Array.isArray(store.shippingZones)) store.shippingZones = [];
    store.shippingZones.push(zone);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Envíos',
      action: 'create_zone',
      summary: `Zona de envío creada: ${zone.name} ($${zone.rateCop.toLocaleString('es-CO')} COP)`,
    });
    await persistStore(store);
    res.status(201).json({ zone });
  });

  app.put('/api/admin/shipping/zones/:id', requirePermission('settings'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const zone = (store.shippingZones || []).find((z) => z.id === String(req.params.id));
    if (!zone) {
      res.status(404).json({ error: 'Zona no encontrada.' });
      return;
    }
    const b = req.body || {};
    if (typeof b.name === 'string' && b.name.trim()) zone.name = sanitizeString(b.name, 80);
    if (typeof b.regions === 'string') zone.regions = sanitizeString(b.regions, 240);
    if (b.rateCop !== undefined) zone.rateCop = Math.max(0, Math.round(Number(b.rateCop) || 0));
    if (b.freeThresholdCop !== undefined) zone.freeThresholdCop = Math.max(0, Math.round(Number(b.freeThresholdCop) || 0));
    if (typeof b.estimatedDays === 'string') zone.estimatedDays = sanitizeString(b.estimatedDays, 60);
    if (typeof b.carrierHint === 'string') zone.carrierHint = sanitizeString(b.carrierHint, 80);
    if (typeof b.active === 'boolean') zone.active = b.active;
    zone.updatedAt = new Date().toISOString();
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Envíos',
      action: 'update_zone',
      summary: `Zona de envío actualizada: ${zone.name}`,
    });
    await persistStore(store);
    res.json({ zone });
  });

  app.delete('/api/admin/shipping/zones/:id', requirePermission('settings'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const list = store.shippingZones || [];
    const idx = list.findIndex((z) => z.id === String(req.params.id));
    if (idx < 0) {
      res.status(404).json({ error: 'Zona no encontrada.' });
      return;
    }
    const [removed] = list.splice(idx, 1);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Envíos',
      action: 'delete_zone',
      summary: `Zona de envío eliminada: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.patch('/api/admin/orders/:id/shipping', requirePermission('orders'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const order = store.orders.find((o) => o.id === String(req.params.id));
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }
    const b = req.body || {};
    if (typeof b.trackingNumber === 'string') order.trackingNumber = sanitizeString(b.trackingNumber, 80);
    if (typeof b.shippingCarrier === 'string') order.shippingCarrier = sanitizeString(b.shippingCarrier, 80);
    if (typeof b.trackingUrl === 'string') order.trackingUrl = safeUrl(b.trackingUrl);
    order.updatedAt = new Date().toISOString();
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Envíos',
      action: 'order_tracking',
      summary: `Guía actualizada para ${order.orderNumber}: ${order.shippingCarrier || 'Sin transportadora'} ${order.trackingNumber || ''}`.trim(),
    });
    await persistStore(store);
    res.json({ ok: true, order });
  });
}
