import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type { Express, Request } from 'express';
import type {
  CustomFontRecord,
  DesignAsset,
  FittingColorItem,
  FittingGarmentColorConfig,
  FittingGarmentItem,
  FittingPrintAlign,
  FittingPrintLocation,
  GarmentSilhouette,
  ModelBodyType,
  ModelLine,
  ModelReference,
  ModelSkinTone,
} from './types.ts';
import {
  isFieldChanged,
  rejectIfNonOwnerModifiesIdentity,
  requirePermission,
  type SessionRecord,
} from './auth.ts';
import {
  PRIVATE_MASTERS_DIR,
  UPLOADS_DIR,
  appendAuditLog,
  appendFittingLog,
  createBackupSnapshot,
  deleteFontFile,
  getStore,
  isSafeId,
  listBackups,
  persistStore,
  resolveInsideDir,
  saveDataUrlImage,
  saveFontDataUrl,
  saveMediaDataUrl,
} from './store.ts';
import {
  DEFAULT_GARMENT_CATEGORIES,
  buildFittingCatalogPayload,
  createDefaultFittingTypography,
  validateFittingSnapshotForPublish,
} from './fittingDefaults.ts';
import { getTryOnConfigSummary } from './tryOnProviders.ts';

function sanitizeString(input: unknown, maxLen = 400): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function safeHex(val: unknown, fallback = '#F3EFE7'): string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim().toUpperCase() : fallback;
}

function getActor(req: Request): { actor: string; actorRole: string } {
  const s = (req as Request & { session?: SessionRecord }).session;
  return {
    actor: s?.username || s?.email || 'admin',
    actorRole: s?.adminRole || 'owner',
  };
}

function uniqueStrings(arr: unknown, maxItems = 40, maxLen = 80): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const s = sanitizeString(item, maxLen);
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

async function maybeSaveImage(dataUrl: unknown, fallback = ''): Promise<string> {
  if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
    const saved = await saveMediaDataUrl(dataUrl);
    return saved.url;
  }
  if (typeof dataUrl === 'string' && (dataUrl.startsWith('/assets/') || dataUrl.startsWith('/api/media/'))) {
    return dataUrl.trim();
  }
  return fallback;
}

const VALID_SILHOUETTES: GarmentSilhouette[] = [
  'camiseta_clasica',
  'camiseta_oversize',
  'camiseta_mujer',
  'crop_top',
  'top_femenino',
  'tote_bag',
  'gorra',
  'bolso',
  'panuelo',
];

export function registerFittingAdminRoutes(app: Express): void {
  // 1. Full Manager State (Draft + Published + Validation + Preview Catalogs + Logs)
  app.get('/api/admin/fitting/state', requirePermission('tryon'), async (_req, res) => {
    const store = await getStore();
    if (!store.draftFitting.fittingTypography) {
      store.draftFitting.fittingTypography = createDefaultFittingTypography(store.customFonts || []);
    }
    const validationIssues = validateFittingSnapshotForPublish(store.draftFitting, store);
    const hasUnpublishedChanges =
      JSON.stringify({
        c: store.draftFitting.colors,
        g: store.draftFitting.garments,
        a: store.draftFitting.appearance,
        ft: store.draftFitting.fittingTypography || null,
        m: store.draftFitting.enabledModelIds,
        d: store.draftFitting.enabledDesignIds,
        mc: store.draftFitting.modelCategories,
        gc: store.draftFitting.garmentCategories,
        dc: store.draftFitting.designCategories,
      }) !==
      JSON.stringify({
        c: store.publishedFitting.colors,
        g: store.publishedFitting.garments,
        a: store.publishedFitting.appearance,
        ft: store.publishedFitting.fittingTypography || null,
        m: store.publishedFitting.enabledModelIds,
        d: store.publishedFitting.enabledDesignIds,
        mc: store.publishedFitting.modelCategories,
        gc: store.publishedFitting.garmentCategories,
        dc: store.publishedFitting.designCategories,
      });

    const safeDesigns = store.designs.map(
      ({ masterFilename: _mf, masterMimeType: _mm, ...safe }) => safe
    );
    const safeFonts = (store.customFonts || []).map(({ filename: _fn, ...safe }) => safe);
    const backups = await listBackups();

    const mergedDraftCategories = Array.from(
      new Set([...(store.draftFitting.garmentCategories || []), ...DEFAULT_GARMENT_CATEGORIES])
    );
    const mergedPublishedCategories = Array.from(
      new Set([...(store.publishedFitting.garmentCategories || []), ...DEFAULT_GARMENT_CATEGORIES])
    );

    res.json({
      draft: { ...store.draftFitting, garmentCategories: mergedDraftCategories },
      published: { ...store.publishedFitting, garmentCategories: mergedPublishedCategories },
      draftCatalog: buildFittingCatalogPayload(store, 'draft'),
      publishedCatalog: buildFittingCatalogPayload(store, 'published'),
      publishedAt: store.fittingPublishedAt,
      hasUnpublishedChanges,
      validationIssues,
      models: store.models,
      designs: safeDesigns,
      fonts: safeFonts,
      backups: backups.slice(0, 15),
      products: store.products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        silhouette: p.silhouette,
        priceCop: p.priceCop,
        promoPriceCop: p.promoPriceCop,
        sizes: p.sizes,
        available: p.available,
      })),
      collections: store.collections.map((c) => ({ id: c.id, name: c.name })),
      tryOnSettings: store.tryOnSettings,
      providerSummary: getTryOnConfigSummary(),
      fittingLogs: store.fittingLogs.slice(0, 120),
      sessions: store.fittingSessions.slice(0, 80).map((s) => ({
        id: s.id,
        mode: s.mode,
        productName: s.productName,
        colorName: s.colorName,
        size: s.size,
        view: s.view,
        status: s.status,
        provider: s.provider,
        latencyMs: s.latencyMs,
        errorMessage: s.errorMessage,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
    });
  });

  // 2. Save Draft Timestamp / Categories / Metadata
  app.post('/api/admin/fitting/draft/save', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    if (Array.isArray(req.body?.modelCategories)) {
      store.draftFitting.modelCategories = uniqueStrings(req.body.modelCategories, 40, 60);
    }
    if (Array.isArray(req.body?.garmentCategories)) {
      store.draftFitting.garmentCategories = uniqueStrings(req.body.garmentCategories, 40, 60);
    }
    if (Array.isArray(req.body?.designCategories)) {
      store.draftFitting.designCategories = uniqueStrings(req.body.designCategories, 40, 60);
    }
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Borrador',
      action: 'save_draft',
      summary: 'Borrador del probador virtual guardado.',
    });
    await persistStore(store);
    res.json({ ok: true, updatedAt: store.draftFitting.updatedAt });
  });

  // 3. Publish Draft -> Live Public Virtual Try-On (with strict validation!)
  app.post('/api/admin/fitting/publish', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const issues = validateFittingSnapshotForPublish(store.draftFitting, store);
    const errors = issues.filter((i) => i.level === 'error');
    if (errors.length > 0) {
      res.status(400).json({
        error: `No se puede publicar: hay ${errors.length} error(es) de validación pendientes.`,
        issues,
      });
      return;
    }

    // Create automatic safety backup before overwriting published configuration
    let backupFilename = '';
    try {
      const snap = await createBackupSnapshot('pre-fitting-publish');
      backupFilename = snap.filename;
    } catch {
      // non-fatal; continue publishing
    }

    const now = new Date().toISOString();
    store.draftFitting.updatedAt = now;
    store.publishedFitting = JSON.parse(JSON.stringify(store.draftFitting));
    store.fittingPublishedAt = now;

    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Publicación',
      action: 'publish',
      summary: `Cambios publicados (${store.publishedFitting.garments.filter((g) => g.active).length} prendas, ${store.publishedFitting.enabledModelIds.length} modelos, ${store.publishedFitting.colors.filter((c) => c.active).length} colores, ${store.publishedFitting.enabledDesignIds.length} diseños).${backupFilename ? ` Respaldo automático: ${backupFilename}.` : ''}`,
    });
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'YES Virtual Fitting Manager',
      action: 'publish_fitting',
      summary: 'Publicó la configuración del probador virtual en la tienda.',
    });
    await persistStore(store);

    res.json({
      ok: true,
      publishedAt: now,
      backupFilename: backupFilename || undefined,
      warnings: issues.filter((i) => i.level === 'warning'),
    });
  });

  // 3b. Manual backup snapshot for fitting resources
  app.post('/api/admin/fitting/backup', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const label = sanitizeString(req.body?.label, 24) || 'fitting';
      const snap = await createBackupSnapshot(label);
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Respaldos',
        action: 'create_backup',
        summary: `Copia de seguridad creada: ${snap.filename}`,
      });
      await persistStore(store);
      res.status(201).json({ backup: snap });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error creando respaldo.' });
    }
  });

  // 4. Discard Draft -> Revert to Published
  app.post('/api/admin/fitting/discard-draft', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    store.draftFitting = JSON.parse(JSON.stringify(store.publishedFitting));
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Borrador',
      action: 'discard_draft',
      summary: 'Borrador descartado; se restauró la última versión publicada.',
    });
    await persistStore(store);
    res.json({ ok: true, draft: store.draftFitting });
  });

  // === MODELS ===
  app.post('/api/admin/fitting/models', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const name = sanitizeString(b.name, 80);
      if (!name) {
        res.status(400).json({ error: 'El nombre del modelo es obligatorio.' });
        return;
      }
      const frontUrl = await maybeSaveImage(b.frontImageDataUrl || b.imageDataUrl, '');
      if (!frontUrl) {
        res.status(400).json({ error: 'Sube una fotografía frontal válida para el modelo.' });
        return;
      }
      const backUrl = await maybeSaveImage(b.backImageDataUrl || b.backDataUrl, '');
      const profileUrl = await maybeSaveImage(b.profileImageDataUrl || b.profileDataUrl, '');
      const shirtMaskUrl = await maybeSaveImage(b.shirtMaskDataUrl, '');
      const backShirtMaskUrl = await maybeSaveImage(b.backShirtMaskDataUrl, '');

      const supportedViews: Array<'front' | 'back' | 'profile'> = ['front'];
      if (backUrl) supportedViews.push('back');
      if (profileUrl) supportedViews.push('profile');

      const category = sanitizeString(b.category, 60) || 'Natural y diverso';
      if (!store.draftFitting.modelCategories.includes(category)) {
        store.draftFitting.modelCategories.push(category);
      }

      const id = `mod-${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      const active = b.active !== false;
      const model: ModelReference = {
        id,
        code: sanitizeString(b.code, 30) || id.toUpperCase(),
        name,
        gender: ['masculino', 'femenino', 'unisex'].includes(b.gender) ? b.gender : 'unisex',
        category,
        line: (['editorial', 'natural'].includes(b.line) ? b.line : 'natural') as ModelLine,
        bodyType: (['delgada', 'atletica', 'media', 'curvy'].includes(b.bodyType) ? b.bodyType : 'media') as ModelBodyType,
        skinTone: (['claro', 'medio', 'oliva', 'moreno', 'oscuro'].includes(b.skinTone) ? b.skinTone : 'medio') as ModelSkinTone,
        hairStyle: sanitizeString(b.hairStyle, 60) || 'Natural',
        heightLabel: sanitizeString(b.heightLabel, 30) || '1.70 m',
        supportedViews,
        location: sanitizeString(b.location, 80) || 'Colombia',
        imageUrl: frontUrl,
        backImageUrl: backUrl || undefined,
        profileImageUrl: profileUrl || undefined,
        shirtMaskUrl: shirtMaskUrl || undefined,
        backShirtMaskUrl: backShirtMaskUrl || undefined,
        defaultGarmentColor: safeHex(b.defaultGarmentColor, '#F3EFE7'),
        garmentArea: { top: 44, left: 28, width: 44, height: 38 },
        featured: Boolean(b.featured),
        sortOrder: store.models.length + 1,
        active,
        createdAt: now,
        updatedAt: now,
      };
      store.models.push(model);
      if (active && !store.draftFitting.enabledModelIds.includes(id)) {
        store.draftFitting.enabledModelIds.push(id);
      }
      if (!store.draftFitting.appearance.modelOrderIds.includes(id)) {
        store.draftFitting.appearance.modelOrderIds.push(id);
      }
      // NOTE: Do NOT auto-associate with existing garments per spec!
      store.draftFitting.updatedAt = now;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis modelos',
        action: 'create_model',
        summary: `Modelo agregado: ${model.name} (${model.code}). Sin prendas asociadas automáticamente.`,
      });
      await persistStore(store);
      res.status(201).json({ model });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando modelo.' });
    }
  });

  app.put('/api/admin/fitting/models/reorder', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const orderedIds = uniqueStrings(req.body?.orderedIds, 200, 100);
    store.draftFitting.appearance.modelOrderIds = orderedIds;
    orderedIds.forEach((id, idx) => {
      const m = store.models.find((x) => x.id === id);
      if (m) m.sortOrder = idx + 1;
    });
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis modelos',
      action: 'reorder_models',
      summary: 'Orden de aparición de modelos actualizado en borrador.',
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.put('/api/admin/fitting/models/:id', requirePermission('tryon'), async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isSafeId(id)) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const model = store.models.find((m) => m.id === id);
      if (!model) {
        res.status(404).json({ error: 'Modelo no encontrado.' });
        return;
      }
      const b = req.body || {};
      if (
        rejectIfNonOwnerModifiesIdentity(
          req,
          res,
          typeof b.name === 'string' && Boolean(b.name.trim()) && isFieldChanged(b.name, model.name)
        )
      ) return;
      if (typeof b.name === 'string' && b.name.trim()) model.name = sanitizeString(b.name, 80);
      if (typeof b.code === 'string') model.code = sanitizeString(b.code, 30);
      if (['masculino', 'femenino', 'unisex'].includes(b.gender)) model.gender = b.gender;
      if (typeof b.category === 'string' && b.category.trim()) {
        model.category = sanitizeString(b.category, 60);
        if (!store.draftFitting.modelCategories.includes(model.category)) {
          store.draftFitting.modelCategories.push(model.category);
        }
      }
      if (['editorial', 'natural'].includes(b.line)) model.line = b.line as ModelLine;
      if (['delgada', 'atletica', 'media', 'curvy'].includes(b.bodyType)) model.bodyType = b.bodyType as ModelBodyType;
      if (['claro', 'medio', 'oliva', 'moreno', 'oscuro'].includes(b.skinTone)) model.skinTone = b.skinTone as ModelSkinTone;
      if (typeof b.hairStyle === 'string') model.hairStyle = sanitizeString(b.hairStyle, 60);
      if (typeof b.heightLabel === 'string') model.heightLabel = sanitizeString(b.heightLabel, 30);
      if (typeof b.location === 'string') model.location = sanitizeString(b.location, 80);
      if (typeof b.featured === 'boolean') model.featured = b.featured;

      if (b.frontImageDataUrl || b.imageDataUrl) {
        model.imageUrl = await maybeSaveImage(b.frontImageDataUrl || b.imageDataUrl, model.imageUrl);
      }
      if (b.backImageDataUrl || b.backDataUrl) {
        model.backImageUrl = await maybeSaveImage(b.backImageDataUrl || b.backDataUrl, model.backImageUrl || '');
      }
      if (b.clearBackImage === true) model.backImageUrl = undefined;
      if (b.profileImageDataUrl || b.profileDataUrl) {
        model.profileImageUrl = await maybeSaveImage(b.profileImageDataUrl || b.profileDataUrl, model.profileImageUrl || '');
      }
      if (b.clearProfileImage === true) model.profileImageUrl = undefined;
      if (b.shirtMaskDataUrl) {
        model.shirtMaskUrl = await maybeSaveImage(b.shirtMaskDataUrl, model.shirtMaskUrl || '');
      }
      if (b.clearShirtMask === true) model.shirtMaskUrl = undefined;
      if (b.backShirtMaskDataUrl) {
        model.backShirtMaskUrl = await maybeSaveImage(b.backShirtMaskDataUrl, model.backShirtMaskUrl || '');
      }
      if (b.clearBackShirtMask === true) model.backShirtMaskUrl = undefined;

      const views: Array<'front' | 'back' | 'profile'> = ['front'];
      if (model.backImageUrl) views.push('back');
      if (model.profileImageUrl) views.push('profile');
      model.supportedViews = views;

      if (typeof b.active === 'boolean') {
        model.active = b.active;
        const set = new Set(store.draftFitting.enabledModelIds);
        if (b.active) set.add(id);
        else set.delete(id);
        store.draftFitting.enabledModelIds = Array.from(set);
      }
      model.updatedAt = new Date().toISOString();
      store.draftFitting.updatedAt = model.updatedAt;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis modelos',
        action: 'update_model',
        summary: `Modelo actualizado: ${model.name}`,
      });
      await persistStore(store);
      res.json({ model });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando modelo.' });
    }
  });

  app.delete('/api/admin/fitting/models/:id', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.models.findIndex((m) => m.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Modelo no encontrado.' });
      return;
    }
    const [removed] = store.models.splice(idx, 1);
    store.draftFitting.enabledModelIds = store.draftFitting.enabledModelIds.filter((x) => x !== id);
    store.draftFitting.appearance.modelOrderIds = store.draftFitting.appearance.modelOrderIds.filter((x) => x !== id);
    store.draftFitting.garments.forEach((g) => {
      g.allowedModelIds = g.allowedModelIds.filter((x) => x !== id);
    });
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis modelos',
      action: 'delete_model',
      summary: `Modelo eliminado: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === MODEL SHIRT MASKS & PRINT ZONES ===
  app.put('/api/admin/fitting/models/:id/zones', requirePermission('tryon'), async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isSafeId(id)) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const model = store.models.find((m) => m.id === id);
      if (!model) {
        res.status(404).json({ error: 'Modelo no encontrado.' });
        return;
      }
      const b = req.body || {};
      const clampPct = (v: unknown, min: number, max: number, fallback: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n * 10) / 10)) : fallback;
      };

      if (b.shirtMaskDataUrl) {
        model.shirtMaskUrl = await maybeSaveImage(b.shirtMaskDataUrl, model.shirtMaskUrl || '');
      }
      if (b.clearShirtMask === true) model.shirtMaskUrl = undefined;
      if (b.backShirtMaskDataUrl) {
        model.backShirtMaskUrl = await maybeSaveImage(b.backShirtMaskDataUrl, model.backShirtMaskUrl || '');
      }
      if (b.clearBackShirtMask === true) model.backShirtMaskUrl = undefined;

      if (b.garmentArea && typeof b.garmentArea === 'object') {
        const ga = b.garmentArea;
        model.garmentArea = {
          top: clampPct(ga.top, 0, 90, model.garmentArea?.top ?? 44),
          left: clampPct(ga.left, 0, 90, model.garmentArea?.left ?? 28),
          width: clampPct(ga.width, 8, 95, model.garmentArea?.width ?? 44),
          height: clampPct(ga.height, 8, 95, model.garmentArea?.height ?? 38),
        };
      }

      if (b.printZones && typeof b.printZones === 'object') {
        const validLocs: FittingPrintLocation[] = ['pecho', 'frontal_grande', 'bolsillo', 'espalda', 'manga'];
        const nextZones: NonNullable<ModelReference['printZones']> = { ...(model.printZones || {}) };
        for (const loc of validLocs) {
          const z = b.printZones[loc];
          if (z === null) {
            delete nextZones[loc];
          } else if (z && typeof z === 'object') {
            nextZones[loc] = {
              top: clampPct(z.top, 0, 90, 44),
              left: clampPct(z.left, 0, 90, 30),
              width: clampPct(z.width, 8, 95, 40),
              height: clampPct(z.height, 8, 95, 38),
            };
          }
        }
        model.printZones = nextZones;
      }

      model.updatedAt = new Date().toISOString();
      store.draftFitting.updatedAt = model.updatedAt;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Zonas y máscaras',
        action: 'update_model_zones',
        summary: `Máscara y zonas de estampado actualizadas para ${model.name}.`,
      });
      await persistStore(store);
      res.json({ model });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando zonas y máscara.' });
    }
  });

  // === COLORS (INDEPENDENT GLOBAL PALETTE) ===
  app.post('/api/admin/fitting/colors', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const name = sanitizeString(b.name, 60);
      if (!name) {
        res.status(400).json({ error: 'El nombre del color es obligatorio.' });
        return;
      }
      const hex = safeHex(b.hex, '');
      if (!hex) {
        res.status(400).json({ error: 'Ingresa un código HEX válido (ej: #0E0E0D).' });
        return;
      }
      const baseCode = sanitizeString(b.code, 40) || name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const id = `fcol-${crypto.randomBytes(4).toString('hex')}`;
      const fabricImageUrl = await maybeSaveImage(b.fabricImageDataUrl, '');
      const now = new Date().toISOString();
      const color: FittingColorItem = {
        id,
        code: `${baseCode}-${crypto.randomBytes(2).toString('hex')}`,
        name,
        hex,
        fabricImageUrl: fabricImageUrl || undefined,
        active: b.active !== false,
        featured: Boolean(b.featured),
        sortOrder: store.draftFitting.colors.length + 1,
        createdAt: now,
        updatedAt: now,
      };
      store.draftFitting.colors.push(color);
      store.draftFitting.updatedAt = now;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis colores',
        action: 'create_color',
        summary: `Color creado: ${color.name} (${color.hex})`,
      });
      await persistStore(store);
      res.status(201).json({ color });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando color.' });
    }
  });

  app.put('/api/admin/fitting/colors/:id', requirePermission('tryon'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const color = store.draftFitting.colors.find((c) => c.id === id);
      if (!color) {
        res.status(404).json({ error: 'Color no encontrado.' });
        return;
      }
      const b = req.body || {};
      if (
        rejectIfNonOwnerModifiesIdentity(
          req,
          res,
          typeof b.name === 'string' && Boolean(b.name.trim()) && isFieldChanged(b.name, color.name)
        )
      ) return;
      if (typeof b.name === 'string' && b.name.trim()) color.name = sanitizeString(b.name, 60);
      if (typeof b.hex === 'string') color.hex = safeHex(b.hex, color.hex);
      if (typeof b.active === 'boolean') color.active = b.active;
      if (typeof b.featured === 'boolean') color.featured = b.featured;
      if (typeof b.sortOrder === 'number') color.sortOrder = Math.max(0, Math.floor(b.sortOrder));
      if (b.fabricImageDataUrl) {
        color.fabricImageUrl = await maybeSaveImage(b.fabricImageDataUrl, color.fabricImageUrl || '');
      }
      if (b.clearFabricImage === true) color.fabricImageUrl = undefined;
      color.updatedAt = new Date().toISOString();
      store.draftFitting.updatedAt = color.updatedAt;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis colores',
        action: 'update_color',
        summary: `Color actualizado: ${color.name} (${color.hex})`,
      });
      await persistStore(store);
      res.json({ color });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando color.' });
    }
  });

  app.delete('/api/admin/fitting/colors/:id', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    const force = req.query.force === 'true';
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.draftFitting.colors.findIndex((c) => c.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Color no encontrado.' });
      return;
    }
    const usedBy = store.draftFitting.garments
      .filter((g) => g.colorConfigs.some((cc) => cc.colorId === id))
      .map((g) => g.name);

    if (usedBy.length > 0 && !force) {
      res.status(409).json({
        error: `Este color está asignado a ${usedBy.length} prenda(s). Quítalo o confirma la eliminación forzada.`,
        usedBy,
      });
      return;
    }

    const [removed] = store.draftFitting.colors.splice(idx, 1);
    store.draftFitting.garments.forEach((g) => {
      g.colorConfigs = g.colorConfigs.filter((cc) => cc.colorId !== id);
    });
    store.draftFitting.appearance.featuredColorIds =
      store.draftFitting.appearance.featuredColorIds.filter((x) => x !== id);
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis colores',
      action: 'delete_color',
      summary: `Color eliminado: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.put('/api/admin/fitting/colors/reorder', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const orderedIds = uniqueStrings(req.body?.orderedIds, 200, 100);
    orderedIds.forEach((id, idx) => {
      const c = store.draftFitting.colors.find((x) => x.id === id);
      if (c) c.sortOrder = idx + 1;
    });
    store.draftFitting.colors.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis colores',
      action: 'reorder_colors',
      summary: 'Orden de colores actualizado en borrador.',
    });
    await persistStore(store);
    res.json({ ok: true, colors: store.draftFitting.colors });
  });

  app.put('/api/admin/fitting/colors/:id/associations', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const color = store.draftFitting.colors.find((c) => c.id === id);
    if (!color) {
      res.status(404).json({ error: 'Color no encontrado.' });
      return;
    }
    const garmentIds = new Set(uniqueStrings(req.body?.garmentIds, 300, 100));
    const defaultGarmentIds = new Set(uniqueStrings(req.body?.defaultGarmentIds, 300, 100));
    for (const g of store.draftFitting.garments) {
      const has = g.colorConfigs.some((cc) => cc.colorId === id);
      if (garmentIds.has(g.id)) {
        if (!has) {
          g.colorConfigs.push({ colorId: id, availableSizes: [...g.sizes], active: true });
        }
        if (defaultGarmentIds.has(g.id)) {
          g.defaultColorId = id;
        } else if (g.defaultColorId === id && req.body?.defaultGarmentIds) {
          g.defaultColorId = undefined;
        }
      } else if (has) {
        g.colorConfigs = g.colorConfigs.filter((cc) => cc.colorId !== id);
        if (g.defaultColorId === id) g.defaultColorId = undefined;
      }
      g.updatedAt = new Date().toISOString();
    }
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis colores',
      action: 'color_associations',
      summary: `Asociaciones de "${color.name}" actualizadas (${garmentIds.size} prendas).`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === GARMENTS ===
  app.post('/api/admin/fitting/garments', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const name = sanitizeString(b.name, 100);
      if (!name) {
        res.status(400).json({ error: 'El nombre de la prenda es obligatorio.' });
        return;
      }
      const frontImageUrl = await maybeSaveImage(b.frontImageDataUrl || b.frontImageUrl, '');
      if (!frontImageUrl && b.active !== false) {
        res.status(400).json({
          error: 'Sube una fotografía frontal real para poder activar la prenda en el probador (o créala en estado desactivado).',
        });
        return;
      }
      const backImageUrl = await maybeSaveImage(b.backImageDataUrl || b.backImageUrl, '');
      const detailUrls: string[] = [];
      if (Array.isArray(b.detailImageDataUrls)) {
        for (const d of b.detailImageDataUrls.slice(0, 6)) {
          const u = await maybeSaveImage(d, '');
          if (u) detailUrls.push(u);
        }
      }

      const category = sanitizeString(b.category, 60) || 'Camisetas';
      if (!store.draftFitting.garmentCategories.includes(category)) {
        store.draftFitting.garmentCategories.push(category);
      }

      const sizes = uniqueStrings(b.sizes, 12, 16);
      const id = `fgar-${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      const garment: FittingGarmentItem = {
        id,
        productId: typeof b.productId === 'string' && b.productId.trim() ? sanitizeString(b.productId, 80) : undefined,
        collectionId: typeof b.collectionId === 'string' && b.collectionId.trim() ? sanitizeString(b.collectionId, 80) : undefined,
        sku: sanitizeString(b.sku, 40) || id.toUpperCase(),
        name,
        description: sanitizeString(b.description, 500) || undefined,
        category,
        silhouette: VALID_SILHOUETTES.includes(b.silhouette) ? b.silhouette : 'camiseta_oversize',
        fitType: sanitizeString(b.fitType, 60) || 'Regular',
        neckType: sanitizeString(b.neckType, 60) || 'Cuello redondo',
        sleeveType: sanitizeString(b.sleeveType, 60) || 'Manga corta',
        material: sanitizeString(b.material, 80) || 'Algodón premium',
        composition: sanitizeString(b.composition, 140) || '100% Algodón',
        sizes: sizes.length > 0 ? sizes : ['S', 'M', 'L'],
        priceCop: Math.max(0, Math.round(Number(b.priceCop) || 0)),
        defaultColorId: typeof b.defaultColorId === 'string' && b.defaultColorId.trim() ? sanitizeString(b.defaultColorId, 80) : undefined,
        frontImageUrl,
        backImageUrl: backImageUrl || undefined,
        detailImageUrls: detailUrls,
        // NOTE: Do NOT auto-associate colors, models, or designs per spec!
        colorConfigs: [],
        allowedDesignIds: [],
        allowedModelIds: [],
        active: Boolean(frontImageUrl) && b.active === true,
        featured: Boolean(b.featured),
        sortOrder: store.draftFitting.garments.length + 1,
        createdAt: now,
        updatedAt: now,
      };
      store.draftFitting.garments.push(garment);
      store.draftFitting.appearance.garmentOrderIds.push(id);
      store.draftFitting.updatedAt = now;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis prendas',
        action: 'create_garment',
        summary: `Prenda creada: ${garment.name} (${garment.category}). Asocia colores, modelos y diseños manualmente en Asociaciones.`,
      });
      await persistStore(store);
      res.status(201).json({ garment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando prenda.' });
    }
  });

  app.put('/api/admin/fitting/garments/reorder', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const orderedIds = uniqueStrings(req.body?.orderedIds, 300, 100);
    store.draftFitting.appearance.garmentOrderIds = orderedIds;
    orderedIds.forEach((id, idx) => {
      const g = store.draftFitting.garments.find((x) => x.id === id);
      if (g) g.sortOrder = idx + 1;
    });
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis prendas',
      action: 'reorder_garments',
      summary: 'Orden de prendas actualizado en borrador.',
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.put('/api/admin/fitting/garments/:id', requirePermission('tryon'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const g = store.draftFitting.garments.find((x) => x.id === id);
      if (!g) {
        res.status(404).json({ error: 'Prenda no encontrada.' });
        return;
      }
      const b = req.body || {};
      if (
        rejectIfNonOwnerModifiesIdentity(
          req,
          res,
          typeof b.name === 'string' && Boolean(b.name.trim()) && isFieldChanged(b.name, g.name)
        )
      ) return;
      if (typeof b.name === 'string' && b.name.trim()) g.name = sanitizeString(b.name, 100);
      if (typeof b.description === 'string') g.description = sanitizeString(b.description, 500) || undefined;
      if (typeof b.sku === 'string') g.sku = sanitizeString(b.sku, 40);
      if (typeof b.productId === 'string') g.productId = b.productId.trim() ? sanitizeString(b.productId, 80) : undefined;
      if (typeof b.collectionId === 'string') g.collectionId = b.collectionId.trim() ? sanitizeString(b.collectionId, 80) : undefined;
      if (typeof b.defaultColorId === 'string') g.defaultColorId = b.defaultColorId.trim() ? sanitizeString(b.defaultColorId, 80) : undefined;
      if (typeof b.category === 'string' && b.category.trim()) {
        g.category = sanitizeString(b.category, 60);
        if (!store.draftFitting.garmentCategories.includes(g.category)) {
          store.draftFitting.garmentCategories.push(g.category);
        }
      }
      if (VALID_SILHOUETTES.includes(b.silhouette)) g.silhouette = b.silhouette;
      if (typeof b.fitType === 'string') g.fitType = sanitizeString(b.fitType, 60);
      if (typeof b.neckType === 'string') g.neckType = sanitizeString(b.neckType, 60);
      if (typeof b.sleeveType === 'string') g.sleeveType = sanitizeString(b.sleeveType, 60);
      if (typeof b.material === 'string') g.material = sanitizeString(b.material, 80);
      if (typeof b.composition === 'string') g.composition = sanitizeString(b.composition, 140);
      if (typeof b.priceCop === 'number' && Number.isFinite(b.priceCop)) g.priceCop = Math.max(0, Math.round(b.priceCop));
      if (Array.isArray(b.sizes)) {
        const nextSizes = uniqueStrings(b.sizes, 12, 16);
        if (nextSizes.length > 0) g.sizes = nextSizes;
      }
      if (typeof b.featured === 'boolean') g.featured = b.featured;
      if (b.frontImageDataUrl) {
        g.frontImageUrl = await maybeSaveImage(b.frontImageDataUrl, g.frontImageUrl);
      }
      if (b.backImageDataUrl) {
        g.backImageUrl = await maybeSaveImage(b.backImageDataUrl, g.backImageUrl || '');
      }
      if (b.addDetailImageDataUrl) {
        const u = await maybeSaveImage(b.addDetailImageDataUrl, '');
        if (u) g.detailImageUrls = [...(g.detailImageUrls || []), u].slice(0, 8);
      }
      if (typeof b.removeDetailIndex === 'number') {
        g.detailImageUrls = (g.detailImageUrls || []).filter((_, i) => i !== b.removeDetailIndex);
      }
      if (typeof b.active === 'boolean') {
        if (b.active && !g.frontImageUrl && !g.productId) {
          res.status(400).json({ error: 'No se puede activar una prenda sin fotografía frontal.' });
          return;
        }
        g.active = b.active;
      }
      g.updatedAt = new Date().toISOString();
      store.draftFitting.updatedAt = g.updatedAt;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis prendas',
        action: 'update_garment',
        summary: `Prenda actualizada: ${g.name}`,
      });
      await persistStore(store);
      res.json({ garment: g });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando prenda.' });
    }
  });

  app.delete('/api/admin/fitting/garments/:id', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.draftFitting.garments.findIndex((g) => g.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Prenda no encontrada.' });
      return;
    }
    const [removed] = store.draftFitting.garments.splice(idx, 1);
    store.draftFitting.appearance.garmentOrderIds =
      store.draftFitting.appearance.garmentOrderIds.filter((x) => x !== id);
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis prendas',
      action: 'delete_garment',
      summary: `Prenda eliminada: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === DESIGNS (PROTECTED ORIGINAL MASTERS) ===
  app.post('/api/admin/fitting/designs', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const title = sanitizeString(b.title, 100);
      if (!title) {
        res.status(400).json({ error: 'El nombre del diseño es obligatorio.' });
        return;
      }
      if (typeof b.imageDataUrl !== 'string' || !b.imageDataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'Sube una ilustración válida en PNG, JPG, WEBP o SVG.' });
        return;
      }

      const master = await saveDataUrlImage(b.imageDataUrl, 'private_master');
      const preview = await saveDataUrlImage(b.imageDataUrl, 'public');
      const category = sanitizeString(b.category, 60) || 'Ilustración de Autor';
      if (!store.draftFitting.designCategories.includes(category)) {
        store.draftFitting.designCategories.push(category);
      }

      const id = `des-${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      const design: DesignAsset = {
        id,
        title,
        category,
        description: sanitizeString(b.description, 400),
        collectionId: typeof b.collectionId === 'string' && b.collectionId ? sanitizeString(b.collectionId, 80) : undefined,
        authorNote: sanitizeString(b.authorNote, 240) || 'Obra protegida de la biblioteca YES.',
        artworkKey: 'uploaded',
        previewImageUrl: preview.url,
        hasPrivateMaster: true,
        masterFilename: master.filename,
        masterMimeType: master.mimeType,
        watermarkText: 'YES · PROPIEDAD DE AUTOR',
        tags: uniqueStrings(b.tags, 10, 30),
        featured: Boolean(b.featuredInTryOn),
        featuredInTryOn: Boolean(b.featuredInTryOn),
        activeInTryOn: b.activeInTryOn !== false,
        maxSizePercent: Math.max(15, Math.min(95, Number(b.maxSizePercent) || 72)),
        defaultPosX: Math.max(-30, Math.min(30, Number(b.defaultPosX) || 0)),
        defaultPosY: Math.max(-30, Math.min(30, Number(b.defaultPosY) || 0)),
        defaultRotation: Math.max(-45, Math.min(45, Number(b.defaultRotation) || 0)),
        defaultAlign: ['left', 'center', 'right'].includes(b.defaultAlign)
          ? (b.defaultAlign as FittingPrintAlign)
          : 'center',
        preserveOriginalColors: b.preserveOriginalColors !== false,
        printLocation: ['pecho', 'espalda', 'manga', 'frontal_grande', 'bolsillo'].includes(b.printLocation)
          ? b.printLocation
          : 'pecho',
        sortOrder: store.designs.length + 1,
        active: b.active !== false,
        createdAt: now,
        updatedAt: now,
      };
      store.designs.push(design);
      if (design.activeInTryOn && design.active && !store.draftFitting.enabledDesignIds.includes(id)) {
        store.draftFitting.enabledDesignIds.push(id);
      }
      store.draftFitting.updatedAt = now;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis diseños',
        action: 'create_design',
        summary: `Diseño protegido cargado: ${design.title} (${design.printLocation}). Sin prendas asociadas automáticamente.`,
      });
      await persistStore(store);
      const { masterFilename: _mf, masterMimeType: _mm, ...safe } = design;
      res.status(201).json({ design: safe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error subiendo diseño.' });
    }
  });

  app.put('/api/admin/fitting/designs/:id', requirePermission('tryon'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const design = store.designs.find((d) => d.id === id);
      if (!design) {
        res.status(404).json({ error: 'Diseño no encontrado.' });
        return;
      }
      const b = req.body || {};
      const designIdentityChanged =
        (typeof b.title === 'string' && Boolean(b.title.trim()) && isFieldChanged(b.title, design.title)) ||
        (typeof b.description === 'string' && isFieldChanged(b.description, design.description));
      if (rejectIfNonOwnerModifiesIdentity(req, res, designIdentityChanged)) return;
      if (typeof b.title === 'string' && b.title.trim()) design.title = sanitizeString(b.title, 100);
      if (typeof b.description === 'string') design.description = sanitizeString(b.description, 400);
      if (typeof b.category === 'string' && b.category.trim()) {
        design.category = sanitizeString(b.category, 60);
        if (!store.draftFitting.designCategories.includes(design.category)) {
          store.draftFitting.designCategories.push(design.category);
        }
      }
      if (typeof b.collectionId === 'string') {
        design.collectionId = b.collectionId.trim() ? sanitizeString(b.collectionId, 80) : undefined;
      }
      if (typeof b.maxSizePercent === 'number') {
        design.maxSizePercent = Math.max(15, Math.min(95, Math.round(b.maxSizePercent)));
      }
      if (typeof b.defaultPosX === 'number') {
        design.defaultPosX = Math.max(-30, Math.min(30, Math.round(b.defaultPosX)));
      }
      if (typeof b.defaultPosY === 'number') {
        design.defaultPosY = Math.max(-30, Math.min(30, Math.round(b.defaultPosY)));
      }
      if (typeof b.defaultRotation === 'number') {
        design.defaultRotation = Math.max(-45, Math.min(45, Math.round(b.defaultRotation)));
      }
      if (['left', 'center', 'right'].includes(b.defaultAlign)) {
        design.defaultAlign = b.defaultAlign as FittingPrintAlign;
      }
      if (typeof b.preserveOriginalColors === 'boolean') {
        design.preserveOriginalColors = b.preserveOriginalColors;
      }
      if (['pecho', 'espalda', 'manga', 'frontal_grande', 'bolsillo'].includes(b.printLocation)) {
        design.printLocation = b.printLocation;
      }
      if (typeof b.featuredInTryOn === 'boolean') design.featuredInTryOn = b.featuredInTryOn;
      if (typeof b.activeInTryOn === 'boolean') {
        design.activeInTryOn = b.activeInTryOn;
        const set = new Set(store.draftFitting.enabledDesignIds);
        if (b.activeInTryOn) set.add(id);
        else set.delete(id);
        store.draftFitting.enabledDesignIds = Array.from(set);
      }
      if (typeof b.active === 'boolean') {
        design.active = b.active;
        const set = new Set(store.draftFitting.enabledDesignIds);
        if (b.active && design.activeInTryOn !== false) set.add(id);
        else set.delete(id);
        store.draftFitting.enabledDesignIds = Array.from(set);
      }
      if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:image/')) {
        const master = await saveDataUrlImage(b.imageDataUrl, 'private_master');
        const preview = await saveDataUrlImage(b.imageDataUrl, 'public');
        design.hasPrivateMaster = true;
        design.masterFilename = master.filename;
        design.masterMimeType = master.mimeType;
        design.previewImageUrl = preview.url;
        design.artworkKey = 'uploaded';
      }
      design.updatedAt = new Date().toISOString();
      store.draftFitting.updatedAt = design.updatedAt;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis diseños',
        action: 'update_design',
        summary: `Diseño actualizado: ${design.title}`,
      });
      await persistStore(store);
      const { masterFilename: _mf, masterMimeType: _mm, ...safe } = design;
      res.json({ design: safe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando diseño.' });
    }
  });

  app.delete('/api/admin/fitting/designs/:id', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.designs.findIndex((d) => d.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Diseño no encontrado.' });
      return;
    }
    const [removed] = store.designs.splice(idx, 1);
    store.draftFitting.enabledDesignIds = store.draftFitting.enabledDesignIds.filter((x) => x !== id);
    store.draftFitting.garments.forEach((g) => {
      g.allowedDesignIds = g.allowedDesignIds.filter((x) => x !== id);
    });
    store.draftFitting.appearance.featuredDesignIds =
      store.draftFitting.appearance.featuredDesignIds.filter((x) => x !== id);
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis diseños',
      action: 'delete_design',
      summary: `Diseño eliminado: ${removed.title}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.post('/api/admin/fitting/designs/:id/duplicate', requirePermission('tryon'), async (req, res) => {
    try {
      const id = String(req.params.id);
      if (!isSafeId(id)) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const orig = store.designs.find((d) => d.id === id);
      if (!orig) {
        res.status(404).json({ error: 'Diseño no encontrado.' });
        return;
      }
      const newId = `des-${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      let nextMasterFilename = orig.masterFilename;
      let nextPreviewUrl = orig.previewImageUrl;
      // Copy original files safely so editing/deleting clone never affects the original
      if (orig.masterFilename) {
        const srcMaster = resolveInsideDir(PRIVATE_MASTERS_DIR, orig.masterFilename);
        const ext = path.extname(orig.masterFilename);
        const clonedMasterName = `master_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
        const dstMaster = resolveInsideDir(PRIVATE_MASTERS_DIR, clonedMasterName);
        if (srcMaster && dstMaster) {
          try {
            await fs.copyFile(srcMaster, dstMaster);
            nextMasterFilename = clonedMasterName;
          } catch {
            // keep original ref if file missing
          }
        }
      }
      if (orig.previewImageUrl && orig.previewImageUrl.startsWith('/api/media/')) {
        const oldName = orig.previewImageUrl.replace('/api/media/', '');
        const srcPrev = resolveInsideDir(UPLOADS_DIR, oldName);
        const ext = path.extname(oldName);
        const clonedPrevName = `media_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
        const dstPrev = resolveInsideDir(UPLOADS_DIR, clonedPrevName);
        if (srcPrev && dstPrev) {
          try {
            await fs.copyFile(srcPrev, dstPrev);
            nextPreviewUrl = `/api/media/${clonedPrevName}`;
          } catch {
            // keep original preview URL
          }
        }
      }

      const clone: DesignAsset = {
        ...JSON.parse(JSON.stringify(orig)),
        id: newId,
        title: `${orig.title} (Copia)`.slice(0, 100),
        masterFilename: nextMasterFilename,
        previewImageUrl: nextPreviewUrl,
        sortOrder: store.designs.length + 1,
        createdAt: now,
        updatedAt: now,
      };
      store.designs.push(clone);
      if (clone.active && clone.activeInTryOn !== false) {
        store.draftFitting.enabledDesignIds.push(newId);
      }
      store.draftFitting.updatedAt = now;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Mis diseños',
        action: 'duplicate_design',
        summary: `Diseño duplicado: "${orig.title}" → "${clone.title}"`,
      });
      await persistStore(store);
      const { masterFilename: _mf, masterMimeType: _mm, ...safe } = clone;
      res.status(201).json({ design: safe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error duplicando diseño.' });
    }
  });

  app.put('/api/admin/fitting/designs/:id/garments', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const design = store.designs.find((d) => d.id === id);
    if (!design) {
      res.status(404).json({ error: 'Diseño no encontrado.' });
      return;
    }
    const garmentIds = new Set(uniqueStrings(req.body?.garmentIds, 300, 100));
    for (const g of store.draftFitting.garments) {
      const has = g.allowedDesignIds.includes(id);
      if (garmentIds.has(g.id) && !has) {
        g.allowedDesignIds.push(id);
        g.updatedAt = new Date().toISOString();
      } else if (!garmentIds.has(g.id) && has) {
        g.allowedDesignIds = g.allowedDesignIds.filter((x) => x !== id);
        g.updatedAt = new Date().toISOString();
      }
    }
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Mis diseños',
      action: 'design_garments',
      summary: `Prendas habilitadas actualizadas para "${design.title}" (${garmentIds.size} prendas).`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === MANUAL ASSOCIATIONS & COMPATIBILITIES ===
  app.put('/api/admin/fitting/associations/:garmentId', requirePermission('tryon'), async (req, res) => {
    try {
      const garmentId = String(req.params.garmentId);
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const g = store.draftFitting.garments.find((x) => x.id === garmentId);
      if (!g) {
        res.status(404).json({ error: 'Prenda no encontrada.' });
        return;
      }
      const b = req.body || {};

      if (Array.isArray(b.allowedModelIds)) {
        const validModelIds = new Set(store.models.map((m) => m.id));
        g.allowedModelIds = uniqueStrings(b.allowedModelIds, 200, 100).filter((id) => validModelIds.has(id));
      }
      if (Array.isArray(b.allowedDesignIds)) {
        const validDesignIds = new Set(store.designs.map((d) => d.id));
        g.allowedDesignIds = uniqueStrings(b.allowedDesignIds, 300, 100).filter((id) => validDesignIds.has(id));
      }
      if (Array.isArray(b.colorConfigs)) {
        const validColorIds = new Set(store.draftFitting.colors.map((c) => c.id));
        const nextConfigs: FittingGarmentColorConfig[] = [];
        for (const raw of b.colorConfigs) {
          if (!raw || typeof raw.colorId !== 'string' || !validColorIds.has(raw.colorId)) continue;
          const prev = g.colorConfigs.find((x) => x.colorId === raw.colorId);
          const refUrl = raw.clearReferenceImage
            ? undefined
            : raw.referenceImageDataUrl
            ? await maybeSaveImage(raw.referenceImageDataUrl, prev?.referenceImageUrl || '')
            : prev?.referenceImageUrl;
          const backRefUrl = raw.clearBackReferenceImage
            ? undefined
            : raw.backReferenceImageDataUrl
            ? await maybeSaveImage(raw.backReferenceImageDataUrl, prev?.backReferenceImageUrl || '')
            : prev?.backReferenceImageUrl;
          const rawPlacement = raw.printPlacement && typeof raw.printPlacement === 'object' ? raw.printPlacement : null;
          const validLocations = ['pecho', 'espalda', 'manga', 'frontal_grande', 'bolsillo'];
          const validAligns = ['left', 'center', 'right'];
          const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
            const n = Number(v);
            return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
          };
          const printPlacement = rawPlacement
            ? {
                location: validLocations.includes(rawPlacement.location)
                  ? rawPlacement.location
                  : prev?.printPlacement?.location || 'pecho',
                offsetX: Math.round(clampNum(rawPlacement.offsetX, -35, 35, prev?.printPlacement?.offsetX ?? 0)),
                offsetY: Math.round(clampNum(rawPlacement.offsetY, -35, 35, prev?.printPlacement?.offsetY ?? 0)),
                scale: Number(clampNum(rawPlacement.scale, 0.35, 1.5, prev?.printPlacement?.scale ?? 1).toFixed(2)),
                rotation: Math.round(clampNum(rawPlacement.rotation, -45, 45, prev?.printPlacement?.rotation ?? 0)),
                align: validAligns.includes(rawPlacement.align)
                  ? rawPlacement.align
                  : prev?.printPlacement?.align || 'center',
              }
            : prev?.printPlacement;
          const validModelIdsForPhotos = new Set(store.models.map((m) => m.id));
          const prevModelPhotos = prev?.modelPhotos || [];
          const nextModelPhotos: Array<{
            modelId: string;
            frontImageUrl?: string;
            backImageUrl?: string;
            active: boolean;
          }> = Array.isArray(raw.modelPhotos) ? [] : [...prevModelPhotos];

          if (Array.isArray(raw.modelPhotos)) {
            for (const rawMp of raw.modelPhotos) {
              if (!rawMp || typeof rawMp.modelId !== 'string' || !validModelIdsForPhotos.has(rawMp.modelId)) {
                continue;
              }
              const prevMp = prevModelPhotos.find((x) => x.modelId === rawMp.modelId);
              const mpFront = rawMp.clearFrontImage
                ? undefined
                : rawMp.frontImageDataUrl
                ? await maybeSaveImage(rawMp.frontImageDataUrl, prevMp?.frontImageUrl || '')
                : prevMp?.frontImageUrl;
              const mpBack = rawMp.clearBackImage
                ? undefined
                : rawMp.backImageDataUrl
                ? await maybeSaveImage(rawMp.backImageDataUrl, prevMp?.backImageUrl || '')
                : prevMp?.backImageUrl;
              if (mpFront || mpBack) {
                nextModelPhotos.push({
                  modelId: rawMp.modelId,
                  ...(mpFront ? { frontImageUrl: mpFront } : {}),
                  ...(mpBack ? { backImageUrl: mpBack } : {}),
                  active: rawMp.active !== false,
                });
              }
            }
          }

          nextConfigs.push({
            colorId: raw.colorId,
            referenceImageUrl: refUrl || undefined,
            backReferenceImageUrl: backRefUrl || undefined,
            availableSizes: Array.isArray(raw.availableSizes)
              ? uniqueStrings(raw.availableSizes, 12, 16)
              : [...g.sizes],
            active: raw.active !== false,
            ...(printPlacement ? { printPlacement } : {}),
            ...(nextModelPhotos.length > 0 ? { modelPhotos: nextModelPhotos } : {}),
          });
        }
        g.colorConfigs = nextConfigs;
      }

      g.updatedAt = new Date().toISOString();
      store.draftFitting.updatedAt = g.updatedAt;
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Asociaciones',
        action: 'update_associations',
        summary: `Compatibilidades actualizadas para ${g.name}: ${g.allowedModelIds.length} modelos, ${g.colorConfigs.filter((c) => c.active).length} colores, ${g.allowedDesignIds.length} diseños.`,
      });
      await persistStore(store);
      res.json({ garment: g });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando asociaciones.' });
    }
  });

  // === FITTING APPEARANCE ===
  app.put('/api/admin/fitting/appearance', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const curr = store.draftFitting.appearance;

      const coverImageUrl = b.clearCoverImage
        ? ''
        : b.coverImageDataUrl
        ? await maybeSaveImage(b.coverImageDataUrl, curr.coverImageUrl || '')
        : curr.coverImageUrl || '';

      store.draftFitting.appearance = {
        ...curr,
        title: typeof b.title === 'string' && b.title.trim() ? sanitizeString(b.title, 80) : curr.title,
        subtitle: typeof b.subtitle === 'string' ? sanitizeString(b.subtitle, 120) : curr.subtitle,
        welcomeText: typeof b.welcomeText === 'string' ? sanitizeString(b.welcomeText, 300) : curr.welcomeText,
        coverImageUrl,
        bgColor: safeHex(b.bgColor, curr.bgColor),
        surfaceColor: safeHex(b.surfaceColor, curr.surfaceColor),
        inkColor: safeHex(b.inkColor, curr.inkColor),
        accentColor: safeHex(b.accentColor, curr.accentColor),
        buttonBgColor: safeHex(b.buttonBgColor, curr.buttonBgColor),
        buttonTextColor: safeHex(b.buttonTextColor, curr.buttonTextColor),
        headingFont:
          typeof b.headingFont === 'string' && b.headingFont.trim()
            ? sanitizeString(b.headingFont, 60).replace(/[^a-zA-Z0-9\s\-]/g, '') || curr.headingFont
            : curr.headingFont,
        bodyFont:
          typeof b.bodyFont === 'string' && b.bodyFont.trim()
            ? sanitizeString(b.bodyFont, 60).replace(/[^a-zA-Z0-9\s\-]/g, '') || curr.bodyFont
            : curr.bodyFont,
        buttonStyle: ['sharp', 'soft', 'rounded'].includes(b.buttonStyle) ? b.buttonStyle : curr.buttonStyle,
        visibleCategories: Array.isArray(b.visibleCategories)
          ? uniqueStrings(b.visibleCategories, 40, 60)
          : curr.visibleCategories,
        modelOrderIds: Array.isArray(b.modelOrderIds)
          ? uniqueStrings(b.modelOrderIds, 200, 100)
          : curr.modelOrderIds,
        garmentOrderIds: Array.isArray(b.garmentOrderIds)
          ? uniqueStrings(b.garmentOrderIds, 300, 100)
          : curr.garmentOrderIds,
        featuredDesignIds: Array.isArray(b.featuredDesignIds)
          ? uniqueStrings(b.featuredDesignIds, 50, 100)
          : curr.featuredDesignIds,
        featuredColorIds: Array.isArray(b.featuredColorIds)
          ? uniqueStrings(b.featuredColorIds, 50, 100)
          : curr.featuredColorIds,
        showSelfUpload: typeof b.showSelfUpload === 'boolean' ? b.showSelfUpload : curr.showSelfUpload,
        showModelsTab: typeof b.showModelsTab === 'boolean' ? b.showModelsTab : curr.showModelsTab,
        showCompareMode: typeof b.showCompareMode === 'boolean' ? b.showCompareMode : curr.showCompareMode,
        showSizeSelector: typeof b.showSizeSelector === 'boolean' ? b.showSizeSelector : curr.showSizeSelector,
        showFrontBackToggle: typeof b.showFrontBackToggle === 'boolean' ? b.showFrontBackToggle : curr.showFrontBackToggle,
      };
      store.draftFitting.updatedAt = new Date().toISOString();
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Apariencia',
        action: 'update_appearance',
        summary: 'Apariencia y visibilidad del probador actualizadas en borrador.',
      });
      await persistStore(store);
      res.json({ appearance: store.draftFitting.appearance });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando apariencia.' });
    }
  });

  // === FITTING TYPOGRAPHY & CUSTOM TEXT PRESETS ===
  app.put('/api/admin/fitting/typography', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const curr =
        store.draftFitting.fittingTypography ||
        createDefaultFittingTypography(store.customFonts || []);
      const validFontIds = new Set((store.customFonts || []).map((f) => f.id));

      const presets = Array.isArray(b.presets)
        ? b.presets
            .slice(0, 40)
            .map((p: Record<string, unknown>, idx: number) => ({
              id: sanitizeString(p?.id, 60) || `txt-${idx}-${crypto.randomBytes(2).toString('hex')}`,
              text: sanitizeString(p?.text, 80),
              active: p?.active !== false,
            }))
            .filter((p: { text: string }) => Boolean(p.text))
        : curr.presets;

      store.draftFitting.fittingTypography = {
        enabledFontIds: Array.isArray(b.enabledFontIds)
          ? uniqueStrings(b.enabledFontIds, 60, 80).filter((id) => validFontIds.has(id))
          : curr.enabledFontIds,
        defaultFontFamily:
          typeof b.defaultFontFamily === 'string' && b.defaultFontFamily.trim()
            ? sanitizeString(b.defaultFontFamily, 60).replace(/[^a-zA-Z0-9\s\-]/g, '') || curr.defaultFontFamily
            : curr.defaultFontFamily,
        defaultTextSize: Math.max(10, Math.min(48, Math.round(Number(b.defaultTextSize) || curr.defaultTextSize))),
        defaultTextColor: safeHex(b.defaultTextColor, curr.defaultTextColor),
        defaultTextAlign: ['left', 'center', 'right'].includes(b.defaultTextAlign)
          ? (b.defaultTextAlign as FittingPrintAlign)
          : curr.defaultTextAlign,
        allowBold: typeof b.allowBold === 'boolean' ? b.allowBold : curr.allowBold,
        allowItalic: typeof b.allowItalic === 'boolean' ? b.allowItalic : curr.allowItalic,
        presets,
      };
      store.draftFitting.updatedAt = new Date().toISOString();
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Tipografías',
        action: 'update_fitting_typography',
        summary: `Tipografías y textos del probador actualizados (${store.draftFitting.fittingTypography.enabledFontIds.length} fuentes activas, ${presets.length} textos).`,
      });
      await persistStore(store);
      res.json({ fittingTypography: store.draftFitting.fittingTypography });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando tipografías.' });
    }
  });

  app.post('/api/admin/fitting/fonts', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const family = sanitizeString(b.family, 60).replace(/[^a-zA-Z0-9\s\-]/g, '').trim();
      if (!family) {
        res.status(400).json({ error: 'El nombre de la familia tipográfica es obligatorio.' });
        return;
      }
      if (!Array.isArray(store.customFonts)) store.customFonts = [];

      let saved: { filename: string; url: string; format: 'woff' | 'woff2' | 'ttf' | 'otf' } | null = null;
      if (typeof b.fontDataUrl === 'string' && b.fontDataUrl.startsWith('data:')) {
        saved = await saveFontDataUrl(b.fontDataUrl, sanitizeString(b.originalName || 'font.woff2', 120));
      } else if (b.source !== 'google') {
        res.status(400).json({ error: 'Sube un archivo de fuente válido (.woff2, .woff, .ttf u .otf).' });
        return;
      }

      const id = `font_${crypto.randomBytes(4).toString('hex')}`;
      const record: CustomFontRecord = {
        id,
        family,
        label: sanitizeString(b.label, 80) || family,
        source: saved ? 'uploaded' : 'google',
        format: saved?.format,
        filename: saved?.filename,
        url: saved?.url,
        weights: sanitizeString(b.weights, 60) || '400;500;600;700',
        active: b.active !== false,
        createdAt: new Date().toISOString(),
      };
      store.customFonts.push(record);
      if (!store.draftFitting.fittingTypography) {
        store.draftFitting.fittingTypography = createDefaultFittingTypography(store.customFonts);
      }
      if (record.active && !store.draftFitting.fittingTypography.enabledFontIds.includes(id)) {
        store.draftFitting.fittingTypography.enabledFontIds.push(id);
      }
      store.draftFitting.updatedAt = new Date().toISOString();
      appendFittingLog(store, {
        actor,
        actorRole,
        section: 'Tipografías',
        action: 'upload_font',
        summary: `Tipografía incorporada al probador: ${record.label} (${record.format || 'google'})`,
      });
      await persistStore(store);
      const { filename: _f, ...safe } = record;
      res.status(201).json({ font: safe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error subiendo tipografía.' });
    }
  });

  app.put('/api/admin/fitting/fonts/:id', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const font = (store.customFonts || []).find((f) => f.id === id);
    if (!font) {
      res.status(404).json({ error: 'Tipografía no encontrada.' });
      return;
    }
    if (typeof req.body?.active === 'boolean') font.active = req.body.active;
    if (typeof req.body?.label === 'string' && req.body.label.trim()) font.label = sanitizeString(req.body.label, 80);
    if (!store.draftFitting.fittingTypography) {
      store.draftFitting.fittingTypography = createDefaultFittingTypography(store.customFonts);
    }
    const set = new Set(store.draftFitting.fittingTypography.enabledFontIds);
    if (font.active) set.add(font.id);
    else set.delete(font.id);
    store.draftFitting.fittingTypography.enabledFontIds = Array.from(set);
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Tipografías',
      action: 'update_font',
      summary: `Tipografía ${font.active ? 'activada' : 'desactivada'}: ${font.label}`,
    });
    await persistStore(store);
    const { filename: _f, ...safe } = font;
    res.json({ font: safe });
  });

  app.delete('/api/admin/fitting/fonts/:id', requirePermission('tryon'), async (req, res) => {
    const id = String(req.params.id);
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = (store.customFonts || []).findIndex((f) => f.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Tipografía no encontrada.' });
      return;
    }
    const font = store.customFonts[idx];
    if (font.source === 'builtin') {
      res.status(400).json({ error: 'Las tipografías del sistema no pueden eliminarse; puedes desactivarlas.' });
      return;
    }
    const [removed] = store.customFonts.splice(idx, 1);
    if (removed.filename) await deleteFontFile(removed.filename);
    if (store.draftFitting.fittingTypography) {
      store.draftFitting.fittingTypography.enabledFontIds =
        store.draftFitting.fittingTypography.enabledFontIds.filter((x) => x !== id);
    }
    store.draftFitting.updatedAt = new Date().toISOString();
    appendFittingLog(store, {
      actor,
      actorRole,
      section: 'Tipografías',
      action: 'delete_font',
      summary: `Tipografía eliminada: ${removed.label}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });
}
