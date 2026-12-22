import type { CSSProperties } from 'react';
import type {
  CustomFontRecord,
  TypographyElementKey,
  TypographyElementStyle,
  TypographySnapshot,
} from '../types';

export const TYPOGRAPHY_ELEMENT_LABELS: Record<
  TypographyElementKey,
  { label: string; group: string; sample: string }
> = {
  logo: { label: 'Logotipo y marca', group: 'Identidad', sample: 'YES — WANT IT, OWN IT.' },
  heroTitle: { label: 'Título principal (Hero)', group: 'Portada', sample: 'Moda urbana de autor.' },
  subtitle: { label: 'Subtítulos', group: 'Portada', sample: 'Ediciones numeradas hechas en Colombia.' },
  headings: { label: 'Encabezados de sección', group: 'Editorial', sample: 'Colecciones de Archivo' },
  productDesc: { label: 'Descripciones de producto', group: 'Catálogo', sample: 'Algodón peinado 260 gsm con corte estructurado.' },
  collectionDesc: { label: 'Descripciones de colección', group: 'Catálogo', sample: 'Piezas inspiradas en arquitectura y memoria visual.' },
  infoText: { label: 'Textos informativos', group: 'General', sample: 'Envíos asegurados a toda Colombia en 3 a 5 días hábiles.' },
  buttons: { label: 'Botones y acciones', group: 'Interfaz', sample: 'AGREGAR A LA BOLSA' },
  navMenu: { label: 'Menú de navegación', group: 'Navegación', sample: 'COLECCIONES · CATÁLOGO · PROBADOR' },
  prices: { label: 'Precios', group: 'Catálogo', sample: '$189.000 COP' },
  promoTags: { label: 'Etiquetas promocionales', group: 'Marketing', sample: 'EDICIÓN LIMITADA' },
  forms: { label: 'Formularios e inputs', group: 'Interfaz', sample: 'Nombre completo · Correo electrónico' },
  footer: { label: 'Pie de página', group: 'Navegación', sample: '© YES Studio · Todos los derechos reservados.' },
  cart: { label: 'Bolsa de compra', group: 'Checkout', sample: 'Resumen de tu bolsa · Subtotal COP' },
  checkout: { label: 'Proceso de pago', group: 'Checkout', sample: 'Transferencia, billeteras o pasarela segura.' },
  editorial: { label: 'Bloques editoriales', group: 'Editorial', sample: 'Cada prenda nace de una ilustración original de estudio.' },
  newsletter: { label: 'Suscripción / Newsletter', group: 'Marketing', sample: 'Recibe acceso anticipado a próximos drops.' },
};

export function sanitizeFontFamilyName(family: string): string {
  return family.replace(/[^a-zA-Z0-9\s\-]/g, '').trim().slice(0, 60);
}

export function buildFontCssString(family: string): string {
  const safe = sanitizeFontFamilyName(family) || 'Manrope';
  return `"${safe}", system-ui, -apple-system, sans-serif`;
}

export function styleToReactCss(
  style: TypographyElementStyle | undefined,
  viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop'
): CSSProperties {
  if (!style) return {};
  const fontSize =
    viewport === 'mobile'
      ? style.sizeMobile
      : viewport === 'tablet'
      ? style.sizeTablet
      : style.sizeDesktop;
  return {
    fontFamily: buildFontCssString(style.fontFamily),
    fontSize: `${fontSize}px`,
    fontWeight: style.bold ? Math.max(600, style.weight) : style.weight,
    color: style.color,
    lineHeight: style.lineHeight,
    letterSpacing: `${style.letterSpacing}em`,
    textTransform: style.textTransform,
    textAlign: style.textAlign,
    fontStyle: style.italic ? 'italic' : 'normal',
    textDecoration: style.underline ? 'underline' : 'none',
    marginBottom: `${style.paragraphSpacing}px`,
  };
}

const FONT_STYLE_TAG_ID = 'yes-dynamic-fonts-style';
const GOOGLE_FONTS_LINK_ID = 'yes-dynamic-google-fonts';
const TYPO_VARS_STYLE_ID = 'yes-dynamic-typography-vars';

export function ensureFontsLoaded(fonts: CustomFontRecord[] | undefined): void {
  if (!fonts || typeof document === 'undefined') return;

  // 1. Google Fonts dynamic stylesheet link
  const googleFamilies = fonts
    .filter((f) => f.active && f.source === 'google')
    .map((f) => sanitizeFontFamilyName(f.family))
    .filter(Boolean);

  if (googleFamilies.length > 0) {
    const query = googleFamilies
      .map((fam) => `family=${encodeURIComponent(fam).replace(/%20/g, '+')}:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400`)
      .join('&');
    const href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    let link = document.getElementById(GOOGLE_FONTS_LINK_ID) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = GOOGLE_FONTS_LINK_ID;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }

  // 2. Uploaded custom @font-face rules (validated server URLs only)
  const uploadedRules = fonts
    .filter((f) => f.active && f.source === 'uploaded' && f.url && f.url.startsWith('/api/fonts/'))
    .map((f) => {
      const safeFam = sanitizeFontFamilyName(f.family);
      const format =
        f.format === 'woff2'
          ? 'woff2'
          : f.format === 'woff'
          ? 'woff'
          : f.format === 'otf'
          ? 'opentype'
          : 'truetype';
      const safeUrl = f.url!.replace(/[^a-zA-Z0-9\-._/]/g, '');
      return `@font-face { font-family: "${safeFam}"; src: url("${safeUrl}") format("${format}"); font-display: swap; }`;
    })
    .join('\n');

  let styleEl = document.getElementById(FONT_STYLE_TAG_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = FONT_STYLE_TAG_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = uploadedRules;
}

export function applyTypographyToDocument(
  typography: TypographySnapshot | undefined,
  fonts: CustomFontRecord[] | undefined
): void {
  if (typeof document === 'undefined') return;
  ensureFontsLoaded(fonts);
  if (!typography?.elements) return;

  const root = document.documentElement;
  const e = typography.elements;
  if (e.headings?.fontFamily) {
    root.style.setProperty('--font-serif', buildFontCssString(e.headings.fontFamily));
  }
  if (e.infoText?.fontFamily) {
    root.style.setProperty('--font-sans', buildFontCssString(e.infoText.fontFamily));
  }

  // Generate responsive CSS variables per typography element key
  const desktopLines: string[] = [];
  const tabletLines: string[] = [];
  const mobileLines: string[] = [];
  (Object.keys(e) as TypographyElementKey[]).forEach((key) => {
    const s = e[key];
    if (!s) return;
    desktopLines.push(
      `--typo-${key}-font: ${buildFontCssString(s.fontFamily)};`,
      `--typo-${key}-size: ${s.sizeDesktop}px;`,
      `--typo-${key}-weight: ${s.bold ? Math.max(600, s.weight) : s.weight};`,
      `--typo-${key}-color: ${s.color};`,
      `--typo-${key}-lh: ${s.lineHeight};`,
      `--typo-${key}-ls: ${s.letterSpacing}em;`
    );
    tabletLines.push(`--typo-${key}-size: ${s.sizeTablet}px;`);
    mobileLines.push(`--typo-${key}-size: ${s.sizeMobile}px;`);
  });

  let varsEl = document.getElementById(TYPO_VARS_STYLE_ID) as HTMLStyleElement | null;
  if (!varsEl) {
    varsEl = document.createElement('style');
    varsEl.id = TYPO_VARS_STYLE_ID;
    document.head.appendChild(varsEl);
  }
  varsEl.textContent = [
    `:root { ${desktopLines.join(' ')} }`,
    `@media (max-width: 1024px) { :root { ${tabletLines.join(' ')} } }`,
    `@media (max-width: 640px) { :root { ${mobileLines.join(' ')} } }`,
  ].join('\n');
}
