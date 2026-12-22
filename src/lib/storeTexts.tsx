import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { StoreTextEntry, TypographyElementStyle } from '../types';
import { buildFontCssString } from './typography';

const PER_TEXT_STYLE_TAG_ID = 'yes-per-text-typography-styles';

function safeKeyAttr(key: string): string {
  return key.replace(/[^a-zA-Z0-9._\-]/g, '');
}

function safeHex(val: string | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : null;
}

export function styleOverrideToReactCss(
  style: Partial<TypographyElementStyle> | undefined,
  viewport: 'desktop' | 'tablet' | 'mobile' = 'desktop'
): React.CSSProperties {
  if (!style) return {};
  const out: React.CSSProperties = {};
  if (style.fontFamily) out.fontFamily = buildFontCssString(style.fontFamily);
  const sz =
    viewport === 'mobile'
      ? style.sizeMobile ?? style.sizeTablet ?? style.sizeDesktop
      : viewport === 'tablet'
      ? style.sizeTablet ?? style.sizeDesktop
      : style.sizeDesktop;
  if (typeof sz === 'number' && Number.isFinite(sz)) out.fontSize = `${sz}px`;
  if (style.bold === true) {
    out.fontWeight = Math.max(700, style.weight || 700);
  } else if (typeof style.weight === 'number' && Number.isFinite(style.weight)) {
    out.fontWeight = style.weight;
  } else if (style.bold === false) {
    out.fontWeight = 400;
  }
  const color = safeHex(style.color);
  if (color) out.color = color;
  if (typeof style.lineHeight === 'number' && Number.isFinite(style.lineHeight)) {
    out.lineHeight = style.lineHeight;
  }
  if (typeof style.letterSpacing === 'number' && Number.isFinite(style.letterSpacing)) {
    out.letterSpacing = `${style.letterSpacing}em`;
  }
  if (style.textTransform && ['none', 'uppercase', 'lowercase', 'capitalize'].includes(style.textTransform)) {
    out.textTransform = style.textTransform;
  }
  if (style.textAlign && ['left', 'center', 'right', 'justify'].includes(style.textAlign)) {
    out.textAlign = style.textAlign;
  }
  if (typeof style.italic === 'boolean') {
    out.fontStyle = style.italic ? 'italic' : 'normal';
  }
  if (typeof style.underline === 'boolean') {
    out.textDecoration = style.underline ? 'underline' : 'none';
  }
  if (typeof style.paragraphSpacing === 'number' && Number.isFinite(style.paragraphSpacing)) {
    out.marginBottom = `${style.paragraphSpacing}px`;
  }
  return out;
}

function buildPerTextCssRules(entries: StoreTextEntry[]): string {
  const desktop: string[] = [];
  const tablet: string[] = [];
  const mobile: string[] = [];

  for (const entry of entries) {
    const s = entry.style;
    if (!s || Object.keys(s).length === 0) continue;
    const key = safeKeyAttr(entry.key);
    if (!key) continue;

    const decls: string[] = [];
    if (s.fontFamily) decls.push(`font-family: ${buildFontCssString(s.fontFamily)} !important;`);
    if (typeof s.sizeDesktop === 'number' && Number.isFinite(s.sizeDesktop)) {
      decls.push(`font-size: ${Math.max(9, Math.min(140, s.sizeDesktop))}px !important;`);
    }
    if (s.bold === true) {
      decls.push(`font-weight: ${Math.max(700, s.weight || 700)} !important;`);
    } else if (typeof s.weight === 'number' && Number.isFinite(s.weight)) {
      decls.push(`font-weight: ${Math.max(100, Math.min(900, s.weight))} !important;`);
    } else if (s.bold === false) {
      decls.push('font-weight: 400 !important;');
    }
    const color = safeHex(s.color);
    if (color) decls.push(`color: ${color} !important;`);
    if (typeof s.lineHeight === 'number' && Number.isFinite(s.lineHeight)) {
      decls.push(`line-height: ${Math.max(0.8, Math.min(3, s.lineHeight))} !important;`);
    }
    if (typeof s.letterSpacing === 'number' && Number.isFinite(s.letterSpacing)) {
      decls.push(`letter-spacing: ${Math.max(-0.1, Math.min(0.6, s.letterSpacing))}em !important;`);
    }
    if (s.textTransform && ['none', 'uppercase', 'lowercase', 'capitalize'].includes(s.textTransform)) {
      decls.push(`text-transform: ${s.textTransform} !important;`);
    }
    if (s.textAlign && ['left', 'center', 'right', 'justify'].includes(s.textAlign)) {
      decls.push(`text-align: ${s.textAlign} !important; display: block;`);
    }
    if (typeof s.italic === 'boolean') {
      decls.push(`font-style: ${s.italic ? 'italic' : 'normal'} !important;`);
    }
    if (typeof s.underline === 'boolean') {
      decls.push(`text-decoration: ${s.underline ? 'underline' : 'none'} !important;`);
    }
    if (typeof s.paragraphSpacing === 'number' && Number.isFinite(s.paragraphSpacing)) {
      decls.push(`margin-bottom: ${Math.max(0, Math.min(80, s.paragraphSpacing))}px !important;`);
    }

    if (decls.length > 0) {
      desktop.push(`[data-yes-text="${key}"] { ${decls.join(' ')} }`);
    }
    if (typeof s.sizeTablet === 'number' && Number.isFinite(s.sizeTablet)) {
      tablet.push(`[data-yes-text="${key}"] { font-size: ${Math.max(9, Math.min(120, s.sizeTablet))}px !important; }`);
    }
    if (typeof s.sizeMobile === 'number' && Number.isFinite(s.sizeMobile)) {
      mobile.push(`[data-yes-text="${key}"] { font-size: ${Math.max(9, Math.min(100, s.sizeMobile))}px !important; }`);
    }
  }

  return [
    desktop.join('\n'),
    tablet.length ? `@media (max-width: 1024px) {\n${tablet.join('\n')}\n}` : '',
    mobile.length ? `@media (max-width: 640px) {\n${mobile.join('\n')}\n}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

interface StoreTextsContextValue {
  entriesByKey: Map<string, StoreTextEntry>;
  /** Returns the saved text (including empty string "" when intentionally cleared). Falls back only if key is absent. */
  tx: (key: string, fallback: string) => string;
  /** Returns inline style only if this key has custom typography overrides */
  txStyle: (key: string) => React.CSSProperties | undefined;
  /** Returns true if the admin saved a custom style for this key */
  hasCustomStyle: (key: string) => boolean;
  /** Returns data attribute object to enable responsive per-text CSS */
  tAttr: (key: string) => { 'data-yes-text': string };
}

const defaultContext: StoreTextsContextValue = {
  entriesByKey: new Map(),
  tx: (_key, fallback) => fallback,
  txStyle: () => undefined,
  hasCustomStyle: () => false,
  tAttr: (key) => ({ 'data-yes-text': key }),
};

const StoreTextsContext = createContext<StoreTextsContextValue>(defaultContext);

export const StoreTextsProvider: React.FC<{
  entries?: StoreTextEntry[];
  children: React.ReactNode;
}> = ({ entries = [], children }) => {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const css = buildPerTextCssRules(entries);
    let el = document.getElementById(PER_TEXT_STYLE_TAG_ID) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = PER_TEXT_STYLE_TAG_ID;
      document.head.appendChild(el);
    }
    el.textContent = css;
  }, [entries]);

  const value = useMemo<StoreTextsContextValue>(() => {
    const map = new Map<string, StoreTextEntry>();
    for (const row of entries) {
      map.set(row.key, row);
    }
    return {
      entriesByKey: map,
      tx: (key, fallback) => {
        const found = map.get(key);
        if (!found) return fallback;
        // Honor intentionally emptied text ("")
        return typeof found.value === 'string' ? found.value : fallback;
      },
      txStyle: (key) => {
        const found = map.get(key);
        if (!found?.style || Object.keys(found.style).length === 0) return undefined;
        return styleOverrideToReactCss(found.style, 'desktop');
      },
      hasCustomStyle: (key) => {
        const found = map.get(key);
        return Boolean(found?.style && Object.keys(found.style).length > 0);
      },
      tAttr: (key) => ({ 'data-yes-text': safeKeyAttr(key) }),
    };
  }, [entries]);

  return <StoreTextsContext.Provider value={value}>{children}</StoreTextsContext.Provider>;
};

export function useStoreTexts(): StoreTextsContextValue {
  return useContext(StoreTextsContext);
}
