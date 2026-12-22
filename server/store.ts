import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import type {
  AdminNotificationRecord,
  AuditLogEntry,
  FittingChangeLogEntry,
  InventoryMovementRecord,
  NotificationSettings,
  PaymentTransactionRecord,
  StoreDatabase,
  TypographyChangeLogEntry,
} from './types.ts';
import { createInitialSeed } from './seedData.ts';
import {
  DEFAULT_THEME_PRESETS,
  createDefaultMediaLibrary,
  createDefaultPages,
  createDefaultSiteSnapshot,
  createDefaultTryOnSettings,
} from './cmsDefaults.ts';
import { createInitialFittingSnapshot } from './fittingDefaults.ts';
import {
  createDefaultFonts,
  createDefaultPaymentMethods,
  createDefaultTypographySnapshot,
  createDefaultTypographyThemes,
} from './moduleDefaults.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'yes-store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const PRIVATE_MASTERS_DIR = path.join(DATA_DIR, 'private-masters');
export const PRIVATE_FITTING_DIR = path.join(DATA_DIR, 'private-fitting');
export const PRIVATE_RECEIPTS_DIR = path.join(DATA_DIR, 'private-receipts');
export const FONTS_DIR = path.join(DATA_DIR, 'fonts');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

let dbCache: StoreDatabase | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.mkdir(PRIVATE_MASTERS_DIR, { recursive: true });
  await fs.mkdir(PRIVATE_FITTING_DIR, { recursive: true });
  await fs.mkdir(PRIVATE_RECEIPTS_DIR, { recursive: true });
  await fs.mkdir(FONTS_DIR, { recursive: true });
  await fs.mkdir(BACKUPS_DIR, { recursive: true });
}

function normalizeStore(parsed: StoreDatabase): StoreDatabase {
  const defaultSite = createDefaultSiteSnapshot();
  if (!Array.isArray(parsed.fittingSessions)) parsed.fittingSessions = [];
  if (!Array.isArray(parsed.adminUsers)) parsed.adminUsers = [];
  if (!Array.isArray(parsed.passwordResets)) parsed.passwordResets = [];
  if (!Array.isArray(parsed.savedThemes) || parsed.savedThemes.length === 0) {
    parsed.savedThemes = DEFAULT_THEME_PRESETS.map((t) => ({ ...t }));
  }
  if (!Array.isArray(parsed.siteVersions)) parsed.siteVersions = [];
  if (!Array.isArray(parsed.pages)) parsed.pages = createDefaultPages();
  if (!Array.isArray(parsed.promotions)) parsed.promotions = [];
  if (!Array.isArray(parsed.mediaLibrary)) parsed.mediaLibrary = createDefaultMediaLibrary();
  if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];
  if (!parsed.tryOnSettings) parsed.tryOnSettings = createDefaultTryOnSettings();

  if (!parsed.publishedSite) {
    parsed.publishedSite = JSON.parse(JSON.stringify(defaultSite));
  } else {
    parsed.publishedSite = {
      theme: { ...defaultSite.theme, ...(parsed.publishedSite.theme || {}) },
      hero: { ...defaultSite.hero, ...(parsed.publishedSite.hero || {}) },
      sections: Array.isArray(parsed.publishedSite.sections) && parsed.publishedSite.sections.length > 0
        ? parsed.publishedSite.sections
        : defaultSite.sections,
      navLinks: Array.isArray(parsed.publishedSite.navLinks) && parsed.publishedSite.navLinks.length > 0
        ? parsed.publishedSite.navLinks
        : defaultSite.navLinks,
      footer: { ...defaultSite.footer, ...(parsed.publishedSite.footer || {}) },
      seo: { ...defaultSite.seo, ...(parsed.publishedSite.seo || {}) },
      general: { ...defaultSite.general, ...(parsed.publishedSite.general || {}) },
    };
  }
  if (!parsed.draftSite) {
    parsed.draftSite = JSON.parse(JSON.stringify(parsed.publishedSite));
  }
  if (!parsed.publishedAt) parsed.publishedAt = new Date().toISOString();

  // Backfill newly introduced model attributes on pre-existing seed data
  parsed.models = (parsed.models || []).map((m) => ({
    ...m,
    line: m.line || (m.id === 'mod-mateo' ? 'editorial' : 'natural'),
    bodyType: m.bodyType || (m.gender === 'masculino' ? 'atletica' : 'media'),
    skinTone: m.skinTone || (m.id === 'mod-mateo' ? 'moreno' : 'claro'),
    hairStyle: m.hairStyle || (m.gender === 'masculino' ? 'Rizado corto' : 'Largo recogido'),
    heightLabel: m.heightLabel || (m.gender === 'masculino' ? '1.84 m' : '1.68 m'),
    supportedViews: m.supportedViews || (m.backImageUrl ? ['front', 'back'] : ['front']),
  }));

  // Backfill YES Virtual Fitting Manager state from current store records
  if (!Array.isArray(parsed.fittingLogs)) parsed.fittingLogs = [];
  if (
    !parsed.publishedFitting ||
    (!Array.isArray(parsed.publishedFitting.garments) && !Array.isArray(parsed.publishedFitting.colors))
  ) {
    const initial = createInitialFittingSnapshot({
      models: parsed.models || [],
      products: parsed.products || [],
      designs: parsed.designs || [],
    });
    parsed.publishedFitting = JSON.parse(JSON.stringify(initial));
    parsed.draftFitting = JSON.parse(JSON.stringify(initial));
    parsed.fittingPublishedAt = initial.updatedAt;
  } else if (
    parsed.publishedFitting.garments.length === 0 &&
    parsed.publishedFitting.colors.length === 0 &&
    (parsed.products || []).length > 0 &&
    !parsed.fittingPublishedAt
  ) {
    const initial = createInitialFittingSnapshot({
      models: parsed.models || [],
      products: parsed.products || [],
      designs: parsed.designs || [],
    });
    parsed.publishedFitting = JSON.parse(JSON.stringify(initial));
    parsed.draftFitting = JSON.parse(JSON.stringify(initial));
    parsed.fittingPublishedAt = initial.updatedAt;
  }
  if (!parsed.draftFitting) {
    parsed.draftFitting = JSON.parse(JSON.stringify(parsed.publishedFitting));
  }
  if (!parsed.fittingPublishedAt) parsed.fittingPublishedAt = new Date().toISOString();

  // Backfill Payments & Accounts Manager
  if (!Array.isArray(parsed.paymentMethods) || parsed.paymentMethods.length === 0) {
    parsed.paymentMethods = createDefaultPaymentMethods();
  }
  if (!Array.isArray(parsed.bankAccounts)) parsed.bankAccounts = [];
  if (!Array.isArray(parsed.paymentReceipts)) parsed.paymentReceipts = [];
  if (!Array.isArray(parsed.paymentTransactions)) parsed.paymentTransactions = [];

  // Backfill Typography & Content Studio
  if (!Array.isArray(parsed.customFonts) || parsed.customFonts.length === 0) {
    parsed.customFonts = createDefaultFonts();
  }
  if (!Array.isArray(parsed.typographyThemes) || parsed.typographyThemes.length === 0) {
    parsed.typographyThemes = createDefaultTypographyThemes();
  }
  if (!parsed.publishedTypography || !parsed.publishedTypography.elements) {
    const defTypo = createDefaultTypographySnapshot();
    parsed.publishedTypography = JSON.parse(JSON.stringify(defTypo));
    parsed.draftTypography = JSON.parse(JSON.stringify(defTypo));
    parsed.typographyPublishedAt = defTypo.updatedAt;
  }
  if (!parsed.draftTypography || !parsed.draftTypography.elements) {
    parsed.draftTypography = JSON.parse(JSON.stringify(parsed.publishedTypography));
  }
  if (!parsed.typographyPublishedAt) parsed.typographyPublishedAt = new Date().toISOString();
  if (!Array.isArray(parsed.typographyVersions)) parsed.typographyVersions = [];
  if (!Array.isArray(parsed.typographyLogs)) parsed.typographyLogs = [];

  // Backfill Inventory, Admin Notifications & Fitting Accessories
  if (!Array.isArray(parsed.fittingAccessories)) parsed.fittingAccessories = [];
  if (!Array.isArray(parsed.inventoryMovements)) parsed.inventoryMovements = [];
  if (!Array.isArray(parsed.adminNotifications)) parsed.adminNotifications = [];
  if (!parsed.notificationSettings) {
    parsed.notificationSettings = createDefaultNotificationSettings();
  }
  if (!Array.isArray(parsed.announcements)) parsed.announcements = [];
  if (!Array.isArray(parsed.shippingZones)) parsed.shippingZones = [];

  // Additively ensure the 6 brand collections exist (never overwrite or delete existing ones)
  if (!Array.isArray(parsed.collections)) parsed.collections = [];
  const existingSlugs = new Set(parsed.collections.map((c) => c.slug));
  const extraCollections = [
    {
      id: 'col-christmas',
      slug: 'christmas-new-year',
      name: 'CHRISTMAS & NEW YEAR',
      subtitle: 'Edición festiva',
      description:
        'Una celebración del estilo y la creatividad. Piezas especiales que reinterpretan la magia de las fiestas a través de ilustraciones originales y detalles con personalidad.',
      coverImage: '/assets/aistudio/Gemini_Generated_Image_ta9l6nta9l6nta9l_220a8877.jpeg',
      coverFocal: 'artwork' as const,
      artworkKey: 'la_luna',
      active: true,
    },
    {
      id: 'col-yes-men',
      slug: 'yes-men',
      name: 'YES MEN',
      subtitle: 'Línea masculina',
      description:
        'Carácter, expresión y estilo contemporáneo. Una selección de prendas masculinas que combina diseño original, identidad urbana y una estética sin convencionalismos.',
      coverImage: '/assets/aistudio/Gemini_Generated_Image_mbascfmbascfmbas_258a88e2.jpeg',
      coverFocal: 'male' as const,
      active: true,
    },
    {
      id: 'col-cartagena',
      slug: 'cartagena-sol-mar-arena',
      name: 'CARTAGENA — SOL, MAR & ARENA',
      subtitle: 'Esencia del Caribe',
      description:
        'La esencia del Caribe convertida en expresión visual. Una colección inspirada en la arquitectura, la luz, los colores y la atmósfera inconfundible de Cartagena.',
      coverImage: '/assets/aistudio/Gemini_Generated_Image_mbascfmbascfmbas_258a88e2.jpeg',
      coverFocal: 'artwork' as const,
      artworkKey: 'cartagena_colonial',
      active: true,
    },
    {
      id: 'col-barranquilla',
      slug: 'barranquilla-carnavalera',
      name: 'BARRANQUILLA — CARNAVALERA',
      subtitle: 'Energía y cultura',
      description:
        'Una mirada artística a la energía del Carnaval. Cultura, movimiento y expresión se encuentran en diseños que celebran la fuerza visual y el carácter de Barranquilla.',
      coverImage: '/assets/aistudio/Gemini_Generated_Image_ta9l6nta9l6nta9l_220a8877.jpeg',
      coverFocal: 'artwork' as const,
      artworkKey: 'rostros_caribe',
      active: true,
    },
    {
      id: 'col-oversized',
      slug: 'oversized',
      name: 'OVERSIZED',
      subtitle: 'Siluetas amplias',
      description:
        'Volúmenes amplios, siluetas relajadas y actitud contemporánea. Una propuesta donde la comodidad se encuentra con el diseño y la expresión personal.',
      coverImage: '/assets/aistudio/Gemini_Generated_Image_mbascfmbascfmbas_258a88e2.jpeg',
      coverFocal: 'artwork' as const,
      artworkKey: 'geometria_urbana',
      active: true,
    },
    {
      id: 'col-yes-signature',
      slug: 'yes-signature',
      name: 'YES SIGNATURE',
      subtitle: 'Esencia creativa',
      description:
        'La esencia creativa de YES. Ilustraciones de autor, composiciones exclusivas y detalles cuidadosamente concebidos para quienes encuentran en la moda una forma de expresión.',
      coverImage: '/assets/aistudio/Gemini_Generated_Image_ta9l6nta9l6nta9l_220a8877.jpeg',
      coverFocal: 'female' as const,
      active: true,
    },
  ];
  let nextSort = parsed.collections.reduce((m, c) => Math.max(m, c.sortOrder || 0), 0);
  for (const col of extraCollections) {
    if (!existingSlugs.has(col.slug)) {
      nextSort += 1;
      parsed.collections.push({
        ...col,
        sortOrder: nextSort,
        viewCount: 0,
        createdAt: new Date().toISOString(),
      });
    }
  }

  return parsed;
}

export async function getStore(): Promise<StoreDatabase> {
  if (dbCache) return dbCache;
  await ensureDirs();
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    dbCache = normalizeStore(JSON.parse(raw) as StoreDatabase);
  } catch {
    dbCache = createInitialSeed();
    await persistStore(dbCache);
  }
  return dbCache;
}

export async function persistStore(next: StoreDatabase): Promise<void> {
  dbCache = next;
  const serialized = JSON.stringify(next, null, 2);
  writeQueue = writeQueue.then(async () => {
    await ensureDirs();
    const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmpPath, serialized, 'utf-8');
    await fs.rename(tmpPath, STORE_PATH);
  });
  return writeQueue;
}

export function appendAuditLog(
  store: StoreDatabase,
  entry: Omit<AuditLogEntry, 'id' | 'createdAt'>
): void {
  store.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs = store.auditLogs.slice(0, 500);
  }
}

export function appendFittingLog(
  store: StoreDatabase,
  entry: Omit<FittingChangeLogEntry, 'id' | 'createdAt'>
): void {
  if (!Array.isArray(store.fittingLogs)) store.fittingLogs = [];
  store.fittingLogs.unshift({
    id: `flog_${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.fittingLogs.length > 300) {
    store.fittingLogs = store.fittingLogs.slice(0, 300);
  }
}

export function appendPaymentTransaction(
  store: StoreDatabase,
  entry: Omit<PaymentTransactionRecord, 'id' | 'createdAt'>
): void {
  if (!Array.isArray(store.paymentTransactions)) store.paymentTransactions = [];
  store.paymentTransactions.unshift({
    id: `tx_${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.paymentTransactions.length > 1000) {
    store.paymentTransactions = store.paymentTransactions.slice(0, 1000);
  }
}

export function appendTypographyLog(
  store: StoreDatabase,
  entry: Omit<TypographyChangeLogEntry, 'id' | 'createdAt'>
): void {
  if (!Array.isArray(store.typographyLogs)) store.typographyLogs = [];
  store.typographyLogs.unshift({
    id: `tlog_${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.typographyLogs.length > 300) {
    store.typographyLogs = store.typographyLogs.slice(0, 300);
  }
}

export function createDefaultNotificationSettings(): NotificationSettings {
  return {
    lowStockThreshold: 5,
    alertEmail: '',
    emailEnabled: false,
    whatsappPhone: '',
    whatsappEnabled: false,
    notifyOnNewOrder: true,
    notifyOnPaymentConfirmed: true,
    notifyOnOrderCanceled: true,
    notifyOnNewCustomer: true,
    notifyOnLowStock: true,
  };
}

export function recordInventoryMovement(
  store: StoreDatabase,
  entry: Omit<InventoryMovementRecord, 'id' | 'createdAt'>
): void {
  if (!Array.isArray(store.inventoryMovements)) store.inventoryMovements = [];
  store.inventoryMovements.unshift({
    id: `inv_${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.inventoryMovements.length > 1000) {
    store.inventoryMovements = store.inventoryMovements.slice(0, 1000);
  }
}

export function pushAdminNotification(
  store: StoreDatabase,
  entry: Omit<AdminNotificationRecord, 'id' | 'read' | 'createdAt'>
): void {
  if (!Array.isArray(store.adminNotifications)) store.adminNotifications = [];
  const cfg = store.notificationSettings || createDefaultNotificationSettings();
  if (entry.type === 'new_order' && !cfg.notifyOnNewOrder) return;
  if (entry.type === 'payment_confirmed' && !cfg.notifyOnPaymentConfirmed) return;
  if (entry.type === 'order_canceled' && !cfg.notifyOnOrderCanceled) return;
  if (entry.type === 'new_customer' && !cfg.notifyOnNewCustomer) return;
  if ((entry.type === 'low_stock' || entry.type === 'out_of_stock') && !cfg.notifyOnLowStock) return;

  store.adminNotifications.unshift({
    id: `ntf_${crypto.randomBytes(5).toString('hex')}`,
    ...entry,
    read: false,
    createdAt: new Date().toISOString(),
  });
  if (store.adminNotifications.length > 300) {
    store.adminNotifications = store.adminNotifications.slice(0, 300);
  }
}

export function isSafeId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(id);
}

export function isSafeFilename(filename: string): boolean {
  return (
    typeof filename === 'string' &&
    filename.length > 0 &&
    filename.length <= 160 &&
    /^[a-zA-Z0-9_\-]+\.(png|jpg|jpeg|webp|svg|mp4|webm|json|pdf|woff|woff2|ttf|otf)$/i.test(filename)
  );
}

export function resolveInsideDir(baseDir: string, filename: string): string | null {
  if (!isSafeFilename(filename)) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(baseDir, filename);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const ALLOWED_VIDEO_MIME: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export async function saveDataUrlImage(
  dataUrl: string,
  target: 'public' | 'private_master' | 'private_fitting'
): Promise<{ filename: string; url: string; mimeType: string; base64: string; sizeBytes: number }> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Formato de imagen inválido.');
  }
  const match = dataUrl.match(/^data:([a-zA-Z0-9+\/\-]+);base64,([A-Za-z0-9+\/=]+)$/);
  if (!match) {
    throw new Error('La imagen debe estar codificada en base64 válida.');
  }
  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_MIME[mimeType];
  if (!ext) {
    throw new Error('Solo se permiten imágenes PNG, JPG, JPEG, WEBP o SVG.');
  }
  if (target === 'private_fitting' && ext === 'svg') {
    throw new Error('Para fotografías personales solo se permiten JPG, JPEG, PNG o WEBP.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength > 8 * 1024 * 1024) {
    throw new Error('El archivo supera el límite máximo permitido de 8 MB.');
  }
  if (ext === 'svg') {
    const svgText = buffer.toString('utf-8').toLowerCase();
    if (svgText.includes('<script') || svgText.includes('onload=') || svgText.includes('onerror=')) {
      throw new Error('El archivo SVG contiene código no permitido.');
    }
  }
  await ensureDirs();
  const prefix =
    target === 'private_master' ? 'master' : target === 'private_fitting' ? 'fit' : 'media';
  const filename = `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const baseDir =
    target === 'private_master'
      ? PRIVATE_MASTERS_DIR
      : target === 'private_fitting'
      ? PRIVATE_FITTING_DIR
      : UPLOADS_DIR;
  const fullPath = resolveInsideDir(baseDir, filename);
  if (!fullPath) {
    throw new Error('No se pudo validar la ruta de destino.');
  }
  await fs.writeFile(fullPath, buffer);
  return {
    filename,
    url: target === 'public' ? `/api/media/${filename}` : '',
    mimeType,
    base64: match[2],
    sizeBytes: buffer.byteLength,
  };
}

export async function saveMediaDataUrl(
  dataUrl: string
): Promise<{
  filename: string;
  url: string;
  mimeType: string;
  type: 'image' | 'video' | 'vector';
  sizeBytes: number;
}> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Formato de archivo inválido.');
  }
  const match = dataUrl.match(/^data:([a-zA-Z0-9+\/\-]+);base64,([A-Za-z0-9+\/=]+)$/);
  if (!match) {
    throw new Error('El archivo debe estar codificado en base64 válida.');
  }
  const mimeType = match[1].toLowerCase();
  const imgExt = ALLOWED_IMAGE_MIME[mimeType];
  const vidExt = ALLOWED_VIDEO_MIME[mimeType];
  const ext = imgExt || vidExt;
  if (!ext) {
    throw new Error('Tipo no permitido. Usa PNG, JPG, WEBP, SVG, MP4 o WEBM.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  const maxBytes = vidExt ? 15 * 1024 * 1024 : 8 * 1024 * 1024;
  if (buffer.byteLength > maxBytes) {
    throw new Error(vidExt ? 'El video supera el límite de 15 MB.' : 'La imagen supera el límite de 8 MB.');
  }
  if (ext === 'svg') {
    const svgText = buffer.toString('utf-8').toLowerCase();
    if (svgText.includes('<script') || svgText.includes('onload=') || svgText.includes('onerror=')) {
      throw new Error('El archivo SVG contiene código no permitido.');
    }
  }
  await ensureDirs();
  const filename = `media_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const fullPath = resolveInsideDir(UPLOADS_DIR, filename);
  if (!fullPath) {
    throw new Error('Ruta de destino inválida.');
  }
  await fs.writeFile(fullPath, buffer);
  return {
    filename,
    url: `/api/media/${filename}`,
    mimeType,
    type: vidExt ? 'video' : ext === 'svg' ? 'vector' : 'image',
    sizeBytes: buffer.byteLength,
  };
}

export async function deletePublicMediaFile(filename: string): Promise<void> {
  const fullPath = resolveInsideDir(UPLOADS_DIR, filename);
  if (!fullPath) return;
  try {
    await fs.unlink(fullPath);
  } catch {
    // ignore missing file
  }
}

const ALLOWED_RECEIPT_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export async function savePrivateReceiptDataUrl(
  dataUrl: string
): Promise<{ filename: string; mimeType: string; sizeBytes: number }> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Formato de comprobante inválido.');
  }
  const match = dataUrl.match(/^data:([a-zA-Z0-9+\/\-]+);base64,([A-Za-z0-9+\/=]+)$/);
  if (!match) {
    throw new Error('El comprobante debe estar codificado en base64 válida.');
  }
  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_RECEIPT_MIME[mimeType];
  if (!ext) {
    throw new Error('Solo se permiten comprobantes en imagen (JPG, PNG, WEBP) o PDF.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 6 * 1024 * 1024) {
    throw new Error('El comprobante debe pesar máximo 6 MB.');
  }
  // Basic magic byte verification
  if (ext === 'pdf' && buffer.slice(0, 4).toString('ascii') !== '%PDF') {
    throw new Error('El archivo PDF no es válido.');
  }
  if (ext === 'png' && buffer.slice(0, 4).toString('hex') !== '89504e47') {
    throw new Error('El archivo PNG no es válido.');
  }
  if (ext === 'jpg' && (buffer[0] !== 0xff || buffer[1] !== 0xd8)) {
    throw new Error('El archivo JPG no es válido.');
  }
  await ensureDirs();
  const filename = `rcpt_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const fullPath = resolveInsideDir(PRIVATE_RECEIPTS_DIR, filename);
  if (!fullPath) throw new Error('Ruta de comprobante inválida.');
  await fs.writeFile(fullPath, buffer);
  return { filename, mimeType, sizeBytes: buffer.byteLength };
}

const ALLOWED_FONT_EXTS = new Set(['woff', 'woff2', 'ttf', 'otf']);

export async function saveFontDataUrl(
  dataUrl: string,
  originalName: string
): Promise<{ filename: string; url: string; format: 'woff' | 'woff2' | 'ttf' | 'otf'; sizeBytes: number }> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('Formato de fuente inválido.');
  }
  const rawExt = path.extname(originalName || '').replace('.', '').toLowerCase();
  if (!ALLOWED_FONT_EXTS.has(rawExt)) {
    throw new Error('Solo se permiten fuentes WOFF, WOFF2, TTF u OTF.');
  }
  const match = dataUrl.match(/^data:[^;]+;base64,([A-Za-z0-9+\/=]+)$/);
  if (!match) {
    throw new Error('El archivo de fuente no está codificado correctamente.');
  }
  const buffer = Buffer.from(match[1], 'base64');
  if (buffer.byteLength < 64 || buffer.byteLength > 5 * 1024 * 1024) {
    throw new Error('El archivo de fuente debe pesar entre 64 bytes y 5 MB.');
  }
  // Verify basic font file magic signatures
  const sigHex = buffer.slice(0, 4).toString('hex');
  const sigAscii = buffer.slice(0, 4).toString('ascii');
  const validMagic =
    (rawExt === 'woff' && sigAscii === 'wOFF') ||
    (rawExt === 'woff2' && sigAscii === 'wOF2') ||
    (rawExt === 'ttf' && (sigHex === '00010000' || sigAscii === 'true')) ||
    (rawExt === 'otf' && sigAscii === 'OTTO');
  if (!validMagic) {
    throw new Error(`El contenido del archivo no corresponde a una fuente ${rawExt.toUpperCase()} válida.`);
  }
  await ensureDirs();
  const filename = `font_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${rawExt}`;
  const fullPath = resolveInsideDir(FONTS_DIR, filename);
  if (!fullPath) throw new Error('Ruta de fuente inválida.');
  await fs.writeFile(fullPath, buffer);
  return {
    filename,
    url: `/api/fonts/${filename}`,
    format: rawExt as 'woff' | 'woff2' | 'ttf' | 'otf',
    sizeBytes: buffer.byteLength,
  };
}

export async function deleteFontFile(filename?: string): Promise<void> {
  if (!filename) return;
  const fullPath = resolveInsideDir(FONTS_DIR, filename);
  if (!fullPath) return;
  try {
    await fs.unlink(fullPath);
  } catch {
    // ignore missing file
  }
}

export async function savePrivateFittingBuffer(
  buffer: Buffer,
  mimeType: string
): Promise<{ filename: string; mimeType: string }> {
  await ensureDirs();
  const ext = ALLOWED_IMAGE_MIME[mimeType.toLowerCase()] || 'png';
  const safeExt = ext === 'svg' ? 'png' : ext;
  const filename = `fitres_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${safeExt}`;
  const fullPath = resolveInsideDir(PRIVATE_FITTING_DIR, filename);
  if (!fullPath) {
    throw new Error('No se pudo validar la ruta privada de destino.');
  }
  await fs.writeFile(fullPath, buffer);
  return { filename, mimeType };
}

export async function deletePrivateFittingFile(filename?: string): Promise<void> {
  if (!filename) return;
  const fullPath = resolveInsideDir(PRIVATE_FITTING_DIR, filename);
  if (!fullPath) return;
  try {
    await fs.unlink(fullPath);
  } catch {
    // file already deleted or missing
  }
}

export async function purgeExpiredFittingSessions(): Promise<number> {
  const store = await getStore();
  const nowMs = Date.now();
  const keep = [];
  let removed = 0;
  for (const session of store.fittingSessions) {
    if (new Date(session.expiresAt).getTime() <= nowMs) {
      await deletePrivateFittingFile(session.sourceFilename);
      await deletePrivateFittingFile(session.resultFilename);
      removed++;
    } else {
      keep.push(session);
    }
  }
  if (removed > 0) {
    store.fittingSessions = keep;
    await persistStore(store);
  }
  return removed;
}

export function findMediaUsages(store: StoreDatabase, url: string): string[] {
  const usages: string[] = [];
  if (!url) return usages;

  for (const col of store.collections) {
    if (col.coverImage === url || col.bannerUrl === url || (col.secondaryImages || []).includes(url)) {
      usages.push(`Colección: ${col.name}`);
    }
  }
  for (const p of store.products) {
    if (
      p.frontImageUrl === url ||
      p.backImageUrl === url ||
      p.videoUrl === url ||
      (p.galleryUrls || []).includes(url)
    ) {
      usages.push(`Producto: ${p.name}`);
    }
  }
  for (const m of store.models) {
    if (m.imageUrl === url || m.backImageUrl === url) {
      usages.push(`Modelo: ${m.name}`);
    }
  }
  for (const d of store.designs) {
    if (d.previewImageUrl === url) {
      usages.push(`Diseño: ${d.title}`);
    }
  }
  const checkSite = (label: string, site: StoreDatabase['publishedSite']) => {
    if (
      site.hero.leftImageUrl === url ||
      site.hero.rightImageUrl === url ||
      site.hero.mobileImageUrl === url ||
      site.hero.videoUrl === url
    ) {
      usages.push(`${label}: Portada Hero`);
    }
    if (site.theme.logoDarkUrl === url || site.theme.logoLightUrl === url) {
      usages.push(`${label}: Logo`);
    }
    if (site.seo.ogImageUrl === url) {
      usages.push(`${label}: Imagen SEO`);
    }
    for (const sec of site.sections) {
      if (sec.imageUrl === url || sec.videoUrl === url || (sec.items || []).some((it) => it.imageUrl === url)) {
        usages.push(`${label}: Sección ${sec.label}`);
      }
    }
  };
  checkSite('Publicado', store.publishedSite);
  checkSite('Borrador', store.draftSite);
  return Array.from(new Set(usages));
}

export async function createBackupSnapshot(
  label?: string
): Promise<{ filename: string; sizeBytes: number; createdAt: string }> {
  const store = await getStore();
  await ensureDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeLabel = (label || 'snapshot').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 24) || 'snapshot';
  const filename = `backup_${stamp}_${safeLabel}.json`;
  const fullPath = resolveInsideDir(BACKUPS_DIR, filename);
  if (!fullPath) throw new Error('Nombre de respaldo inválido.');
  const content = JSON.stringify(store, null, 2);
  await fs.writeFile(fullPath, content, 'utf-8');
  return { filename, sizeBytes: Buffer.byteLength(content, 'utf-8'), createdAt: new Date().toISOString() };
}

export async function listBackups(): Promise<Array<{ filename: string; sizeBytes: number; createdAt: string }>> {
  await ensureDirs();
  const files = await fs.readdir(BACKUPS_DIR);
  const out: Array<{ filename: string; sizeBytes: number; createdAt: string }> = [];
  for (const f of files) {
    if (!f.endsWith('.json') || !isSafeFilename(f)) continue;
    const full = resolveInsideDir(BACKUPS_DIR, f);
    if (!full) continue;
    const stat = await fs.stat(full);
    out.push({ filename: f, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function restoreBackupSnapshot(filename: string): Promise<StoreDatabase> {
  const fullPath = resolveInsideDir(BACKUPS_DIR, filename);
  if (!fullPath) throw new Error('Archivo de respaldo inválido.');
  const raw = await fs.readFile(fullPath, 'utf-8');
  const parsed = JSON.parse(raw) as StoreDatabase;
  if (!Array.isArray(parsed.products) || !Array.isArray(parsed.collections)) {
    throw new Error('El respaldo no tiene una estructura válida de YES.');
  }
  const normalized = normalizeStore(parsed);
  await persistStore(normalized);
  return normalized;
}

export function isValidSafeUrl(url: string | undefined): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/') || url.startsWith('/api/media/') || url.startsWith('/src/assets/')) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
