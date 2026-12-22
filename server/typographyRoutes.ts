import crypto from 'crypto';
import fs from 'fs/promises';
import type { Express, Request } from 'express';
import type {
  CustomFontRecord,
  RichContentBlock,
  RichContentDocument,
  TypographyElementKey,
  TypographyElementStyle,
  TypographyThemePreset,
} from './types.ts';
import { requirePermission, type SessionRecord } from './auth.ts';
import {
  FONTS_DIR,
  appendAuditLog,
  appendTypographyLog,
  deleteFontFile,
  getStore,
  isSafeFilename,
  persistStore,
  resolveInsideDir,
  saveFontDataUrl,
} from './store.ts';
import { TYPOGRAPHY_ELEMENT_KEYS } from './moduleDefaults.ts';

function sanitizeString(input: unknown, maxLen = 400): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function safeFontFamilyName(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[^a-zA-Z0-9\s\-]/g, '').trim().slice(0, 60);
}

function safeHex(val: unknown, fallback = '#0E0E0D'): string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : fallback;
}

function safeUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/api/media/')) {
    return trimmed.includes('..') ? '' : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : '';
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

function sanitizeElementStyle(
  raw: Partial<TypographyElementStyle> | undefined,
  fallback: TypographyElementStyle
): TypographyElementStyle {
  if (!raw || typeof raw !== 'object') return fallback;
  return {
    fontFamily: safeFontFamilyName(raw.fontFamily) || fallback.fontFamily,
    sizeDesktop: Math.max(9, Math.min(120, Number(raw.sizeDesktop) || fallback.sizeDesktop)),
    sizeTablet: Math.max(9, Math.min(100, Number(raw.sizeTablet) || fallback.sizeTablet)),
    sizeMobile: Math.max(9, Math.min(80, Number(raw.sizeMobile) || fallback.sizeMobile)),
    weight: Math.max(100, Math.min(900, Math.round((Number(raw.weight) || fallback.weight) / 100) * 100)),
    color: safeHex(raw.color, fallback.color),
    lineHeight: Math.max(0.8, Math.min(3, Number(raw.lineHeight) || fallback.lineHeight)),
    letterSpacing: Math.max(-0.1, Math.min(0.6, Number(raw.letterSpacing ?? fallback.letterSpacing))),
    textTransform: ['none', 'uppercase', 'lowercase', 'capitalize'].includes(String(raw.textTransform))
      ? (raw.textTransform as TypographyElementStyle['textTransform'])
      : fallback.textTransform,
    textAlign: ['left', 'center', 'right', 'justify'].includes(String(raw.textAlign))
      ? (raw.textAlign as TypographyElementStyle['textAlign'])
      : fallback.textAlign,
    italic: typeof raw.italic === 'boolean' ? raw.italic : fallback.italic,
    bold: typeof raw.bold === 'boolean' ? raw.bold : fallback.bold,
    underline: typeof raw.underline === 'boolean' ? raw.underline : fallback.underline,
    paragraphSpacing: Math.max(0, Math.min(64, Number(raw.paragraphSpacing ?? fallback.paragraphSpacing))),
  };
}

function sanitizeRichBlock(raw: Record<string, unknown>): RichContentBlock | null {
  const validTypes = ['heading', 'subheading', 'paragraph', 'list', 'link', 'image', 'divider', 'callout'];
  if (!raw || typeof raw !== 'object' || !validTypes.includes(String(raw.type))) return null;
  return {
    id: sanitizeString(raw.id, 60) || `blk_${crypto.randomBytes(4).toString('hex')}`,
    type: raw.type as RichContentBlock['type'],
    text: typeof raw.text === 'string' ? raw.text.slice(0, 3000) : undefined,
    items: Array.isArray(raw.items)
      ? raw.items.map((x) => sanitizeString(x, 400)).filter(Boolean).slice(0, 40)
      : undefined,
    url: safeUrl(raw.url) || undefined,
    linkLabel: sanitizeString(raw.linkLabel, 140) || undefined,
    alt: sanitizeString(raw.alt, 140) || undefined,
    fontFamily: safeFontFamilyName(raw.fontFamily) || undefined,
    color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : undefined,
    sizePx: typeof raw.sizePx === 'number' && raw.sizePx >= 10 && raw.sizePx <= 80 ? raw.sizePx : undefined,
    bold: typeof raw.bold === 'boolean' ? raw.bold : undefined,
    italic: typeof raw.italic === 'boolean' ? raw.italic : undefined,
    align: ['left', 'center', 'right'].includes(String(raw.align))
      ? (raw.align as 'left' | 'center' | 'right')
      : undefined,
  };
}

const FONT_MIME_BY_EXT: Record<string, string> = {
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

export function registerTypographyRoutes(app: Express): void {
  // Public uploaded font serving with strict path confinement & MIME headers
  app.get('/api/fonts/:filename', async (req, res) => {
    const filename = req.params.filename;
    if (!isSafeFilename(filename)) {
      res.status(400).json({ error: 'Nombre de fuente inválido.' });
      return;
    }
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const mime = FONT_MIME_BY_EXT[ext];
    if (!mime) {
      res.status(403).json({ error: 'Formato no permitido.' });
      return;
    }
    const target = resolveInsideDir(FONTS_DIR, filename);
    if (!target) {
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }
    try {
      await fs.access(target);
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.sendFile(target);
    } catch {
      res.status(404).json({ error: 'Fuente no encontrada.' });
    }
  });

  // Public published typography payload
  app.get('/api/typography/published', async (_req, res) => {
    const store = await getStore();
    res.json({
      fonts: (store.customFonts || []).filter((f) => f.active).map(({ filename: _f, ...safe }) => safe),
      typography: store.publishedTypography,
      publishedAt: store.typographyPublishedAt,
    });
  });

  // --- ADMIN: Full Typography & Content Studio State ---
  app.get('/api/admin/typography/state', requirePermission('typography'), async (_req, res) => {
    const store = await getStore();
    const hasUnpublishedChanges =
      JSON.stringify({
        e: store.draftTypography.elements,
        s: store.draftTypography.sectionOverrides,
        r: store.draftTypography.richContents,
        c: store.draftTypography.customTexts || {},
      }) !==
      JSON.stringify({
        e: store.publishedTypography.elements,
        s: store.publishedTypography.sectionOverrides,
        r: store.publishedTypography.richContents,
        c: store.publishedTypography.customTexts || {},
      });

    res.json({
      fonts: store.customFonts.map(({ filename: _f, ...safe }) => safe),
      themes: store.typographyThemes,
      draft: store.draftTypography,
      published: store.publishedTypography,
      publishedAt: store.typographyPublishedAt,
      hasUnpublishedChanges,
      versions: (store.typographyVersions || []).slice(0, 20).map(({ snapshot: _s, ...meta }) => meta),
      logs: (store.typographyLogs || []).slice(0, 120),
    });
  });

  // --- ADMIN: Fonts Upload (WOFF/WOFF2/TTF/OTF) & Google Fonts ---
  app.post('/api/admin/typography/fonts/upload', requirePermission('typography'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const family = safeFontFamilyName(req.body?.family);
      const originalName = sanitizeString(req.body?.originalName, 140);
      const licenseNote = sanitizeString(req.body?.licenseNote, 240);
      const dataUrl = req.body?.fileDataUrl;

      if (!family) {
        res.status(400).json({ error: 'Ingresa un nombre válido para la familia tipográfica.' });
        return;
      }

      const saved = await saveFontDataUrl(dataUrl, originalName);
      const font: CustomFontRecord = {
        id: `font-${crypto.randomBytes(4).toString('hex')}`,
        family,
        label: `${family} (Archivo ${saved.format.toUpperCase()})`,
        source: 'uploaded',
        format: saved.format,
        filename: saved.filename,
        url: saved.url,
        licenseNote: licenseNote || undefined,
        active: true,
        createdAt: new Date().toISOString(),
      };
      store.customFonts.push(font);
      appendTypographyLog(store, {
        actor,
        actorRole,
        section: 'Biblioteca de fuentes',
        action: 'upload_font',
        summary: `Fuente personalizada cargada: ${font.family} (${saved.format.toUpperCase()})`,
      });
      await persistStore(store);
      const { filename: _f, ...safe } = font;
      res.status(201).json({ font: safe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error subiendo fuente.' });
    }
  });

  app.post('/api/admin/typography/fonts/google', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const family = safeFontFamilyName(req.body?.family);
    const weights = sanitizeString(req.body?.weights, 60).replace(/[^0-9;]/g, '') || '400;500;600;700';
    if (!family) {
      res.status(400).json({ error: 'Nombre de fuente inválido.' });
      return;
    }
    if (store.customFonts.some((f) => f.family.toLowerCase() === family.toLowerCase())) {
      res.status(409).json({ error: 'Esta fuente ya está en la biblioteca.' });
      return;
    }
    const font: CustomFontRecord = {
      id: `font-${crypto.randomBytes(4).toString('hex')}`,
      family,
      label: `${family} (Google Fonts)`,
      source: 'google',
      weights,
      active: true,
      createdAt: new Date().toISOString(),
    };
    store.customFonts.push(font);
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Biblioteca de fuentes',
      action: 'add_google_font',
      summary: `Fuente agregada desde Google Fonts: ${family}`,
    });
    await persistStore(store);
    res.status(201).json({ font });
  });

  app.delete('/api/admin/typography/fonts/:id', requirePermission('typography'), async (req, res) => {
    const id = String(req.params.id);
    const force = req.query.force === 'true';
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.customFonts.findIndex((f) => f.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Fuente no encontrada.' });
      return;
    }
    const font = store.customFonts[idx];
    const usedInDraft = Object.values(store.draftTypography.elements).some(
      (el) => el.fontFamily.toLowerCase() === font.family.toLowerCase()
    );
    const usedInPub = Object.values(store.publishedTypography.elements).some(
      (el) => el.fontFamily.toLowerCase() === font.family.toLowerCase()
    );
    if ((usedInDraft || usedInPub) && !force) {
      res.status(409).json({
        error: `La fuente "${font.family}" está asignada actualmente en el diseño. Cámbiala antes de eliminarla.`,
      });
      return;
    }
    store.customFonts.splice(idx, 1);
    if (font.source === 'uploaded' && font.filename) {
      await deleteFontFile(font.filename);
    }
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Biblioteca de fuentes',
      action: 'delete_font',
      summary: `Fuente eliminada: ${font.family}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // --- ADMIN: Update Draft Elements ---
  app.put('/api/admin/typography/draft/elements', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const incoming = req.body?.elements;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Configuración tipográfica inválida.' });
      return;
    }
    const nextElements = { ...store.draftTypography.elements };
    for (const key of TYPOGRAPHY_ELEMENT_KEYS) {
      if (incoming[key]) {
        nextElements[key] = sanitizeElementStyle(incoming[key], nextElements[key]);
      }
    }
    store.draftTypography.elements = nextElements;
    if (req.body?.sectionOverrides && typeof req.body.sectionOverrides === 'object') {
      store.draftTypography.sectionOverrides = req.body.sectionOverrides;
    }
    if (req.body?.customTexts && typeof req.body.customTexts === 'object') {
      const cleanTexts: Record<string, string> = {};
      for (const key of TYPOGRAPHY_ELEMENT_KEYS) {
        const val = (req.body.customTexts as Record<string, unknown>)[key];
        if (typeof val === 'string') {
          cleanTexts[key] = val.slice(0, 1000);
        }
      }
      store.draftTypography.customTexts = cleanTexts;
    }
    store.draftTypography.activeThemeId =
      typeof req.body?.activeThemeId === 'string' ? req.body.activeThemeId : store.draftTypography.activeThemeId;
    store.draftTypography.updatedAt = new Date().toISOString();

    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Editor tipográfico',
      action: 'update_elements',
      summary: 'Estilos y textos tipográficos actualizados en borrador.',
    });
    await persistStore(store);
    res.json({ draft: store.draftTypography });
  });

  // --- ADMIN: Rich Content Documents CRUD ---
  app.put('/api/admin/typography/draft/rich-content', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const b = req.body || {};
    const title = sanitizeString(b.title, 120);
    const key = sanitizeString(b.key, 80).toLowerCase().replace(/[^a-z0-9_\-]+/g, '_');
    const validCategories = [
      'productos', 'colecciones', 'portada', 'promociones', 'historia',
      'materiales', 'confeccion', 'envios', 'politicas', 'bienvenida',
    ];
    if (!title || !key) {
      res.status(400).json({ error: 'Título y clave del documento son obligatorios.' });
      return;
    }
    const blocks = (Array.isArray(b.blocks) ? b.blocks : [])
      .map((blk: Record<string, unknown>) => sanitizeRichBlock(blk))
      .filter((x: RichContentBlock | null): x is RichContentBlock => Boolean(x))
      .slice(0, 60);

    const now = new Date().toISOString();
    const existing = store.draftTypography.richContents.find((d) => d.id === b.id || d.key === key);
    if (existing) {
      existing.title = title;
      existing.category = validCategories.includes(b.category) ? b.category : existing.category;
      existing.blocks = blocks;
      existing.updatedAt = now;
    } else {
      const doc: RichContentDocument = {
        id: `rc-${crypto.randomBytes(4).toString('hex')}`,
        key,
        title,
        category: validCategories.includes(b.category) ? b.category : 'historia',
        targetId: typeof b.targetId === 'string' ? sanitizeString(b.targetId, 80) : undefined,
        blocks,
        updatedAt: now,
      };
      store.draftTypography.richContents.unshift(doc);
    }
    store.draftTypography.updatedAt = now;
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Editor de descripciones',
      action: 'save_rich_content',
      summary: `Contenido enriquecido guardado en borrador: ${title}`,
    });
    await persistStore(store);
    res.json({ richContents: store.draftTypography.richContents });
  });

  // --- ADMIN: Typography Themes CRUD ---
  app.post('/api/admin/typography/themes', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const name = sanitizeString(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'El nombre del tema es obligatorio.' });
      return;
    }
    const preset: TypographyThemePreset = {
      id: `tpreset-${crypto.randomBytes(4).toString('hex')}`,
      name,
      description: sanitizeString(req.body?.description, 200),
      isBuiltin: false,
      elements: JSON.parse(JSON.stringify(req.body?.elements || store.draftTypography.elements)),
      createdAt: new Date().toISOString(),
    };
    store.typographyThemes.push(preset);
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Temas tipográficos',
      action: 'create_theme',
      summary: `Tema tipográfico guardado: ${name}`,
    });
    await persistStore(store);
    res.status(201).json({ theme: preset });
  });

  app.post('/api/admin/typography/draft/apply-theme', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const themeId = sanitizeString(req.body?.themeId, 80);
    const targetSection = sanitizeString(req.body?.targetSection, 60);
    const theme = store.typographyThemes.find((t) => t.id === themeId);
    if (!theme) {
      res.status(404).json({ error: 'Tema no encontrado.' });
      return;
    }
    if (targetSection) {
      store.draftTypography.sectionOverrides[targetSection] = {
        fontFamily: theme.elements.headings.fontFamily,
        color: theme.elements.headings.color,
      };
    } else {
      store.draftTypography.elements = JSON.parse(JSON.stringify(theme.elements));
      store.draftTypography.activeThemeId = theme.id;
    }
    store.draftTypography.updatedAt = new Date().toISOString();
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Temas tipográficos',
      action: 'apply_theme',
      summary: `Tema "${theme.name}" aplicado en borrador${targetSection ? ` (sección: ${targetSection})` : ' (toda la tienda)'}.`,
    });
    await persistStore(store);
    res.json({ draft: store.draftTypography });
  });

  app.delete('/api/admin/typography/themes/:id', requirePermission('typography'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.typographyThemes.findIndex((t) => t.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Tema no encontrado.' });
      return;
    }
    const [removed] = store.typographyThemes.splice(idx, 1);
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Temas tipográficos',
      action: 'delete_theme',
      summary: `Tema eliminado: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // --- ADMIN: Publish / Discard / Restore Versions ---
  app.post('/api/admin/typography/publish', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const now = new Date().toISOString();

    if (!Array.isArray(store.typographyVersions)) store.typographyVersions = [];
    store.typographyVersions.unshift({
      id: `tver_${crypto.randomBytes(4).toString('hex')}`,
      label: sanitizeString(req.body?.label, 80) || `Versión publicada ${new Date(now).toLocaleDateString('es-CO')}`,
      actor,
      createdAt: now,
      snapshot: JSON.parse(JSON.stringify(store.publishedTypography)),
    });
    if (store.typographyVersions.length > 20) {
      store.typographyVersions = store.typographyVersions.slice(0, 20);
    }

    store.draftTypography.updatedAt = now;
    store.publishedTypography = JSON.parse(JSON.stringify(store.draftTypography));
    store.typographyPublishedAt = now;

    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Publicación',
      action: 'publish_typography',
      summary: 'Configuración tipográfica y contenidos publicados en la tienda.',
    });
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'YES Typography & Content Studio',
      action: 'publish',
      summary: 'Publicó cambios tipográficos y editoriales en la tienda.',
    });
    await persistStore(store);
    res.json({ ok: true, publishedAt: now });
  });

  app.post('/api/admin/typography/discard-draft', requirePermission('typography'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    store.draftTypography = JSON.parse(JSON.stringify(store.publishedTypography));
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Borrador',
      action: 'discard_draft',
      summary: 'Borrador tipográfico descartado; se restauró la versión publicada.',
    });
    await persistStore(store);
    res.json({ ok: true, draft: store.draftTypography });
  });

  app.post('/api/admin/typography/versions/:id/restore', requirePermission('typography'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const ver = (store.typographyVersions || []).find((v) => v.id === id);
    if (!ver) {
      res.status(404).json({ error: 'Versión no encontrada.' });
      return;
    }
    store.draftTypography = JSON.parse(JSON.stringify(ver.snapshot));
    store.draftTypography.updatedAt = new Date().toISOString();
    appendTypographyLog(store, {
      actor,
      actorRole,
      section: 'Historial',
      action: 'restore_version',
      summary: `Restauró "${ver.label}" al borrador (pendiente de publicar).`,
    });
    await persistStore(store);
    res.json({ ok: true, draft: store.draftTypography });
  });
}
