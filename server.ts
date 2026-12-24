import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  getStore,
  persistStore,
  appendPaymentTransaction,
  createDefaultNotificationSettings,
  pushAdminNotification,
  recordInventoryMovement,
  isSafeId,
  isSafeFilename,
  resolveInsideDir,
  saveDataUrlImage,
  savePrivateFittingBuffer,
  deletePrivateFittingFile,
  purgeExpiredFittingSessions,
  isValidSafeUrl,
  UPLOADS_DIR,
  PRIVATE_MASTERS_DIR,
  PRIVATE_FITTING_DIR,
} from './server/store.ts';
import {
  resolveActiveTryOnProvider,
  getTryOnConfigSummary,
} from './server/tryOnProviders.ts';
import { registerAdminRoutes } from './server/adminRoutes.ts';
import { registerFittingAdminRoutes } from './server/fittingAdminRoutes.ts';
import { registerPaymentsRoutes, buildPublicPaymentsPayload } from './server/paymentsRoutes.ts';
import { registerTypographyRoutes } from './server/typographyRoutes.ts';
import { registerOperationsRoutes } from './server/operationsRoutes.ts';
import { getPublishedStoreTexts, registerStoreModulesRoutes } from './server/storeModulesRoutes.ts';
import { buildFittingCatalogPayload } from './server/fittingDefaults.ts';
import { evaluatePromotionForItems, isPromotionCurrentlyActive } from './server/promotions.ts';
import {
  hashPassword,
  verifyPassword,
  safeCompareString,
  createSession,
  getSessionFromRequest,
  revokeSession,
  requireAuth,
  requireAdmin,
  getAdminEnvPasscode,
  type SessionRecord,
} from './server/auth.ts';
import type {
  Collection,
  DesignAsset,
  ModelBodyType,
  ModelLine,
  ModelReference,
  ModelSkinTone,
  Order,
  OrderItem,
  OrderPaymentSnapshot,
  OrderStatus,
  PaymentMethod,
  Product,
  SavedCustomDesign,
  VirtualFittingSessionRecord,
} from './server/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const FREE_SHIPPING_THRESHOLD_COP = 220000;
const STANDARD_SHIPPING_COP = 16000;
const EXPRESS_CITIES = ['bogota', 'bogotá', 'cartagena', 'medellin', 'medellín', 'barranquilla', 'cali'];

// In-memory hourly rate limiting for cost control on AI try-on generation
const fittingQuotaHits = new Map<string, number[]>();

function getFittingOwnerKey(req: express.Request): string | null {
  const authSession = getSessionFromRequest(req);
  if (authSession) {
    return crypto.createHash('sha256').update(`user:${authSession.userId}`).digest('hex');
  }
  const clientKey = req.headers['x-fitting-client'];
  if (typeof clientKey === 'string' && /^[a-zA-Z0-9_\-]{16,128}$/.test(clientKey)) {
    return crypto.createHash('sha256').update(`guest:${clientKey}`).digest('hex');
  }
  return null;
}

function getRateLimitKey(req: express.Request, ownerHash: string | null): string {
  if (ownerHash) return ownerHash;
  return crypto.createHash('sha256').update(`ip:${req.ip || 'unknown'}`).digest('hex');
}

function getRemainingFittingQuota(key: string, maxPerHour: number): number {
  const cutoff = Date.now() - 60 * 60 * 1000;
  const recent = (fittingQuotaHits.get(key) || []).filter((ts) => ts > cutoff);
  fittingQuotaHits.set(key, recent);
  return Math.max(0, maxPerHour - recent.length);
}

function recordFittingQuotaHit(key: string): void {
  const cutoff = Date.now() - 60 * 60 * 1000;
  const recent = (fittingQuotaHits.get(key) || []).filter((ts) => ts > cutoff);
  recent.push(Date.now());
  fittingQuotaHits.set(key, recent);
}

function toSafeFittingResponse(record: VirtualFittingSessionRecord) {
  return {
    id: record.id,
    mode: record.mode,
    modelId: record.modelId,
    productId: record.productId,
    productName: record.productName,
    colorCode: record.colorCode,
    colorName: record.colorName,
    colorHex: record.colorHex,
    size: record.size,
    view: record.view,
    designId: record.designId,
    designTitle: record.designTitle,
    customDesign: record.customDesign,
    hasSourcePhoto: Boolean(record.sourceFilename),
    hasResultPhoto: Boolean(record.resultFilename),
    provider: record.provider,
    latencyMs: record.latencyMs,
    status: record.status,
    errorMessage: record.errorMessage,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}

function getPaymentGatewayStatus() {
  const wompiConfigured = Boolean(
    process.env.WOMPI_PUBLIC_KEY?.trim() && process.env.WOMPI_INTEGRITY_SECRET?.trim()
  );
  const mercadopagoConfigured = Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim());
  const tryOnSummary = getTryOnConfigSummary();
  const bankTransferInfo = (process.env.YES_BANK_TRANSFER_ACCOUNT || '').trim() || null;

  return {
    wompiConfigured,
    mercadopagoConfigured,
    pseAvailable: wompiConfigured || mercadopagoConfigured,
    tryOnAiConfigured: tryOnSummary.configured,
    activeTryOnProvider: tryOnSummary.activeProvider,
    bankTransferConfigured: Boolean(bankTransferInfo),
    bankTransferInfo,
  };
}

function sanitizeString(input: unknown, maxLen = 400): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function computeShippingCop(subtotalCop: number, city: string): number {
  if (subtotalCop >= FREE_SHIPPING_THRESHOLD_COP) return 0;
  const normalizedCity = city.trim().toLowerCase();
  return EXPRESS_CITIES.includes(normalizedCity) ? STANDARD_SHIPPING_COP : 21000;
}

function isAllowedExternalVtonUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Allowlist-only CORS for separate static frontend hosts (e.g. Netlify + external backend)
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  if (allowedOrigins.size > 0) {
    app.use('/api', (req, res, next) => {
      const origin = (req.headers.origin || '').trim().replace(/\/+$/, '');
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Fitting-Client');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  app.use(express.json({ limit: '22mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'yes-boutique-api' });
  });

  // Ensure store initialized
  await getStore();

  // Serve public uploaded catalog images with strict path confinement
  app.get('/api/media/:filename', async (req, res) => {
    try {
      const filename = req.params.filename;
      if (!isSafeFilename(filename)) {
        res.status(400).json({ error: 'Nombre de archivo inválido.' });
        return;
      }
      const target = resolveInsideDir(UPLOADS_DIR, filename);
      if (!target) {
        res.status(403).json({ error: 'Acceso denegado.' });
        return;
      }
      await fs.access(target);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(target);
    } catch {
      res.status(404).json({ error: 'Imagen no encontrada.' });
    }
  });

  // Public bootstrap (NO PII, NO master file paths, NO secrets)
  app.get('/api/bootstrap', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const store = await getStore();
    const collections = [...store.collections]
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const activeCollectionIds = new Set(collections.map((c) => c.id));
    const products = store.products.filter((p) => p.available && activeCollectionIds.has(p.collectionId));
    const designs = store.designs
      .filter((d) => d.active)
      .map(({ masterFilename: _mf, masterMimeType: _mm, ...safeDesign }) => safeDesign);
    const models = store.models.filter((m) => m.active);
    const community = store.community.filter((c) => c.authorized);
    const pages = store.pages.filter((p) => p.visible);
    const activePromotions = store.promotions.filter((p) => isPromotionCurrentlyActive(p));
    const adminEnvSet = Boolean(getAdminEnvPasscode());
    const gen = store.publishedSite.general;

    res.json({
      collections,
      products,
      designs,
      models,
      community,
      site: store.publishedSite,
      publishedAt: store.publishedAt,
      pages,
      activePromotions,
      tryOnEnabled: store.tryOnSettings.enabled,
      fittingCatalog: buildFittingCatalogPayload(store, 'published'),
      payments: buildPublicPaymentsPayload(store),
      typography: store.publishedTypography,
      customFonts: (store.customFonts || [])
        .filter((f) => f.active)
        .map(({ filename: _f, ...safe }) => safe),
      storeTexts: getPublishedStoreTexts(store),
      integrations: {
        ...getPaymentGatewayStatus(),
        tryOnEnabled: store.tryOnSettings.enabled,
      },
      shipping: {
        freeThresholdCop: gen.freeShippingThresholdCop ?? FREE_SHIPPING_THRESHOLD_COP,
        standardCop: gen.shippingStandardCop ?? STANDARD_SHIPPING_COP,
        outsideCop: Math.max(21000, (gen.shippingStandardCop ?? STANDARD_SHIPPING_COP) + 5000),
      },
      adminSetup: {
        envPasscodeConfigured: adminEnvSet,
        claimed: Boolean(store.adminCredential) || store.adminUsers.some((u) => u.role === 'owner'),
      },
    });
  });

  // Public promotion code validation (server-verified discount calculation)
  app.post('/api/promotions/validate', async (req, res) => {
    const code = sanitizeString(req.body?.code, 30).toUpperCase();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!code) {
      res.status(400).json({ valid: false, discountCop: 0, message: 'Ingresa un código promocional.' });
      return;
    }
    const store = await getStore();
    const promo = store.promotions.find((p) => p.code.toUpperCase() === code);
    const evaluable = rawItems
      .map((it: { productId?: string; quantity?: number; isCustom?: boolean }) => {
        const product = store.products.find((p) => p.id === it.productId && p.available);
        if (!product) return null;
        const basePrice =
          product.promoPriceCop && product.promoPriceCop > 0 && product.promoPriceCop < product.priceCop
            ? product.promoPriceCop
            : product.priceCop;
        const surcharge = it.isCustom && !product.sku.startsWith('YES-CUS') ? 15000 : 0;
        return {
          product,
          unitPriceCop: basePrice + surcharge,
          quantity: Math.max(1, Math.min(20, Math.floor(Number(it.quantity) || 1))),
        };
      })
      .filter(Boolean);

    const result = evaluatePromotionForItems(promo, evaluable);
    res.json(result);
  });

  // Auth routes
  app.post('/api/auth/register', async (req, res) => {
    try {
      const name = sanitizeString(req.body?.name, 120);
      const email = sanitizeString(req.body?.email, 180).toLowerCase();
      const phone = sanitizeString(req.body?.phone, 40);
      const city = sanitizeString(req.body?.city, 80);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Ingresa tu nombre completo.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
        return;
      }

      const store = await getStore();
      if (store.users.some((u) => u.email === email)) {
        res.status(409).json({ error: 'Ya existe una cuenta registrada con este correo.' });
        return;
      }

      const { hash, salt } = hashPassword(password);
      const user = {
        id: `usr_${crypto.randomBytes(8).toString('hex')}`,
        name,
        email,
        phone,
        city,
        passwordHash: hash,
        salt,
        role: 'customer' as const,
        createdAt: new Date().toISOString(),
      };
      store.users.push(user);
      pushAdminNotification(store, {
        type: 'new_customer',
        severity: 'info',
        title: `Nuevo cliente registrado: ${user.name}`,
        message: `${user.email}${user.city ? ` · ${user.city}` : ''}`,
        targetTab: 'customers',
        targetId: user.id,
      });
      await persistStore(store);

      const session = createSession({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: 'customer',
      });

      res.status(201).json({
        token: session.token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          city: user.city,
          role: user.role,
        },
      });
    } catch {
      res.status(500).json({ error: 'No fue posible crear la cuenta.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const email = sanitizeString(req.body?.email, 180).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const store = await getStore();
    const user = store.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    const session = createSession({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: 'customer',
    });

    res.json({
      token: session.token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        city: user.city,
        role: user.role,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeSession(req);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const session = getSessionFromRequest(req);
    if (!session) {
      res.status(401).json({ error: 'Sin sesión activa.' });
      return;
    }
    if (session.role === 'admin') {
      res.json({
        user: {
          id: session.userId,
          name: session.name,
          email: session.email,
          role: 'admin',
        },
      });
      return;
    }
    const store = await getStore();
    const user = store.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Usuario no encontrado.' });
      return;
    }
    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        city: user.city,
        role: user.role,
      },
    });
  });

  // Register Master YES Administrator routes (auth, RBAC, CMS, promos, media, backups, audit)
  registerAdminRoutes(app);
  registerFittingAdminRoutes(app);
  registerPaymentsRoutes(app);
  registerTypographyRoutes(app);
  registerOperationsRoutes(app);
  registerStoreModulesRoutes(app);

  // Customer saved custom designs
  app.get('/api/custom-designs/mine', requireAuth, async (req, res) => {
    const session = (req as express.Request & { session: SessionRecord }).session;
    const store = await getStore();
    const list = store.customDesigns.filter((d) => d.userId === session.userId);
    res.json({ customDesigns: list });
  });

  app.post('/api/custom-designs', requireAuth, async (req, res) => {
    try {
      const session = (req as express.Request & { session: SessionRecord }).session;
      const body = req.body || {};
      const title = sanitizeString(body.title, 120) || 'Diseño Personalizado YES';

      let savedUploadUrl: string | undefined;
      if (typeof body.uploadedDataUrl === 'string' && body.uploadedDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(body.uploadedDataUrl, 'public');
        savedUploadUrl = saved.url;
      }

      let previewUrl: string | undefined;
      if (typeof body.previewDataUrl === 'string' && body.previewDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(body.previewDataUrl, 'public');
        previewUrl = saved.url;
      }

      const design: SavedCustomDesign = {
        id: `cd_${crypto.randomBytes(8).toString('hex')}`,
        userId: session.userId,
        title,
        garmentLabel: sanitizeString(body.garmentLabel, 100) || 'Camiseta Personalizada',
        silhouette: body.silhouette || 'camiseta_oversize',
        colorName: sanitizeString(body.colorName, 60) || 'Marfil Atelier',
        colorHex: /^#[0-9a-fA-F]{6}$/.test(body.colorHex) ? body.colorHex : '#F3EFE7',
        size: sanitizeString(body.size, 12) || 'M',
        placement: ['pecho', 'espalda', 'manga'].includes(body.placement) ? body.placement : 'pecho',
        artworkSource: ['library', 'upload', 'text_only'].includes(body.artworkSource)
          ? body.artworkSource
          : 'library',
        designId: typeof body.designId === 'string' ? body.designId : undefined,
        artworkKey: typeof body.artworkKey === 'string' ? body.artworkKey : undefined,
        uploadedDataUrl: savedUploadUrl,
        uploadedWidth: Number(body.uploadedWidth) || undefined,
        uploadedHeight: Number(body.uploadedHeight) || undefined,
        customText: sanitizeString(body.customText, 120),
        textColor: /^#[0-9a-fA-F]{6}$/.test(body.textColor) ? body.textColor : '#111111',
        textFont: ['serif', 'sans', 'mono'].includes(body.textFont) ? body.textFont : 'serif',
        textSize: Math.min(Math.max(Number(body.textSize) || 28, 12), 72),
        offsetX: Math.min(Math.max(Number(body.offsetX) || 0, -50), 50),
        offsetY: Math.min(Math.max(Number(body.offsetY) || 0, -50), 50),
        scale: Math.min(Math.max(Number(body.scale) || 1, 0.35), 2.2),
        rotation: Math.min(Math.max(Number(body.rotation) || 0, -180), 180),
        previewDataUrl: previewUrl,
        dpiWarning: ['optimal', 'acceptable', 'low'].includes(body.dpiWarning)
          ? body.dpiWarning
          : undefined,
        savedAt: new Date().toISOString(),
      };

      const store = await getStore();
      store.customDesigns.unshift(design);
      await persistStore(store);

      res.status(201).json({ customDesign: design });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Error al guardar el diseño.',
      });
    }
  });

  // Newsletter subscription
  app.post('/api/newsletter', async (req, res) => {
    const email = sanitizeString(req.body?.email, 180).toLowerCase();
    const name = sanitizeString(req.body?.name, 100);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Por favor ingresa un correo electrónico válido.' });
      return;
    }
    const store = await getStore();
    if (store.newsletter.some((n) => n.email === email)) {
      res.json({ ok: true, alreadySubscribed: true, message: 'Este correo ya hace parte de la lista YES.' });
      return;
    }
    store.newsletter.unshift({
      id: `nl_${crypto.randomBytes(6).toString('hex')}`,
      email,
      name,
      source: sanitizeString(req.body?.source, 40) || 'landing',
      createdAt: new Date().toISOString(),
    });
    await persistStore(store);
    res.status(201).json({ ok: true, message: 'Suscripción confirmada. Bienvenido al archivo YES.' });
  });

  // Orders: create with server-side COP calculation (never trusts client totals!)
  app.post('/api/orders', async (req, res) => {
    try {
      const session = getSessionFromRequest(req);
      const body = req.body || {};
      const customerName = sanitizeString(body.customerName, 140);
      const customerDocument = sanitizeString(body.customerDocument, 40);
      const customerEmail = sanitizeString(body.customerEmail, 180).toLowerCase();
      const customerPhone = sanitizeString(body.customerPhone, 40);
      const city = sanitizeString(body.city, 80);
      const department = sanitizeString(body.department, 80);
      const address = sanitizeString(body.address, 260);
      const notes = sanitizeString(body.notes, 400);
      const requestedMethodId = sanitizeString(body.paymentMethodId, 80);
      const requestedMethodCode = sanitizeString(body.paymentMethod, 60).toLowerCase();
      const requestedAccountId = sanitizeString(body.bankAccountId, 80);

      if (!customerName || !customerDocument || !city || !address || !customerPhone) {
        res.status(400).json({ error: 'Completa todos los datos requeridos de envío y facturación.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido para tu comprobante.' });
        return;
      }

      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 30) {
        res.status(400).json({ error: 'Tu bolsa está vacía o excede el límite de artículos.' });
        return;
      }

      const store = await getStore();
      const verifiedItems: OrderItem[] = [];
      let subtotalCop = 0;

      for (const raw of rawItems) {
        const product = store.products.find((p) => p.id === raw.productId);
        if (!product || !product.available) {
          res.status(400).json({ error: 'Uno de los productos ya no está disponible.' });
          return;
        }
        const qty = Math.floor(Number(raw.quantity));
        if (!Number.isFinite(qty) || qty < 1 || qty > 20) {
          res.status(400).json({ error: 'Cantidad inválida en el carrito.' });
          return;
        }
        const reqSize = sanitizeString(raw.size || 'M', 20);
        const reqColorCode =
          product.colors.find((c) => c.name === raw.colorName || c.code === raw.colorCode)?.code ||
          product.defaultColorCode;
        const variantKey = `${reqSize}::${reqColorCode}`;
        const hasVariantStock =
          product.variantStock && Object.prototype.hasOwnProperty.call(product.variantStock, variantKey);
        if (hasVariantStock) {
          const vAvail = Math.max(0, Math.floor(Number(product.variantStock![variantKey]) || 0));
          if (vAvail < qty) {
            res.status(409).json({
              error: `Stock insuficiente para ${product.name} (${reqSize} / ${raw.colorName || reqColorCode}). Disponible: ${vAvail} unidades.`,
            });
            return;
          }
        }
        if (product.stock < qty) {
          res.status(409).json({
            error: `Stock insuficiente para ${product.name}. Disponible: ${product.stock} unidades.`,
          });
          return;
        }

        // Persist uploaded custom artwork safely if included
        let customDesignCopy = undefined;
        if (raw.customDesign && typeof raw.customDesign === 'object') {
          let storedUpload: string | undefined = undefined;
          if (
            typeof raw.customDesign.uploadedDataUrl === 'string' &&
            raw.customDesign.uploadedDataUrl.startsWith('data:')
          ) {
            const saved = await saveDataUrlImage(raw.customDesign.uploadedDataUrl, 'private_master');
            storedUpload = saved.filename;
          }
          customDesignCopy = {
            ...raw.customDesign,
            uploadedDataUrl: storedUpload ? `[archivo_privado:${storedUpload}]` : undefined,
            previewDataUrl: undefined,
          };
        }

        const customSurcharge = customDesignCopy && !product.sku.startsWith('YES-CUS') ? 15000 : 0;
        const effectiveBase =
          product.promoPriceCop && product.promoPriceCop > 0 && product.promoPriceCop < product.priceCop
            ? product.promoPriceCop
            : product.priceCop;
        const unitPriceCop = effectiveBase + customSurcharge;
        subtotalCop += unitPriceCop * qty;

        verifiedItems.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          unitPriceCop,
          quantity: qty,
          size: sanitizeString(raw.size, 16) || product.sizes[0] || 'M',
          colorName: sanitizeString(raw.colorName, 60) || product.colors[0]?.name || 'Negro Carbón',
          colorHex: /^#[0-9a-fA-F]{6}$/.test(raw.colorHex) ? raw.colorHex : '#161616',
          designId: typeof raw.designId === 'string' ? raw.designId : undefined,
          designTitle: sanitizeString(raw.designTitle, 120) || undefined,
          customDesign: customDesignCopy,
        });
      }

      // Server-verified promotion code discount
      let discountCop = 0;
      let appliedPromoCode: string | undefined;
      const requestedCode = sanitizeString(req.body?.promoCode, 30).toUpperCase();
      if (requestedCode) {
        const promo = store.promotions.find((p) => p.code.toUpperCase() === requestedCode);
        const evaluable = verifiedItems.map((vi) => ({
          product: store.products.find((p) => p.id === vi.productId)!,
          unitPriceCop: vi.unitPriceCop,
          quantity: vi.quantity,
        })).filter((x) => Boolean(x.product));
        const evalRes = evaluatePromotionForItems(promo, evaluable);
        if (evalRes.valid && evalRes.promo) {
          discountCop = evalRes.discountCop;
          appliedPromoCode = evalRes.promo.code;
          evalRes.promo.usageCount = (evalRes.promo.usageCount || 0) + 1;
        }
      }

      const discountedSubtotal = Math.max(0, subtotalCop - discountCop);
      const freeThreshold = store.publishedSite.general.freeShippingThresholdCop ?? FREE_SHIPPING_THRESHOLD_COP;
      const standardShip = store.publishedSite.general.shippingStandardCop ?? STANDARD_SHIPPING_COP;
      const shippingCop = discountedSubtotal >= freeThreshold ? 0 : standardShip;
      const totalCop = discountedSubtotal + shippingCop;
      const orderSeq = store.nextOrderSeq++;
      const orderNumber = `YES-${orderSeq}`;
      const paymentReference = `${orderNumber}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const gatewayStatus = getPaymentGatewayStatus();

      const now = new Date().toISOString();
      const activeMethods = (store.paymentMethods || []).filter((m) => m.active);
      const selectedMethod =
        activeMethods.find((m) => requestedMethodId && m.id === requestedMethodId) ||
        activeMethods.find((m) => requestedMethodCode && m.code.toLowerCase() === requestedMethodCode) ||
        activeMethods.find((m) => requestedMethodCode === 'tarjeta' && m.kind === 'gateway_card') ||
        activeMethods.find((m) => requestedMethodCode === 'transferencia' && m.kind === 'bank_transfer') ||
        activeMethods[0];

      const paymentMethod: PaymentMethod = selectedMethod?.code || requestedMethodCode || 'transferencia';
      const selectedAccount =
        selectedMethod && requestedAccountId && selectedMethod.accountIds.includes(requestedAccountId)
          ? (store.bankAccounts || []).find((a) => a.id === requestedAccountId && a.active)
          : selectedMethod && selectedMethod.accountIds.length > 0
          ? (store.bankAccounts || []).find((a) => selectedMethod.accountIds.includes(a.id) && a.active)
          : undefined;

      const paymentSnapshot: OrderPaymentSnapshot | undefined = selectedMethod
        ? {
            methodId: selectedMethod.id,
            methodName: selectedMethod.name,
            methodKind: selectedMethod.kind,
            requiresReceipt: selectedMethod.requiresReceipt,
            instructions: selectedMethod.instructions || undefined,
            account: selectedAccount
              ? {
                  id: selectedAccount.id,
                  entityName: selectedAccount.entityName,
                  accountType: selectedAccount.accountType,
                  accountNumber: selectedAccount.accountNumber,
                  holderName: selectedAccount.holderName,
                  holderDocType: selectedAccount.holderDocType,
                  holderDocNumber: selectedAccount.holderDocNumber,
                  businessName: selectedAccount.businessName,
                  instructions: selectedAccount.instructions,
                  additionalInfo: selectedAccount.additionalInfo,
                  qrImageUrl: selectedAccount.qrImageUrl,
                  kind: selectedAccount.kind,
                }
              : undefined,
            capturedAt: now,
          }
        : undefined;

      const isManualMethod =
        !selectedMethod ||
        selectedMethod.kind === 'bank_transfer' ||
        selectedMethod.kind === 'deposit' ||
        selectedMethod.kind === 'wallet' ||
        selectedMethod.kind === 'custom';
      const isMercadoPago =
        selectedMethod?.kind === 'gateway_mercadopago' || selectedMethod?.provider === 'mercadopago';
      const isWompiOrCard =
        selectedMethod?.kind === 'gateway_wompi' ||
        selectedMethod?.kind === 'gateway_pse' ||
        selectedMethod?.kind === 'gateway_card';

      let paymentStatus: Order['paymentStatus'] = 'pendiente_pago';
      let gatewayMessage = '';

      if (isManualMethod) {
        paymentStatus = 'pendiente_pago';
        gatewayMessage = selectedAccount
          ? `Pedido registrado. Realiza el pago a ${selectedAccount.entityName} indicando la referencia ${paymentReference} y sube tu comprobante para verificación manual.`
          : `Pedido registrado en estado pendiente de pago con referencia ${paymentReference}. El administrador aún puede configurar las cuentas o coordinar tu soporte por WhatsApp.`;
      } else if (isMercadoPago && !gatewayStatus.mercadopagoConfigured) {
        paymentStatus = 'pendiente_pago';
        gatewayMessage =
          'Pedido guardado de forma segura. Mercado Pago aún no está configurado en el servidor (falta MERCADOPAGO_ACCESS_TOKEN), por lo que no se realizó ningún cobro.';
      } else if (isWompiOrCard && !gatewayStatus.wompiConfigured && !gatewayStatus.mercadopagoConfigured) {
        paymentStatus = 'pendiente_pago';
        gatewayMessage =
          'Pedido guardado de forma segura. La pasarela electrónica aún no está configurada en el servidor (faltan credenciales Wompi/Mercado Pago), por lo que no se realizó ningún cobro.';
      } else {
        paymentStatus = 'pendiente_pago';
        gatewayMessage =
          'Orden creada. Completa el pago en la pasarela segura para recibir confirmación automática.';
      }

      const order: Order = {
        id: `ord_${crypto.randomBytes(8).toString('hex')}`,
        orderNumber,
        userId: session?.userId,
        customerName,
        customerDocument,
        customerEmail,
        customerPhone,
        city,
        department,
        address,
        notes,
        items: verifiedItems,
        subtotalCop,
        discountCop: discountCop > 0 ? discountCop : undefined,
        promoCode: appliedPromoCode,
        shippingCop,
        totalCop,
        paymentMethod,
        paymentMethodId: selectedMethod?.id,
        paymentStatus,
        paymentReference,
        paymentSnapshot,
        gatewayMessage,
        status: 'pendiente_pago',
        statusHistory: [
          {
            status: 'pendiente_pago',
            note: `Pedido registrado desde la tienda online (${selectedMethod?.name || paymentMethod})`,
            actor: customerEmail,
            at: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      store.orders.unshift(order);
      // Decrement stock safely and record real inventory movement + low/out-of-stock alerts
      const lowThreshold = (store.notificationSettings || createDefaultNotificationSettings()).lowStockThreshold;
      for (const item of verifiedItems) {
        const prod = store.products.find((p) => p.id === item.productId);
        if (!prod) continue;
        const prevStock = prod.stock;
        const matchedColorCode =
          prod.colors.find((c) => c.name === item.colorName)?.code || prod.defaultColorCode;
        const variantKey = `${item.size}::${matchedColorCode}`;
        if (prod.variantStock && Object.prototype.hasOwnProperty.call(prod.variantStock, variantKey)) {
          prod.variantStock[variantKey] = Math.max(
            0,
            Math.floor(Number(prod.variantStock[variantKey]) || 0) - item.quantity
          );
        }
        const nextStock = Math.max(0, prevStock - item.quantity);
        prod.stock = nextStock;
        prod.updatedAt = now;
        recordInventoryMovement(store, {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          type: 'venta',
          quantityDelta: nextStock - prevStock,
          previousStock: prevStock,
          nextStock,
          size: item.size,
          colorName: item.colorName,
          reason: `Pedido ${order.orderNumber}`,
          actor: customerEmail,
        });
        if (nextStock === 0 && prevStock > 0) {
          pushAdminNotification(store, {
            type: 'out_of_stock',
            severity: 'critical',
            title: `Producto agotado: ${prod.name}`,
            message: `El pedido ${order.orderNumber} agotó las existencias del SKU ${prod.sku}.`,
            targetTab: 'inventory',
            targetId: prod.id,
          });
        } else if (nextStock > 0 && nextStock <= lowThreshold && prevStock > lowThreshold) {
          pushAdminNotification(store, {
            type: 'low_stock',
            severity: 'warning',
            title: `Stock bajo: ${prod.name}`,
            message: `Quedan ${nextStock} unidades disponibles (SKU ${prod.sku}).`,
            targetTab: 'inventory',
            targetId: prod.id,
          });
        }
      }
      pushAdminNotification(store, {
        type: 'new_order',
        severity: 'info',
        title: `Nuevo pedido ${order.orderNumber}`,
        message: `${customerName} · ${order.items.length} artículo(s) · $${order.totalCop.toLocaleString('es-CO')} COP`,
        targetTab: 'orders',
        targetId: order.id,
      });
      appendPaymentTransaction(store, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentReference: order.paymentReference,
        methodName: selectedMethod?.name || paymentMethod,
        methodKind: selectedMethod?.kind || 'bank_transfer',
        amountCop: order.totalCop,
        currency: 'COP',
        status: paymentStatus,
        actor: customerEmail,
        source: 'checkout',
        detail: `Pedido creado con ${selectedMethod?.name || paymentMethod}${selectedAccount ? ` · ${selectedAccount.entityName}` : ''}.`,
      });
      await persistStore(store);

      res.status(201).json({ order });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'No fue posible registrar el pedido.',
      });
    }
  });

  app.get('/api/orders/mine', requireAuth, async (req, res) => {
    const session = (req as express.Request & { session: SessionRecord }).session;
    const store = await getStore();
    const list = store.orders.filter(
      (o) => o.userId === session.userId || o.customerEmail === session.email
    );
    res.json({ orders: list });
  });

  // Payment session endpoint (prepares Wompi integrity hash or reports missing gateway credentials)
  app.post('/api/payments/create-session', async (req, res) => {
    const orderId = sanitizeString(req.body?.orderId, 128);
    if (!isSafeId(orderId)) {
      res.status(400).json({ error: 'ID de pedido inválido.' });
      return;
    }
    const store = await getStore();
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }

    const status = getPaymentGatewayStatus();
    const kind = order.paymentSnapshot?.methodKind;
    const isManual =
      kind === 'bank_transfer' ||
      kind === 'deposit' ||
      kind === 'wallet' ||
      kind === 'custom' ||
      order.paymentMethod === 'transferencia';

    if (isManual) {
      const snapAcc = order.paymentSnapshot?.account;
      res.json({
        mode: 'manual_account',
        configured: Boolean(snapAcc) || status.bankTransferConfigured,
        reference: order.paymentReference,
        amountInCents: order.totalCop * 100,
        currency: 'COP',
        account: snapAcc || null,
        bankInfo: snapAcc
          ? `${snapAcc.entityName} (${snapAcc.accountType}) ${snapAcc.accountNumber} · Titular: ${snapAcc.holderName}`
          : status.bankTransferInfo,
        message: snapAcc
          ? `Realiza tu pago en ${snapAcc.entityName} indicando la referencia ${order.paymentReference} y adjunta el comprobante para verificación manual.`
          : order.paymentSnapshot?.instructions ||
            'Pendiente de configurar cuenta bancaria en YES Administrator o confirmar vía WhatsApp oficial.',
      });
      return;
    }

    if (
      (kind === 'gateway_wompi' ||
        kind === 'gateway_pse' ||
        kind === 'gateway_card' ||
        order.paymentMethod === 'wompi' ||
        order.paymentMethod === 'pse' ||
        order.paymentMethod === 'tarjeta') &&
      status.wompiConfigured
    ) {
      const amountInCents = order.totalCop * 100;
      const currency = 'COP';
      const integrityRaw = `${order.paymentReference}${amountInCents}${currency}${process.env.WOMPI_INTEGRITY_SECRET}`;
      const signature = crypto.createHash('sha256').update(integrityRaw).digest('hex');

      res.json({
        mode: 'wompi',
        configured: true,
        publicKey: process.env.WOMPI_PUBLIC_KEY,
        reference: order.paymentReference,
        amountInCents,
        currency,
        signature,
        redirectUrl: process.env.APP_URL ? `${process.env.APP_URL}/?orden=${order.orderNumber}` : undefined,
        message: 'Sesión Wompi lista para redirigir al checkout seguro.',
      });
      return;
    }

    if ((kind === 'gateway_mercadopago' || order.paymentMethod === 'mercadopago') && status.mercadopagoConfigured) {
      res.json({
        mode: 'mercadopago',
        configured: true,
        reference: order.paymentReference,
        amountCop: order.totalCop,
        message:
          'Token de Mercado Pago detectado. Conecta el webhook /api/payments/webhook para confirmar pagos automáticamente.',
      });
      return;
    }

    res.status(503).json({
      mode: order.paymentMethod,
      configured: false,
      reference: order.paymentReference,
      amountCop: order.totalCop,
      requiredEnv:
        kind === 'gateway_mercadopago' || order.paymentMethod === 'mercadopago'
          ? ['MERCADOPAGO_ACCESS_TOKEN']
          : ['WOMPI_PUBLIC_KEY', 'WOMPI_INTEGRITY_SECRET', 'WOMPI_EVENTS_SECRET'],
      error:
        'Pasarela de pago real no configurada aún. El pedido quedó registrado como pendiente de pago sin simular ningún cobro.',
    });
  });

  // Payment webhook endpoint (HMAC signature verification for Wompi events)
  app.post('/api/payments/webhook', async (req, res) => {
    const eventsSecret = (process.env.WOMPI_EVENTS_SECRET || '').trim();
    if (!eventsSecret) {
      res.status(503).json({ error: 'WOMPI_EVENTS_SECRET no configurado.' });
      return;
    }
    const event = req.body;
    const checksum = event?.signature?.checksum;
    const properties: string[] = Array.isArray(event?.signature?.properties)
      ? event.signature.properties
      : [];
    const timestamp = event?.timestamp;

    if (!checksum || properties.length === 0 || !timestamp) {
      res.status(400).json({ error: 'Firma de webhook ausente.' });
      return;
    }

    const txData = event?.data?.transaction || {};
    const concatenated =
      properties.map((prop) => String(prop.split('.').reduce((acc: Record<string, unknown>, key) => (acc?.[key] as Record<string, unknown>) ?? '', event?.data) ?? '')).join('') +
      String(timestamp) +
      eventsSecret;
    const computed = crypto.createHash('sha256').update(concatenated).digest('hex');

    if (!safeCompareString(computed, String(checksum))) {
      res.status(401).json({ error: 'Firma de webhook inválida.' });
      return;
    }

    const reference = String(txData.reference || '');
    const txStatus = String(txData.status || '').toUpperCase();
    const store = await getStore();
    const order = store.orders.find((o) => o.paymentReference === reference);
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }

    const now = new Date().toISOString();
    if (txStatus === 'APPROVED') {
      order.paymentStatus = 'pago_confirmado';
      order.status = 'confirmado';
      order.paymentVerifiedAt = now;
      order.paymentVerifiedBy = 'webhook';
      order.gatewayMessage = `Pago aprobado vía pasarela (transacción ${txData.id || reference}).`;
      pushAdminNotification(store, {
        type: 'payment_confirmed',
        severity: 'success',
        title: `Pago confirmado: ${order.orderNumber}`,
        message: `Confirmación automática por pasarela (${txData.id || reference}).`,
        targetTab: 'payments',
        targetId: order.id,
      });
    } else if (txStatus === 'DECLINED' || txStatus === 'ERROR' || txStatus === 'VOIDED') {
      order.paymentStatus = 'pago_rechazado';
      order.gatewayMessage = `Pago no aprobado por la pasarela (${txStatus}).`;
    }
    order.updatedAt = now;
    appendPaymentTransaction(store, {
      orderId: order.id,
      orderNumber: order.orderNumber,
      paymentReference: order.paymentReference,
      methodName: order.paymentSnapshot?.methodName || order.paymentMethod,
      methodKind: order.paymentSnapshot?.methodKind || 'gateway_wompi',
      amountCop: order.totalCop,
      currency: 'COP',
      status: order.paymentStatus,
      actor: 'webhook',
      source: 'webhook',
      externalTxId: txData.id ? String(txData.id) : undefined,
      detail: `Evento webhook firmado recibido: ${txStatus}`,
    });
    await persistStore(store);

    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // YES VIRTUAL FITTING — Swappable AI Try-On + Private Photo Vault
  // ---------------------------------------------------------------------------
  // Public strictly-published Virtual Fitting catalog (zero disabled items, zero master files)
  app.get('/api/fitting/catalog', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const store = await getStore();
    res.json(buildFittingCatalogPayload(store, 'published'));
  });

  app.get('/api/fitting/config', async (req, res) => {
    await purgeExpiredFittingSessions();
    const store = await getStore();
    const summary = getTryOnConfigSummary();
    const maxPerHour = store.tryOnSettings.maxPerHour || summary.maxPerHour;
    const retentionHours = store.tryOnSettings.retentionHours || summary.retentionHours;
    const ownerHash = getFittingOwnerKey(req);
    const rateKey = getRateLimitKey(req, ownerHash);
    res.json({
      ...summary,
      enabled: store.tryOnSettings.enabled,
      maxPerHour,
      retentionHours,
      remainingQuota: getRemainingFittingQuota(rateKey, maxPerHour),
    });
  });

  app.get('/api/fitting/history', async (req, res) => {
    await purgeExpiredFittingSessions();
    const ownerHash = getFittingOwnerKey(req);
    if (!ownerHash) {
      res.json({ sessions: [] });
      return;
    }
    const store = await getStore();
    const sessions = store.fittingSessions
      .filter((s) => s.ownerKeyHash === ownerHash)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(toSafeFittingResponse);
    res.json({ sessions });
  });

  app.post('/api/fitting/save-look', async (req, res) => {
    try {
      await purgeExpiredFittingSessions();
      const ownerHash = getFittingOwnerKey(req);
      if (!ownerHash) {
        res.status(400).json({ error: 'Identificador de sesión de probador requerido.' });
        return;
      }
      const body = req.body || {};
      const store = await getStore();
      const product = store.products.find((p) => p.id === body.productId);
      if (!product) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      const summary = getTryOnConfigSummary();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + summary.retentionHours * 60 * 60 * 1000).toISOString();
      const design = store.designs.find((d) => d.id === body.designId);
      const record: VirtualFittingSessionRecord = {
        id: `fit_${crypto.randomBytes(8).toString('hex')}`,
        ownerKeyHash: ownerHash,
        mode: body.mode === 'self' ? 'self' : 'model',
        modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
        productId: product.id,
        productName: product.name,
        colorCode: sanitizeString(body.colorCode, 30) || product.defaultColorCode,
        colorName: sanitizeString(body.colorName, 60) || product.colors[0]?.name || 'Marfil Atelier',
        colorHex: /^#[0-9a-fA-F]{6}$/.test(body.colorHex) ? body.colorHex : '#F3EFE7',
        size: sanitizeString(body.size, 12) || 'M',
        view: body.view === 'back' ? 'back' : 'front',
        designId: design?.id,
        designTitle: design?.title,
        customDesign: body.customDesign && typeof body.customDesign === 'object' ? body.customDesign : undefined,
        consentAccepted: Boolean(body.consentAccepted),
        noAiTrainingAccepted: Boolean(body.noAiTrainingAccepted),
        status: 'saved_preview',
        createdAt: now.toISOString(),
        expiresAt,
      };
      store.fittingSessions.unshift(record);
      await persistStore(store);
      res.status(201).json({ session: toSafeFittingResponse(record) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo guardar la visualización.' });
    }
  });

  app.post('/api/fitting/generate', async (req, res) => {
    await purgeExpiredFittingSessions();
    const ownerHash = getFittingOwnerKey(req);
    if (!ownerHash) {
      res.status(400).json({ error: 'Identificador de sesión requerido para proteger tus imágenes privadas.' });
      return;
    }

    const body = req.body || {};
    if (body.consentAccepted !== true) {
      res.status(400).json({
        error: 'Debes autorizar el procesamiento privado de la imagen antes de generar la prueba virtual.',
      });
      return;
    }

    const summary = getTryOnConfigSummary();
    const store = await getStore();
    const maxPerHour = store.tryOnSettings.maxPerHour || summary.maxPerHour;
    const retentionHours = store.tryOnSettings.retentionHours || summary.retentionHours;

    if (!store.tryOnSettings.enabled) {
      res.status(503).json({ error: 'El probador virtual se encuentra desactivado temporalmente.' });
      return;
    }

    // Check active AI provider BEFORE processing or storing any personal photograph
    const activeProvider = resolveActiveTryOnProvider();
    if (!activeProvider) {
      res.status(503).json({
        configured: false,
        requiredSecrets: summary.missingEnvVars,
        error:
          'El motor real de prueba virtual con IA aún está pendiente de configurar en el servidor. Configura TRYON_PROVIDER + TRYON_API_KEY (FASHN, Replicate o API HTTPS propia), o activa TRYON_GEMINI_ENABLED=true con facturación en GEMINI_API_KEY. Ninguna fotografía personal fue almacenada.',
      });
      return;
    }

    const rateKey = getRateLimitKey(req, ownerHash);
    if (getRemainingFittingQuota(rateKey, maxPerHour) <= 0) {
      res.status(429).json({
        error: `Alcanzaste el límite de ${maxPerHour} generaciones por hora. Intenta de nuevo más tarde.`,
        remainingQuota: 0,
      });
      return;
    }

    const fittingGarment = body.garmentId
      ? store.publishedFitting.garments.find((g) => g.id === body.garmentId && g.active)
      : undefined;
    const product =
      store.products.find((p) => p.id === (body.productId || fittingGarment?.productId)) ||
      (fittingGarment
        ? {
            id: fittingGarment.id,
            name: fittingGarment.name,
            category: fittingGarment.category,
            silhouette: fittingGarment.silhouette,
            composition: fittingGarment.composition || fittingGarment.material || 'Algodón premium',
            frontImageUrl: fittingGarment.frontImageUrl || '',
            backImageUrl: fittingGarment.backImageUrl || '',
            defaultColorCode: 'custom',
            colors: [{ name: sanitizeString(body.colorName, 60) || 'Estándar', hex: '#F3EFE7', code: 'custom' }],
          }
        : undefined);
    if (!product) {
      res.status(404).json({ error: 'Prenda del probador no encontrada o no publicada.' });
      return;
    }

    const mode: 'self' | 'model' = body.mode === 'self' ? 'self' : 'model';
    const rawView = body.view;
    const view: 'front' | 'back' | 'profile' =
      rawView === 'back' ? 'back' : rawView === 'profile' ? 'profile' : 'front';
    const design = store.designs.find((d) => d.id === body.designId);
    const model = store.models.find((m) => m.id === body.modelId);

    // Helper: safely read local /assets/... or /api/media/... image strictly inside base directories
    const publicAssetsDir = path.resolve(process.cwd(), 'public', 'assets');
    const loadSafeLocalImage = async (rawUrl?: string | null): Promise<{ base64: string; mimeType: string } | null> => {
      if (!rawUrl || typeof rawUrl !== 'string') return null;
      let target: string | null = null;
      if (rawUrl.startsWith('/assets/')) {
        target = resolveInsideDir(publicAssetsDir, rawUrl.slice('/assets/'.length));
      } else if (rawUrl.startsWith('/api/media/')) {
        target = resolveInsideDir(UPLOADS_DIR, rawUrl.slice('/api/media/'.length));
      }
      if (!target) return null;
      try {
        const buf = await fs.readFile(target);
        if (buf.length === 0) return null;
        const lower = target.toLowerCase();
        const mimeType = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';
        return { base64: buf.toString('base64'), mimeType };
      } catch {
        return null;
      }
    };

    // Process uploaded customer photo strictly in memory (never written to disk!)
    let personBase64 = '';
    let personMimeType = 'image/jpeg';

    try {
      if (mode === 'self') {
        if (typeof body.personImageDataUrl !== 'string') {
          res.status(400).json({ error: 'Sube una fotografía JPG, JPEG, PNG o WEBP válida.' });
          return;
        }
        const match = body.personImageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
        if (!match) {
          res.status(400).json({ error: 'Formato no soportado. Usa JPG, JPEG, PNG o WEBP.' });
          return;
        }
        const normalizedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const rawBase64 = match[2].replace(/\s+/g, '');
        const approxBytes = Math.floor((rawBase64.length * 3) / 4);
        if (approxBytes === 0 || approxBytes > 8 * 1024 * 1024) {
          res.status(400).json({ error: 'La fotografía supera el máximo permitido de 8 MB o está dañada.' });
          return;
        }
        personMimeType = normalizedMime;
        personBase64 = rawBase64;
      } else if (model) {
        const chosenUrl =
          view === 'back' && model.backImageUrl
            ? model.backImageUrl
            : view === 'profile' && model.profileImageUrl
            ? model.profileImageUrl
            : model.imageUrl;
        const loaded = await loadSafeLocalImage(chosenUrl);
        if (loaded) {
          personBase64 = loaded.base64;
          personMimeType = loaded.mimeType;
        }
      }
    } catch (uploadErr) {
      res.status(400).json({
        error: uploadErr instanceof Error ? uploadErr.message : 'No se pudo procesar la fotografía enviada.',
      });
      return;
    }

    if (!personBase64) {
      res.status(400).json({ error: 'No se encontró una fotografía base válida para generar la prueba.' });
      return;
    }

    // Resolve the exact REAL garment photo for the selected color and view
    const requestedColorId = typeof body.colorId === 'string' ? body.colorId : '';
    const requestedColorCode = typeof body.colorCode === 'string' ? body.colorCode.toLowerCase() : '';
    const matchedColorCfg = fittingGarment?.colorConfigs?.find((cc) => {
      if (!cc.active) return false;
      if (requestedColorId && cc.colorId === requestedColorId) return true;
      if (requestedColorCode) {
        const catalogColor = store.publishedFitting.colors.find((c) => c.id === cc.colorId);
        return catalogColor?.code?.toLowerCase() === requestedColorCode;
      }
      return false;
    });

    const garmentPhotoCandidates = [
      view === 'back' ? matchedColorCfg?.backReferenceImageUrl : matchedColorCfg?.referenceImageUrl,
      view === 'back' ? fittingGarment?.backImageUrl : fittingGarment?.frontImageUrl,
      view === 'back' ? product.backImageUrl : product.frontImageUrl,
      matchedColorCfg?.referenceImageUrl,
      fittingGarment?.frontImageUrl,
      product.frontImageUrl,
    ].filter((u): u is string => typeof u === 'string' && u.trim().length > 0);

    let garmentImageBase64: string | undefined;
    let garmentImageMimeType: string | undefined;
    let garmentImageUrl: string | undefined;

    for (const candidateUrl of garmentPhotoCandidates) {
      const localImg = await loadSafeLocalImage(candidateUrl);
      if (localImg) {
        garmentImageBase64 = localImg.base64;
        garmentImageMimeType = localImg.mimeType;
        break;
      }
      if (!garmentImageUrl && isAllowedExternalVtonUrl(candidateUrl)) {
        garmentImageUrl = candidateUrl;
      }
    }

    // Resolve optional custom uploaded artwork OR published library artwork image
    let designBase64: string | undefined;
    let designMimeType: string | undefined;
    if (
      typeof body.customDesign?.uploadedDataUrl === 'string' &&
      body.customDesign.uploadedDataUrl.startsWith('data:image/')
    ) {
      const m = body.customDesign.uploadedDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
      if (m) {
        designMimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
        designBase64 = m[2].replace(/\s+/g, '');
      }
    } else if (design?.previewImageUrl) {
      const loadedDesign = await loadSafeLocalImage(design.previewImageUrl);
      if (loadedDesign) {
        designBase64 = loadedDesign.base64;
        designMimeType = loadedDesign.mimeType;
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + retentionHours * 60 * 60 * 1000).toISOString();

    recordFittingQuotaHit(rateKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), summary.timeoutMs);

    try {
      const generated = await activeProvider.generate(
        {
          personImageBase64: personBase64,
          personImageMimeType: personMimeType,
          garmentName: product.name,
          garmentDescription: `${product.name} — ${product.composition}`,
          garmentColorName: sanitizeString(body.colorName, 60) || product.colors[0]?.name || 'Neutro',
          garmentColorHex: /^#[0-9a-fA-F]{6}$/.test(body.colorHex) ? body.colorHex : '#F3EFE7',
          garmentCategory: product.category,
          garmentSilhouette: product.silhouette,
          view,
          designTitle: design?.title,
          designImageBase64: designBase64,
          designImageMimeType: designMimeType,
          customText: sanitizeString(body.customDesign?.customText, 80) || undefined,
          placement: body.customDesign?.placement || (view === 'back' ? 'espalda' : 'pecho'),
          garmentImageUrl,
          garmentImageBase64,
          garmentImageMimeType,
        },
        controller.signal
      );

      clearTimeout(timer);
      const savedResult = await savePrivateFittingBuffer(generated.imageBuffer, generated.mimeType);

      const record: VirtualFittingSessionRecord = {
        id: `fit_${crypto.randomBytes(8).toString('hex')}`,
        ownerKeyHash: ownerHash,
        mode,
        modelId: model?.id,
        productId: product.id,
        productName: product.name,
        colorCode: sanitizeString(body.colorCode, 30) || product.defaultColorCode,
        colorName: sanitizeString(body.colorName, 60) || product.colors[0]?.name || 'Marfil Atelier',
        colorHex: /^#[0-9a-fA-F]{6}$/.test(body.colorHex) ? body.colorHex : '#F3EFE7',
        size: sanitizeString(body.size, 12) || 'M',
        view,
        designId: design?.id,
        designTitle: design?.title,
        customDesign: body.customDesign && typeof body.customDesign === 'object' ? body.customDesign : undefined,
        consentAccepted: true,
        noAiTrainingAccepted: Boolean(body.noAiTrainingAccepted),
        resultFilename: savedResult.filename,
        resultMimeType: savedResult.mimeType,
        provider: generated.provider,
        latencyMs: generated.latencyMs,
        status: 'completed',
        createdAt: now.toISOString(),
        expiresAt,
      };
      store.fittingSessions.unshift(record);
      await persistStore(store);

      res.json({
        configured: true,
        session: toSafeFittingResponse(record),
        remainingQuota: getRemainingFittingQuota(rateKey, maxPerHour),
      });
    } catch (genErr) {
      clearTimeout(timer);
      const message =
        controller.signal.aborted
          ? `La generación superó el tiempo máximo permitido (${Math.round(summary.timeoutMs / 1000)}s). Puedes volver a intentarlo.`
          : genErr instanceof Error
          ? genErr.message
          : 'La generación con IA falló. Puedes reintentar.';

      const failedRecord: VirtualFittingSessionRecord = {
        id: `fit_${crypto.randomBytes(8).toString('hex')}`,
        ownerKeyHash: ownerHash,
        mode,
        modelId: model?.id,
        productId: product.id,
        productName: product.name,
        colorCode: sanitizeString(body.colorCode, 30) || product.defaultColorCode,
        colorName: sanitizeString(body.colorName, 60) || product.colors[0]?.name || 'Marfil Atelier',
        colorHex: /^#[0-9a-fA-F]{6}$/.test(body.colorHex) ? body.colorHex : '#F3EFE7',
        size: sanitizeString(body.size, 12) || 'M',
        view,
        designId: design?.id,
        designTitle: design?.title,
        consentAccepted: true,
        noAiTrainingAccepted: Boolean(body.noAiTrainingAccepted),
        provider: activeProvider.name,
        status: 'failed',
        errorMessage: message,
        createdAt: now.toISOString(),
        expiresAt,
      };
      store.fittingSessions.unshift(failedRecord);
      await persistStore(store);

      res.status(502).json({
        configured: true,
        session: toSafeFittingResponse(failedRecord),
        error: message,
        remainingQuota: getRemainingFittingQuota(rateKey, maxPerHour),
      });
    }
  });

  app.get('/api/fitting/asset/:id/:kind', async (req, res) => {
    const id = req.params.id;
    const kind = req.params.kind;
    if (!isSafeId(id) || (kind !== 'source' && kind !== 'result')) {
      res.status(400).json({ error: 'Solicitud inválida.' });
      return;
    }
    const store = await getStore();
    const record = store.fittingSessions.find((s) => s.id === id);
    if (!record) {
      res.status(404).json({ error: 'Archivo no encontrado o expirado.' });
      return;
    }
    const ownerHash = getFittingOwnerKey(req);
    const adminSession = getSessionFromRequest(req);
    const isOwner = ownerHash && safeCompareString(ownerHash, record.ownerKeyHash);
    const isAdmin = adminSession?.role === 'admin';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'Acceso privado denegado.' });
      return;
    }

    const filename = kind === 'result' ? record.resultFilename : record.sourceFilename;
    const target = filename ? resolveInsideDir(PRIVATE_FITTING_DIR, filename) : null;
    if (!target) {
      res.status(404).json({ error: 'Imagen no disponible.' });
      return;
    }
    try {
      await fs.access(target);
      res.setHeader('Cache-Control', 'no-store, private');
      res.sendFile(target);
    } catch {
      res.status(404).json({ error: 'Imagen eliminada o no disponible.' });
    }
  });

  app.delete('/api/fitting/session/:id', async (req, res) => {
    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const ownerHash = getFittingOwnerKey(req);
    if (!ownerHash) {
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }
    const store = await getStore();
    const record = store.fittingSessions.find((s) => s.id === id);
    if (!record) {
      res.status(404).json({ error: 'Sesión no encontrada.' });
      return;
    }
    if (!safeCompareString(ownerHash, record.ownerKeyHash)) {
      res.status(403).json({ error: 'Solo puedes eliminar tus propias fotografías.' });
      return;
    }
    await deletePrivateFittingFile(record.sourceFilename);
    await deletePrivateFittingFile(record.resultFilename);
    store.fittingSessions = store.fittingSessions.filter((s) => s.id !== id);
    await persistStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/fitting/history', async (req, res) => {
    const ownerHash = getFittingOwnerKey(req);
    if (!ownerHash) {
      res.json({ ok: true, deleted: 0 });
      return;
    }
    const store = await getStore();
    const mine = store.fittingSessions.filter((s) => safeCompareString(ownerHash, s.ownerKeyHash));
    for (const s of mine) {
      await deletePrivateFittingFile(s.sourceFilename);
      await deletePrivateFittingFile(s.resultFilename);
    }
    store.fittingSessions = store.fittingSessions.filter((s) => !safeCompareString(ownerHash, s.ownerKeyHash));
    await persistStore(store);
    res.json({ ok: true, deleted: mine.length });
  });

  // Backwards-compatible alias forwarding cleanly to honest status
  app.post('/api/try-on', (_req, res) => {
    const active = resolveActiveTryOnProvider();
    if (!active) {
      res.status(503).json({
        configured: false,
        error:
          'Usa /api/fitting/generate con consentimiento explícito. El proveedor externo de IA aún no tiene credenciales configuradas (TRYON_PROVIDER / TRYON_API_KEY).',
      });
      return;
    }
    res.status(400).json({
      error: 'Usa el flujo privado /api/fitting/generate con consentimiento del usuario.',
    });
  });

  // Admin routes registered via registerAdminRoutes(app) in server/adminRoutes.ts

  // Explicit JSON 404 for unknown API routes (never fall through to SPA index.html)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta API no encontrada.' });
  });

  // Mount Vite dev middleware in dev, or serve dist in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YES boutique server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start YES server:', err);
  process.exit(1);
});
