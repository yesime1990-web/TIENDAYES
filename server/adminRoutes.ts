import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type { Express, Request } from 'express';
import {
  ALL_ADMIN_PERMISSIONS,
  type AdminPermission,
  type AdminRole,
  type AdminUserRecord,
  type Collection,
  type CustomPage,
  type DesignAsset,
  type GarmentCategory,
  type GarmentSilhouette,
  type ModelBodyType,
  type ModelLine,
  type ModelReference,
  type ModelSkinTone,
  type OrderStatus,
  type Product,
  type ProductColor,
  type Promotion,
  type SiteContentSnapshot,
  type ThemeConfig,
} from './types.ts';
import {
  createSession,
  getAdminEnvPasscode,
  getAdminEnvUsername,
  hashPassword,
  isFieldChanged,
  rejectIfNonOwnerModifiesIdentity,
  requireAdmin,
  requirePermission,
  revokeSession,
  safeCompareString,
  verifyPassword,
  type SessionRecord,
} from './auth.ts';
import {
  BACKUPS_DIR,
  PRIVATE_MASTERS_DIR,
  appendAuditLog,
  createBackupSnapshot,
  deletePrivateFittingFile,
  deletePublicMediaFile,
  findMediaUsages,
  getStore,
  isSafeId,
  isValidSafeUrl,
  listBackups,
  persistStore,
  purgeExpiredFittingSessions,
  resolveInsideDir,
  restoreBackupSnapshot,
  saveDataUrlImage,
  saveMediaDataUrl,
} from './store.ts';
import { getTryOnConfigSummary, resolveActiveTryOnProvider } from './tryOnProviders.ts';
import { isPromotionCurrentlyActive } from './promotions.ts';

function sanitizeString(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function getSessionActor(req: Request): { actor: string; actorRole: string } {
  const s = (req as Request & { session?: SessionRecord }).session;
  return {
    actor: s?.username || s?.email || 'admin',
    actorRole: s?.adminRole || 'owner',
  };
}

function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : fallback;
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

function computeSalesSeries(orders: Array<{ createdAt: string; totalCop: number; paymentStatus: string; status: string }>) {
  const validOrders = orders.filter((o) => o.status !== 'cancelado');
  const now = new Date();

  const daily: Array<{ label: string; totalCop: number; count: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const matching = validOrders.filter((o) => o.createdAt.slice(0, 10) === key);
    daily.push({
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      totalCop: matching.reduce((s, o) => s + o.totalCop, 0),
      count: matching.length,
    });
  }

  const weekly: Array<{ label: string; totalCop: number; count: number }> = [];
  for (let w = 7; w >= 0; w--) {
    const end = new Date(now);
    end.setDate(end.getDate() - w * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    const matching = validOrders.filter((o) => {
      const t = new Date(o.createdAt).getTime();
      return t >= start.getTime() && t <= end.getTime();
    });
    weekly.push({
      label: `Sem -${w}`,
      totalCop: matching.reduce((s, o) => s + o.totalCop, 0),
      count: matching.length,
    });
  }
  weekly[weekly.length - 1].label = 'Actual';

  const monthly: Array<{ label: string; totalCop: number; count: number }> = [];
  const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  for (let m = 5; m >= 0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const matching = validOrders.filter((o) => o.createdAt.slice(0, 7) === key);
    monthly.push({
      label: `${monthNames[d.getMonth()]}`,
      totalCop: matching.reduce((s, o) => s + o.totalCop, 0),
      count: matching.length,
    });
  }

  return { daily, weekly, monthly };
}

function getIntegrationStatus(store: Awaited<ReturnType<typeof getStore>>) {
  const tryOnSummary = getTryOnConfigSummary();
  return {
    tryOnAiConfigured: tryOnSummary.configured,
    activeTryOnProvider: tryOnSummary.activeProvider,
    wompiConfigured: Boolean(process.env.WOMPI_PUBLIC_KEY && process.env.WOMPI_INTEGRITY_SECRET),
    mercadopagoConfigured: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN),
    bankTransferConfigured: Boolean(process.env.BANK_TRANSFER_INFO || process.env.YES_BANK_TRANSFER_ACCOUNT),
    emailConfigured: Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST),
    tryOnEnabled: store.tryOnSettings.enabled,
  };
}

export function registerAdminRoutes(app: Express): void {
  // === 1. ADMIN AUTH, FIRST-RUN CLAIM, PASSWORD RESET, SESSION ===
  app.get('/api/admin/status', async (_req, res) => {
    const store = await getStore();
    const envPasscode = getAdminEnvPasscode();
    const hasOwner = Boolean(store.adminCredential) || store.adminUsers.some((u) => u.role === 'owner' && u.active);
    res.json({
      envPasscodeConfigured: envPasscode.length > 0,
      claimed: hasOwner,
      requiresSetup: envPasscode.length === 0 && !hasOwner,
    });
  });

  app.post('/api/admin/claim', async (req, res) => {
    const envPasscode = getAdminEnvPasscode();
    if (envPasscode.length > 0) {
      res.status(403).json({
        error: 'El acceso administrativo está gestionado por la variable ADMIN_PASSCODE del servidor.',
      });
      return;
    }
    const store = await getStore();
    if (store.adminCredential || store.adminUsers.some((u) => u.role === 'owner')) {
      res.status(409).json({
        error: 'La cuenta principal ya fue configurada. Inicia sesión con tus credenciales.',
      });
      return;
    }
    const username = sanitizeString(req.body?.username, 60);
    const email = sanitizeString(req.body?.email, 120).toLowerCase();
    const password = String(req.body?.password || '');

    if (!username || username.length < 3) {
      res.status(400).json({ error: 'Define un usuario administrador de al menos 3 caracteres.' });
      return;
    }
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido del propietario.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'La contraseña inicial debe tener al menos 8 caracteres.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    store.adminCredential = { username, email, passwordHash: hash, salt, claimedAt: now };

    const ownerUser: AdminUserRecord = {
      id: `adm-owner-${crypto.randomBytes(4).toString('hex')}`,
      username,
      name: 'Administrador Principal YES',
      email,
      role: 'owner',
      permissions: [...ALL_ADMIN_PERMISSIONS],
      passwordHash: hash,
      salt,
      active: true,
      createdAt: now,
      lastLoginAt: now,
    };
    store.adminUsers.push(ownerUser);
    appendAuditLog(store, {
      actor: username,
      actorRole: 'owner',
      module: 'Seguridad',
      action: 'claim_owner',
      summary: `Cuenta principal reclamada (${username} / ${email})`,
    });
    await persistStore(store);

    const session = createSession({
      userId: ownerUser.id,
      username: ownerUser.username,
      email: ownerUser.email,
      name: ownerUser.name,
      role: 'admin',
      adminRole: 'owner',
      permissions: [...ALL_ADMIN_PERMISSIONS],
    });
    res.status(201).json({
      token: session.token,
      admin: {
        id: ownerUser.id,
        username: ownerUser.username,
        email: ownerUser.email,
        name: ownerUser.name,
        role: 'owner',
        permissions: ownerUser.permissions,
      },
    });
  });

  app.post('/api/admin/login', async (req, res) => {
    const store = await getStore();
    const envPasscode = getAdminEnvPasscode();
    const envUsername = getAdminEnvUsername();
    const identifier = sanitizeString(req.body?.identifier || req.body?.email || req.body?.username, 120);
    const password = String(req.body?.password || '');

    if (!password) {
      res.status(400).json({ error: 'Ingresa tu contraseña administrativa.' });
      return;
    }

    // 1. Env override passcode (owner emergency / secret-managed access)
    if (envPasscode.length > 0 && safeCompareString(password, envPasscode)) {
      if (!envUsername || !identifier || safeCompareString(identifier.toLowerCase(), envUsername.toLowerCase())) {
        const session = createSession({
          userId: 'admin-env',
          username: envUsername || 'admin',
          email: envUsername || 'admin@yesatelier.co',
          name: 'Administrador Principal',
          role: 'admin',
          adminRole: 'owner',
          permissions: [...ALL_ADMIN_PERMISSIONS],
        });
        appendAuditLog(store, {
          actor: envUsername || 'admin-env',
          actorRole: 'owner',
          module: 'Seguridad',
          action: 'login',
          summary: 'Inicio de sesión mediante ADMIN_PASSCODE',
        });
        await persistStore(store);
        res.json({
          token: session.token,
          admin: {
            id: 'admin-env',
            username: envUsername || 'admin',
            email: envUsername || 'admin@yesatelier.co',
            name: 'Administrador Principal',
            role: 'owner',
            permissions: [...ALL_ADMIN_PERMISSIONS],
          },
        });
        return;
      }
    }

    // 2. Database admin users (username or email, case-insensitive)
    const idLower = identifier.toLowerCase();
    const matchedUser = store.adminUsers.find(
      (u) =>
        u.active &&
        (u.username.toLowerCase() === idLower || u.email.toLowerCase() === idLower)
    );
    if (matchedUser && verifyPassword(password, matchedUser.passwordHash, matchedUser.salt)) {
      matchedUser.lastLoginAt = new Date().toISOString();
      appendAuditLog(store, {
        actor: matchedUser.username,
        actorRole: matchedUser.role,
        module: 'Seguridad',
        action: 'login',
        summary: `Inicio de sesión (${matchedUser.role})`,
      });
      await persistStore(store);
      const session = createSession({
        userId: matchedUser.id,
        username: matchedUser.username,
        email: matchedUser.email,
        name: matchedUser.name,
        role: 'admin',
        adminRole: matchedUser.role,
        permissions: matchedUser.permissions,
      });
      res.json({
        token: session.token,
        admin: {
          id: matchedUser.id,
          username: matchedUser.username,
          email: matchedUser.email,
          name: matchedUser.name,
          role: matchedUser.role,
          permissions: matchedUser.permissions,
        },
      });
      return;
    }

    // 3. Legacy adminCredential fallback (from Turn 1 before adminUsers array)
    if (
      store.adminCredential &&
      (!idLower ||
        store.adminCredential.email?.toLowerCase() === idLower ||
        store.adminCredential.username?.toLowerCase() === idLower) &&
      verifyPassword(password, store.adminCredential.passwordHash, store.adminCredential.salt)
    ) {
      const migrated: AdminUserRecord = {
        id: `adm-owner-${crypto.randomBytes(4).toString('hex')}`,
        username: store.adminCredential.username || store.adminCredential.email?.split('@')[0] || 'admin',
        name: 'Administrador Principal YES',
        email: store.adminCredential.email || 'admin@yesatelier.co',
        role: 'owner',
        permissions: [...ALL_ADMIN_PERMISSIONS],
        passwordHash: store.adminCredential.passwordHash,
        salt: store.adminCredential.salt,
        active: true,
        createdAt: store.adminCredential.claimedAt,
        lastLoginAt: new Date().toISOString(),
      };
      if (!store.adminUsers.some((u) => u.email === migrated.email)) {
        store.adminUsers.push(migrated);
      }
      await persistStore(store);
      const session = createSession({
        userId: migrated.id,
        username: migrated.username,
        email: migrated.email,
        name: migrated.name,
        role: 'admin',
        adminRole: 'owner',
        permissions: [...ALL_ADMIN_PERMISSIONS],
      });
      res.json({
        token: session.token,
        admin: {
          id: migrated.id,
          username: migrated.username,
          email: migrated.email,
          name: migrated.name,
          role: 'owner',
          permissions: migrated.permissions,
        },
      });
      return;
    }

    res.status(401).json({ error: 'Usuario, correo o contraseña incorrectos.' });
  });

  app.post('/api/admin/logout', requireAdmin, async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Seguridad',
      action: 'logout',
      summary: 'Cierre de sesión administrativo',
    });
    await persistStore(store);
    revokeSession(req);
    res.json({ ok: true });
  });

  app.post('/api/admin/password-reset/request', async (req, res) => {
    const identifier = sanitizeString(req.body?.identifier, 120);
    if (!identifier) {
      res.status(400).json({ error: 'Ingresa tu usuario o correo electrónico.' });
      return;
    }
    const store = await getStore();
    const rawToken = crypto.randomBytes(20).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = Date.now();
    // Store hashed reset request server-side only (never expose token in response)
    store.passwordResets.unshift({
      id: `rst_${crypto.randomBytes(5).toString('hex')}`,
      identifier: identifier.toLowerCase(),
      tokenHash,
      status: 'pending',
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 1000 * 60 * 30).toISOString(),
    });
    if (store.passwordResets.length > 50) store.passwordResets = store.passwordResets.slice(0, 50);
    appendAuditLog(store, {
      actor: identifier,
      actorRole: 'unknown',
      module: 'Seguridad',
      action: 'password_reset_request',
      summary: `Solicitud de recuperación de contraseña registrada para ${identifier}`,
    });
    await persistStore(store);
    const emailReady = Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST);
    res.json({
      ok: true,
      emailConfigured: emailReady,
      message: emailReady
        ? 'Si la cuenta existe, enviamos las instrucciones de recuperación al correo registrado.'
        : 'Solicitud registrada en el historial de seguridad. Como el servidor de correo (SMTP/Resend) no está configurado aún, puedes restablecer el acceso configurando ADMIN_PASSCODE en Secrets o pidiendo al propietario actualizar tu clave en Usuarios y permisos.',
    });
  });

  // === 2. FULL ADMIN OVERVIEW & DASHBOARD ===
  app.get('/api/admin/overview', requireAdmin, async (req, res) => {
    const store = await getStore();
    const session = (req as Request & { session?: SessionRecord }).session;
    const confirmedOrders = store.orders.filter(
      (o) => o.paymentStatus === 'confirmado' || o.status === 'entregado'
    );
    const pendingOrders = store.orders.filter(
      (o) => o.status === 'pendiente_pago' || o.paymentStatus !== 'confirmado'
    );

    // Top-selling products from real orders
    const productSales = new Map<string, { name: string; sku: string; qty: number; revenueCop: number }>();
    for (const ord of store.orders) {
      if (ord.status === 'cancelado') continue;
      for (const it of ord.items) {
        const cur = productSales.get(it.productId) || {
          name: it.name,
          sku: it.sku,
          qty: 0,
          revenueCop: 0,
        };
        cur.qty += it.quantity;
        cur.revenueCop += it.unitPriceCop * it.quantity;
        productSales.set(it.productId, cur);
      }
    }
    const topProducts = Array.from(productSales.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6);

    const activePromotionsCount = store.promotions.filter((p) => isPromotionCurrentlyActive(p)).length;
    const outOfStockCount = store.products.filter((p) => p.stock <= 0 || !p.available).length;
    const lowStockThreshold = Math.max(1, Number(store.notificationSettings?.lowStockThreshold) || 5);
    const lowStockCount = store.products.filter((p) => p.stock > 0 && p.stock <= lowStockThreshold).length;
    const topCollections = [...store.collections]
      .sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0))
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        viewCount: c.viewCount || 0,
        productsCount: store.products.filter((p) => p.collectionId === c.id).length,
      }));
    const backups = await listBackups();

    res.json({
      admin: {
        id: session?.userId,
        username: session?.username || 'admin',
        email: session?.email,
        name: session?.name,
        role: session?.adminRole || 'owner',
        permissions: session?.permissions || [...ALL_ADMIN_PERMISSIONS],
      },
      stats: {
        productsCount: store.products.length,
        publishedProductsCount: store.products.filter((p) => p.available).length,
        outOfStockCount,
        lowStockCount,
        lowStockThreshold,
        collectionsCount: store.collections.length,
        activeCollectionsCount: store.collections.filter((c) => c.active).length,
        designsCount: store.designs.length,
        modelsCount: store.models.length,
        activePromotionsCount,
        ordersCount: store.orders.length,
        pendingOrdersCount: pendingOrders.length,
        customersCount: store.users.filter((u) => u.role === 'customer').length,
        newsletterCount: store.newsletter.length,
        confirmedRevenueCop: confirmedOrders.reduce((s, o) => s + o.totalCop, 0),
        totalSalesCop: store.orders.filter((o) => o.status !== 'cancelado').reduce((s, o) => s + o.totalCop, 0),
        pendingRevenueCop: pendingOrders.reduce((s, o) => s + o.totalCop, 0),
      },
      salesSeries: computeSalesSeries(store.orders),
      topProducts,
      topCollections,
      collections: [...store.collections].sort((a, b) => a.sortOrder - b.sortOrder),
      products: store.products,
      designs: [...store.designs].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999)),
      fittingDesignPublishState: {
        draftEnabledIds: [...(store.draftFitting?.enabledDesignIds || [])],
        publishedEnabledIds: [...(store.publishedFitting?.enabledDesignIds || [])],
        activeGarmentsCount: (store.publishedFitting?.garments || []).filter((g) => g.active).length,
      },
      models: store.models,
      orders: store.orders,
      customers: store.users
        .filter((u) => u.role === 'customer')
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          city: u.city,
          active: u.active !== false,
          notes: u.notes || '',
          createdAt: u.createdAt,
          ordersCount: store.orders.filter((o) => o.userId === u.id || o.customerEmail === u.email).length,
          totalSpentCop: store.orders
            .filter((o) => (o.userId === u.id || o.customerEmail === u.email) && o.status !== 'cancelado')
            .reduce((s, o) => s + o.totalCop, 0),
        })),
      newsletter: store.newsletter,
      draftSite: store.draftSite,
      publishedSite: store.publishedSite,
      publishedAt: store.publishedAt,
      savedThemes: store.savedThemes,
      siteVersions: store.siteVersions.map((v) => ({
        id: v.id,
        label: v.label,
        actor: v.actor,
        createdAt: v.createdAt,
      })),
      pages: store.pages,
      promotions: store.promotions,
      mediaLibrary: store.mediaLibrary.map((m) => ({
        ...m,
        usageCount: findMediaUsages(store, m.url).length,
      })),
      tryOnSettings: store.tryOnSettings,
      tryOnConfig: getTryOnConfigSummary(),
      fittingSessions: store.fittingSessions.slice(0, 40).map((s) => ({
        id: s.id,
        mode: s.mode,
        productName: s.productName,
        status: s.status,
        provider: s.provider,
        latencyMs: s.latencyMs,
        errorMessage: s.errorMessage,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
      adminUsers: store.adminUsers.map((u) => ({
        id: u.id,
        username: u.username,
        name: u.name,
        email: u.email,
        role: u.role,
        permissions: u.permissions,
        active: u.active,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
      })),
      auditLogs: store.auditLogs.slice(0, 120),
      backups,
      integrations: getIntegrationStatus(store),
    });
  });

  // === 3. VISUAL SITE EDITOR (DRAFT / PUBLISH / THEMES / VERSIONS) ===
  app.put('/api/admin/site/draft', requirePermission('appearance'), async (req, res) => {
    try {
      const store = await getStore();
      const body = req.body || {};
      const nextDraft: SiteContentSnapshot = JSON.parse(JSON.stringify(store.draftSite));

      if (body.theme && typeof body.theme === 'object') {
        const t = body.theme;
        nextDraft.theme = {
          ...nextDraft.theme,
          name: sanitizeString(t.name, 60) || nextDraft.theme.name,
          preset: ['galeria_marfil', 'obsidiana', 'arena_caribe', 'mineral_urbano'].includes(t.preset)
            ? t.preset
            : nextDraft.theme.preset,
          bgColor: safeHex(t.bgColor, nextDraft.theme.bgColor),
          surfaceColor: safeHex(t.surfaceColor, nextDraft.theme.surfaceColor),
          inkColor: safeHex(t.inkColor, nextDraft.theme.inkColor),
          mutedInkColor: safeHex(t.mutedInkColor, nextDraft.theme.mutedInkColor),
          accentColor: safeHex(t.accentColor, nextDraft.theme.accentColor),
          buttonBgColor: safeHex(t.buttonBgColor, nextDraft.theme.buttonBgColor),
          buttonTextColor: safeHex(t.buttonTextColor, nextDraft.theme.buttonTextColor),
          borderColor: safeHex(t.borderColor, nextDraft.theme.borderColor),
          headingFont: ['Cormorant Garamond', 'Playfair Display', 'Manrope'].includes(t.headingFont)
            ? t.headingFont
            : nextDraft.theme.headingFont,
          bodyFont: ['Manrope', 'Inter', 'IBM Plex Mono'].includes(t.bodyFont)
            ? t.bodyFont
            : nextDraft.theme.bodyFont,
          titleScale: ['compact', 'normal', 'editorial'].includes(t.titleScale)
            ? t.titleScale
            : nextDraft.theme.titleScale,
          buttonStyle: ['sharp', 'soft', 'rounded'].includes(t.buttonStyle)
            ? t.buttonStyle
            : nextDraft.theme.buttonStyle,
          spacingDensity: ['compact', 'balanced', 'airy'].includes(t.spacingDensity)
            ? t.spacingDensity
            : nextDraft.theme.spacingDensity,
          logoDarkUrl: isValidSafeUrl(t.logoDarkUrl) ? sanitizeString(t.logoDarkUrl, 400) || nextDraft.theme.logoDarkUrl : nextDraft.theme.logoDarkUrl,
          logoLightUrl: isValidSafeUrl(t.logoLightUrl) ? sanitizeString(t.logoLightUrl, 400) || nextDraft.theme.logoLightUrl : nextDraft.theme.logoLightUrl,
          faviconUrl:
            typeof t.faviconUrl === 'string' && isValidSafeUrl(t.faviconUrl)
              ? sanitizeString(t.faviconUrl, 400)
              : nextDraft.theme.faviconUrl,
        };
      }

      if (body.hero && typeof body.hero === 'object') {
        const h = body.hero;
        const heroIdentityChanged = isFieldChanged(h.description, nextDraft.hero.description);
        if (rejectIfNonOwnerModifiesIdentity(req, res, heroIdentityChanged)) return;
        nextDraft.hero = {
          ...nextDraft.hero,
          layout: ['diptych', 'full_bleed', 'editorial_center'].includes(h.layout) ? h.layout : nextDraft.hero.layout,
          eyebrow: sanitizeString(h.eyebrow, 120),
          titleLine1: sanitizeString(h.titleLine1, 80),
          titleLine2: sanitizeString(h.titleLine2, 100),
          description: sanitizeString(h.description, 400),
          primaryCtaLabel: sanitizeString(h.primaryCtaLabel, 60),
          primaryCtaTarget: sanitizeString(h.primaryCtaTarget, 120),
          secondaryCtaLabel: sanitizeString(h.secondaryCtaLabel, 60),
          secondaryCtaTarget: sanitizeString(h.secondaryCtaTarget, 120),
          tertiaryLabel: sanitizeString(h.tertiaryLabel, 60),
          tertiaryTarget: sanitizeString(h.tertiaryTarget, 120),
          footerCaption: sanitizeString(h.footerCaption, 140),
          textPosition: h.textPosition === 'center' ? 'center' : 'left',
          overlayOpacity: Math.max(0, Math.min(85, Number(h.overlayOpacity ?? nextDraft.hero.overlayOpacity))),
          leftImageUrl: isValidSafeUrl(h.leftImageUrl) ? sanitizeString(h.leftImageUrl, 400) : nextDraft.hero.leftImageUrl,
          leftImageLabel: sanitizeString(h.leftImageLabel, 60),
          leftImageTitle: sanitizeString(h.leftImageTitle, 60),
          rightImageUrl: isValidSafeUrl(h.rightImageUrl) ? sanitizeString(h.rightImageUrl, 400) : nextDraft.hero.rightImageUrl,
          rightImageLabel: sanitizeString(h.rightImageLabel, 60),
          rightImageTitle: sanitizeString(h.rightImageTitle, 60),
          mobileImageUrl: isValidSafeUrl(h.mobileImageUrl) ? sanitizeString(h.mobileImageUrl, 400) : '',
          videoUrl: isValidSafeUrl(h.videoUrl) ? sanitizeString(h.videoUrl, 400) : '',
          promoTag: sanitizeString(h.promoTag, 50),
        };
      }

      if (Array.isArray(body.sections)) {
        nextDraft.sections = body.sections.slice(0, 30).map((s: Record<string, unknown>, idx: number) => ({
          id: isSafeId(String(s.id || '')) ? String(s.id) : `sec-${Date.now()}-${idx}`,
          type: String(s.type || 'promo_banner') as SiteContentSnapshot['sections'][number]['type'],
          label: sanitizeString(s.label, 80) || 'Sección',
          visible: Boolean(s.visible),
          eyebrow: sanitizeString(s.eyebrow, 80),
          title: sanitizeString(s.title, 160),
          subtitle: sanitizeString(s.subtitle, 400),
          imageUrl: isValidSafeUrl(s.imageUrl as string) ? sanitizeString(s.imageUrl, 400) : '',
          videoUrl: isValidSafeUrl(s.videoUrl as string) ? sanitizeString(s.videoUrl, 400) : '',
          ctaLabel: sanitizeString(s.ctaLabel, 60),
          ctaTarget: sanitizeString(s.ctaTarget, 120),
          bgColor: s.bgColor ? safeHex(s.bgColor, '#F4F1EC') : undefined,
          textColor: s.textColor ? safeHex(s.textColor, '#0E0E0D') : undefined,
          items: Array.isArray(s.items)
            ? s.items.slice(0, 12).map((it: Record<string, unknown>) => ({
                title: sanitizeString(it.title, 100),
                subtitle: sanitizeString(it.subtitle, 240),
                imageUrl: isValidSafeUrl(it.imageUrl as string) ? sanitizeString(it.imageUrl, 400) : '',
              }))
            : undefined,
        }));
      }

      if (Array.isArray(body.navLinks)) {
        nextDraft.navLinks = body.navLinks.slice(0, 12).map((l: Record<string, unknown>, idx: number) => ({
          id: isSafeId(String(l.id || '')) ? String(l.id) : `nav-${idx}`,
          label: sanitizeString(l.label, 40) || 'Enlace',
          target: sanitizeString(l.target, 160) || 'inicio',
          visible: Boolean(l.visible),
          external: Boolean(l.external),
        }));
      }

      if (body.footer && typeof body.footer === 'object') {
        const f = body.footer;
        nextDraft.footer = {
          aboutText: sanitizeString(f.aboutText, 400),
          shippingLines: Array.isArray(f.shippingLines)
            ? f.shippingLines.slice(0, 10).map((x: unknown) => sanitizeString(x, 160)).filter(Boolean)
            : nextDraft.footer.shippingLines,
          legalTitle: sanitizeString(f.legalTitle, 80),
          legalText: sanitizeString(f.legalText, 300),
          legalSubtext: sanitizeString(f.legalSubtext, 300),
          copyrightText: sanitizeString(f.copyrightText, 160),
        };
      }

      if (body.seo && typeof body.seo === 'object') {
        const s = body.seo;
        nextDraft.seo = {
          title: sanitizeString(s.title, 160),
          description: sanitizeString(s.description, 320),
          keywords: sanitizeString(s.keywords, 320),
          ogImageUrl: isValidSafeUrl(s.ogImageUrl) ? sanitizeString(s.ogImageUrl, 400) : '',
          canonicalUrl: isValidSafeUrl(s.canonicalUrl) ? sanitizeString(s.canonicalUrl, 300) : '',
          robotsIndex: s.robotsIndex !== false,
          googleAnalyticsId: sanitizeString(s.googleAnalyticsId, 60),
          metaPixelId: sanitizeString(s.metaPixelId, 60),
        };
      }

      if (body.general && typeof body.general === 'object') {
        const g = body.general;
        nextDraft.general = {
          ...nextDraft.general,
          businessName: sanitizeString(g.businessName, 80) || 'YES',
          slogan: sanitizeString(g.slogan, 100) || 'WANT IT, OWN IT.',
          currency: 'COP',
          country: sanitizeString(g.country, 60) || 'Colombia',
          taxRatePercent: Math.max(0, Math.min(30, Number(g.taxRatePercent || 0))),
          shippingStandardCop: Math.max(0, Math.round(Number(g.shippingStandardCop || 0))),
          freeShippingThresholdCop: Math.max(0, Math.round(Number(g.freeShippingThresholdCop || 0))),
          coverageZones: sanitizeString(g.coverageZones, 300),
          contactEmail: sanitizeString(g.contactEmail, 120),
          whatsapp: sanitizeString(g.whatsapp, 40),
          instagramUrl: isValidSafeUrl(g.instagramUrl) ? sanitizeString(g.instagramUrl, 300) : '',
          tiktokUrl: isValidSafeUrl(g.tiktokUrl) ? sanitizeString(g.tiktokUrl, 300) : '',
          domain: sanitizeString(g.domain, 160),
          wompiEnabled: g.wompiEnabled !== false,
          mercadopagoEnabled: g.mercadopagoEnabled !== false,
          transferEnabled: g.transferEnabled !== false,
        };
      }

      store.draftSite = nextDraft;
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Editor Visual',
        action: 'save_draft',
        summary: 'Borrador de apariencia/contenido guardado',
      });
      await persistStore(store);
      res.json({ draftSite: store.draftSite });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo guardar el borrador.' });
    }
  });

  app.post('/api/admin/site/publish', requirePermission('appearance'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getSessionActor(req);
    const label = sanitizeString(req.body?.label, 80) || `Versión publicada ${new Date().toLocaleString('es-CO')}`;

    // Save previous published version for rollback
    store.siteVersions.unshift({
      id: `ver_${crypto.randomBytes(4).toString('hex')}`,
      label,
      actor,
      createdAt: new Date().toISOString(),
      snapshot: JSON.parse(JSON.stringify(store.publishedSite)),
    });
    if (store.siteVersions.length > 20) {
      store.siteVersions = store.siteVersions.slice(0, 20);
    }

    store.publishedSite = JSON.parse(JSON.stringify(store.draftSite));
    store.publishedAt = new Date().toISOString();
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Editor Visual',
      action: 'publish_site',
      summary: `Cambios publicados en la tienda pública (${label})`,
    });
    await persistStore(store);
    res.json({ publishedSite: store.publishedSite, publishedAt: store.publishedAt });
  });

  app.post('/api/admin/site/rollback/:versionId', requirePermission('appearance'), async (req, res) => {
    const store = await getStore();
    const ver = store.siteVersions.find((v) => v.id === req.params.versionId);
    if (!ver) {
      res.status(404).json({ error: 'Versión no encontrada.' });
      return;
    }
    store.draftSite = JSON.parse(JSON.stringify(ver.snapshot));
    store.publishedSite = JSON.parse(JSON.stringify(ver.snapshot));
    store.publishedAt = new Date().toISOString();
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Editor Visual',
      action: 'rollback',
      summary: `Sitio restaurado a versión: ${ver.label}`,
    });
    await persistStore(store);
    res.json({ draftSite: store.draftSite, publishedSite: store.publishedSite, publishedAt: store.publishedAt });
  });

  app.post('/api/admin/themes', requirePermission('appearance'), async (req, res) => {
    const store = await getStore();
    const t = req.body as Partial<ThemeConfig>;
    const name = sanitizeString(t.name, 60);
    if (!name) {
      res.status(400).json({ error: 'El nombre del tema es obligatorio.' });
      return;
    }
    const theme: ThemeConfig = {
      ...store.draftSite.theme,
      ...t,
      id: `theme-${crypto.randomBytes(4).toString('hex')}`,
      name,
    };
    store.savedThemes.push(theme);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Apariencia', action: 'save_theme', summary: `Tema guardado: ${name}` });
    await persistStore(store);
    res.status(201).json({ theme, savedThemes: store.savedThemes });
  });

  // === 3B. PERSISTENT PHYSICAL IMAGE UPLOAD (JPG, JPEG, PNG, WEBP) ===
  app.post('/api/admin/upload-image', requireAdmin, async (req, res) => {
    try {
      const session = (req as Request & { session?: SessionRecord }).session;
      const perms = session?.permissions || [];
      const isOwner = session?.adminRole === 'owner';
      const allowedUploadPerms: AdminPermission[] = ['products', 'collections', 'designs', 'models', 'media', 'appearance', 'hero', 'tryon'];
      if (!isOwner && !allowedUploadPerms.some((p) => perms.includes(p))) {
        res.status(403).json({ error: 'No tienes permiso para subir fotografías.' });
        return;
      }
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const folder = sanitizeString(req.body?.folder, 40) || 'Catálogo';
      const originalName = sanitizeString(req.body?.originalName, 120) || 'imagen';
      if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dataUrl)) {
        res.status(400).json({ error: 'Formato inválido. Solo se permiten imágenes JPG, JPEG, PNG o WEBP.' });
        return;
      }
      const saved = await saveDataUrlImage(dataUrl, 'public');
      const store = await getStore();
      store.mediaLibrary.unshift({
        id: `med_${crypto.randomBytes(5).toString('hex')}`,
        filename: saved.filename,
        originalName,
        url: saved.url,
        folder,
        type: 'image',
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        createdAt: new Date().toISOString(),
      });
      await persistStore(store);
      res.status(201).json({
        url: saved.url,
        filename: saved.filename,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
      });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo almacenar la fotografía.' });
    }
  });

  // === 4. COLLECTIONS (FULL CRUD + DRAG REORDER) ===
  app.post('/api/admin/collections', requirePermission('collections'), async (req, res) => {
    try {
      const store = await getStore();
      const body = req.body || {};
      const name = sanitizeString(body.name, 80);
      if (!name) {
        res.status(400).json({ error: 'El nombre de la colección es obligatorio.' });
        return;
      }
      let coverImage = sanitizeString(body.coverImage, 400);
      let uploadedNewCover = false;
      if (typeof body.coverDataUrl === 'string' && body.coverDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(body.coverDataUrl, 'public');
        coverImage = saved.url;
        uploadedNewCover = true;
        store.mediaLibrary.unshift({
          id: `med_${crypto.randomBytes(5).toString('hex')}`,
          filename: saved.filename,
          originalName: `Portada ${name}`,
          url: saved.url,
          folder: 'Colecciones',
          type: 'image',
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          createdAt: new Date().toISOString(),
        });
      }
      let bannerUrl = sanitizeString(body.bannerUrl, 400);
      if (typeof body.bannerDataUrl === 'string' && body.bannerDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(body.bannerDataUrl, 'public');
        bannerUrl = saved.url;
      }
      const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const hasUploadedUrl = uploadedNewCover || (coverImage.startsWith('/api/media/') && isValidSafeUrl(coverImage));
      const col: Collection = {
        id: `col-${crypto.randomBytes(4).toString('hex')}`,
        slug: slug || `col-${Date.now()}`,
        name: name.toUpperCase(),
        subtitle: sanitizeString(body.subtitle, 80) || 'Colección YES',
        description: sanitizeString(body.description, 400),
        coverImage: isValidSafeUrl(coverImage) && coverImage ? coverImage : '/assets/aistudio/Gemini_Generated_Image_ta9l6nta9l6nta9l_220a8877.jpeg',
        bannerUrl: isValidSafeUrl(bannerUrl) && bannerUrl ? bannerUrl : undefined,
        secondaryImages: Array.isArray(body.secondaryImages)
          ? body.secondaryImages.filter((u: unknown) => typeof u === 'string' && isValidSafeUrl(u)).slice(0, 8)
          : [],
        category: sanitizeString(body.category, 60) || 'Editorial',
        launchDate: sanitizeString(body.launchDate, 20) || undefined,
        isLimited: Boolean(body.isLimited),
        artworkKey: sanitizeString(body.artworkKey, 60) || undefined,
        coverFocal: hasUploadedUrl
          ? 'photo'
          : body.coverFocal === 'male' || body.coverFocal === 'female' || body.coverFocal === 'photo'
          ? body.coverFocal
          : 'artwork',
        designIds: Array.isArray(body.designIds) ? body.designIds : [],
        active: body.active !== false,
        sortOrder: store.collections.length + 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.collections.push(col);
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Colecciones', action: 'create', summary: `Colección creada: ${col.name}` });
      await persistStore(store);
      res.status(201).json({ collection: col });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al crear colección.' });
    }
  });

  app.put('/api/admin/collections/reorder', requirePermission('collections'), async (req, res) => {
    const store = await getStore();
    const orderedIds = Array.isArray(req.body?.orderedIds) ? (req.body.orderedIds as string[]) : [];
    orderedIds.forEach((id, idx) => {
      const col = store.collections.find((c) => c.id === id);
      if (col) col.sortOrder = idx + 1;
    });
    store.collections.sort((a, b) => a.sortOrder - b.sortOrder);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Colecciones', action: 'reorder', summary: 'Orden de colecciones actualizado' });
    await persistStore(store);
    res.json({ collections: store.collections });
  });

  app.put('/api/admin/collections/:id', requirePermission('collections'), async (req, res) => {
    try {
      const store = await getStore();
      const col = store.collections.find((c) => c.id === req.params.id);
      if (!col) {
        res.status(404).json({ error: 'Colección no encontrada.' });
        return;
      }
      const b = req.body || {};
      const identityChanged =
        (Boolean(b.name) && isFieldChanged(b.name, col.name, { uppercase: true })) ||
        (b.description !== undefined && isFieldChanged(b.description, col.description));
      if (rejectIfNonOwnerModifiesIdentity(req, res, identityChanged)) return;
      if (typeof b.name === 'string' && b.name.trim()) col.name = sanitizeString(b.name, 80).toUpperCase();
      if (b.subtitle !== undefined) col.subtitle = sanitizeString(b.subtitle, 80);
      if (b.description !== undefined) col.description = sanitizeString(b.description, 400);
      if (b.category !== undefined) col.category = sanitizeString(b.category, 60);
      if (b.launchDate !== undefined) col.launchDate = sanitizeString(b.launchDate, 20) || undefined;
      if (typeof b.isLimited === 'boolean') col.isLimited = b.isLimited;
      if (typeof b.active === 'boolean') col.active = b.active;
      if (typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder)) col.sortOrder = Math.max(1, Math.floor(b.sortOrder));
      if (b.coverFocal === 'male' || b.coverFocal === 'female' || b.coverFocal === 'artwork' || b.coverFocal === 'photo') {
        col.coverFocal = b.coverFocal;
      }
      if (b.removeCoverImage === true) {
        col.coverImage = '';
        if (col.artworkKey) {
          col.coverFocal = 'artwork';
        }
      } else if (typeof b.coverDataUrl === 'string' && b.coverDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(b.coverDataUrl, 'public');
        col.coverImage = saved.url;
        col.coverFocal = 'photo';
        store.mediaLibrary.unshift({
          id: `med_${crypto.randomBytes(5).toString('hex')}`,
          filename: saved.filename,
          originalName: `Portada ${col.name}`,
          url: saved.url,
          folder: 'Colecciones',
          type: 'image',
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          createdAt: new Date().toISOString(),
        });
      } else if (typeof b.coverImage === 'string') {
        const trimmedCover = b.coverImage.trim();
        if (!trimmedCover) {
          col.coverImage = '';
          if (col.artworkKey) col.coverFocal = 'artwork';
        } else if (isValidSafeUrl(trimmedCover)) {
          const changed = trimmedCover !== col.coverImage;
          col.coverImage = trimmedCover;
          if (changed || trimmedCover.startsWith('/api/media/')) {
            col.coverFocal = 'photo';
          }
        }
      }
      if (b.removeBannerImage === true) {
        col.bannerUrl = undefined;
      } else if (typeof b.bannerDataUrl === 'string' && b.bannerDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(b.bannerDataUrl, 'public');
        col.bannerUrl = saved.url;
      } else if (typeof b.bannerUrl === 'string') {
        const trimmedBanner = b.bannerUrl.trim();
        col.bannerUrl = trimmedBanner && isValidSafeUrl(trimmedBanner) ? trimmedBanner : undefined;
      }
      col.updatedAt = new Date().toISOString();
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Colecciones', action: 'update', summary: `Colección actualizada: ${col.name}` });
      await persistStore(store);
      res.json({ collection: col });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al actualizar colección.' });
    }
  });

  app.delete('/api/admin/collections/:id', requirePermission('collections'), async (req, res) => {
    const store = await getStore();
    const target = store.collections.find((c) => c.id === req.params.id);
    store.collections = store.collections.filter((c) => c.id !== req.params.id);
    if (target) {
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Colecciones', action: 'delete', summary: `Colección eliminada: ${target.name}` });
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 5. PRODUCTS (FULL CRUD + DUPLICATE + FITTING SYNC) ===
  const ALLOWED_SILHOUETTES = new Set<GarmentSilhouette>([
    'camiseta_clasica',
    'camiseta_oversize',
    'camiseta_mujer',
    'camiseta_masculina',
    'camiseta_unisex',
    'crop_top',
    'top_femenino',
    'tote_bag',
    'gorra',
    'bolso',
    'panuelo',
    'otra_prenda',
  ]);

  const mapSilhouetteToFittingCategory = (p: Product): string => {
    if (p.silhouette === 'camiseta_oversize') return 'Camisetas oversize';
    if (p.silhouette === 'camiseta_clasica') return 'Camisetas clásicas';
    if (p.silhouette === 'camiseta_mujer') return 'Camisetas femeninas';
    if (p.silhouette === 'crop_top') return 'Crop tops';
    if (p.silhouette === 'top_femenino') return 'Tops';
    if (p.category === 'camisetas') return 'Camisetas';
    if (p.category === 'tops') return 'Tops';
    return 'Otras prendas';
  };

  const sanitizeProductColors = (raw: unknown): ProductColor[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: ProductColor[] = [];
    for (const item of raw.slice(0, 24)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const name = sanitizeString(obj.name, 50);
      if (!name) continue;
      const rawCode = sanitizeString(obj.code, 40) || name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const code = (rawCode || `col-${out.length + 1}`).slice(0, 40);
      if (seen.has(code)) continue;
      seen.add(code);
      const hex = safeHex(obj.hex, '#F3EFE7');
      const rawImg = sanitizeString(obj.imageUrl, 400);
      out.push({
        name,
        hex,
        code,
        ...(rawImg && isValidSafeUrl(rawImg) ? { imageUrl: rawImg } : {}),
      });
    }
    return out;
  };

  const sanitizeVariantStock = (raw: unknown): Record<string, number> | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 200)) {
      const cleanKey = sanitizeString(k, 80);
      if (!cleanKey) continue;
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0) {
        out[cleanKey] = Math.floor(num);
      }
    }
    return out;
  };

  const syncProductToFittingSnapshots = (
    store: Awaited<ReturnType<typeof getStore>>,
    prod: Product
  ) => {
    const isCompatible = prod.category !== 'accesorios' || prod.silhouette === 'tote_bag';
    const nowIso = new Date().toISOString();
    const effectivePrice =
      prod.promoPriceCop && prod.promoPriceCop > 0 && prod.promoPriceCop < prod.priceCop
        ? prod.promoPriceCop
        : prod.priceCop;

    const syncSnap = (snap: typeof store.draftFitting) => {
      if (!snap) return;
      if (!Array.isArray(snap.colors)) snap.colors = [];
      if (!Array.isArray(snap.garments)) snap.garments = [];
      const existingIdx = snap.garments.findIndex((g) => g.productId === prod.id);

      if (!isCompatible) {
        if (existingIdx >= 0) {
          snap.garments[existingIdx].active = false;
          snap.garments[existingIdx].updatedAt = nowIso;
          snap.updatedAt = nowIso;
        }
        return;
      }

      // Ensure every product color exists in snap.colors so Try-On renders it seamlessly
      const colorConfigs = (prod.colors || []).map((c) => {
        const normCode = (c.code || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 40);
        let colItem = snap.colors.find((x) => x.code === normCode);
        if (!colItem) {
          colItem = {
            id: `fcol-${normCode}`,
            code: normCode,
            name: c.name,
            hex: safeHex(c.hex, '#F3EFE7'),
            fabricImageUrl: '',
            active: true,
            featured: false,
            sortOrder: snap.colors.length + 1,
            createdAt: nowIso,
          };
          snap.colors.push(colItem);
        }
        const prevCfg = existingIdx >= 0
          ? (snap.garments[existingIdx].colorConfigs || []).find((cc) => cc.colorId === colItem!.id)
          : undefined;
        return {
          colorId: colItem.id,
          referenceImageUrl: c.imageUrl || prevCfg?.referenceImageUrl || '',
          backReferenceImageUrl: prevCfg?.backReferenceImageUrl || '',
          modelPhotos: prevCfg?.modelPhotos || [],
          availableSizes: prod.sizes.length > 0 ? [...prod.sizes] : (prevCfg?.availableSizes || []),
          active: true,
        };
      });

      if (existingIdx >= 0) {
        const g = snap.garments[existingIdx];
        g.collectionId = prod.collectionId;
        g.sku = prod.sku;
        g.name = prod.name;
        g.description = prod.shortDescription || prod.description || g.description;
        g.category = mapSilhouetteToFittingCategory(prod);
        g.silhouette = prod.silhouette;
        g.composition = prod.composition || g.composition;
        g.sizes = [...prod.sizes];
        g.priceCop = effectivePrice;
        g.frontImageUrl = prod.frontImageUrl || '';
        g.backImageUrl = prod.backImageUrl || '';
        g.detailImageUrls = Array.isArray(prod.galleryUrls) ? [...prod.galleryUrls] : [];
        g.colorConfigs = colorConfigs;
        g.active = prod.available;
        g.featured = Boolean(prod.featured);
        g.updatedAt = nowIso;
      } else {
        const activeModelIds = store.models
          .filter((m) => m.active && (snap.enabledModelIds || []).includes(m.id))
          .map((m) => m.id);
        const defaultModels =
          Array.isArray(prod.associatedModelIds) && prod.associatedModelIds.length > 0
            ? prod.associatedModelIds
            : activeModelIds;
        const activeDesignIds =
          Array.isArray(prod.designIds) && prod.designIds.length > 0
            ? prod.designIds.filter((id) => (snap.enabledDesignIds || []).includes(id))
            : [...(snap.enabledDesignIds || [])];
        const newGarment = {
          id: `fgar-${prod.id}`,
          productId: prod.id,
          collectionId: prod.collectionId,
          sku: prod.sku,
          name: prod.name,
          description: prod.shortDescription || prod.description || '',
          category: mapSilhouetteToFittingCategory(prod),
          silhouette: prod.silhouette,
          fitType: prod.fit || 'Regular',
          neckType: prod.category === 'tops' ? 'Redondo suave' : 'Cuello rib reforzado',
          sleeveType: prod.silhouette === 'crop_top' || prod.silhouette === 'top_femenino' ? 'Corta ajustada' : 'Corta estructurada',
          material: prod.grammage ? `Algodón ${prod.grammage}` : 'Algodón premium',
          composition: prod.composition || '100% Algodón orgánico',
          sizes: [...prod.sizes],
          priceCop: effectivePrice,
          frontImageUrl: prod.frontImageUrl || '',
          backImageUrl: prod.backImageUrl || '',
          detailImageUrls: Array.isArray(prod.galleryUrls) ? [...prod.galleryUrls] : [],
          colorConfigs,
          allowedDesignIds: activeDesignIds,
          allowedModelIds: defaultModels,
          active: prod.available,
          featured: Boolean(prod.featured),
          sortOrder: snap.garments.length + 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        snap.garments.push(newGarment);
        if (!Array.isArray(snap.appearance.garmentOrderIds)) {
          snap.appearance.garmentOrderIds = [];
        }
        if (!snap.appearance.garmentOrderIds.includes(newGarment.id)) {
          snap.appearance.garmentOrderIds.push(newGarment.id);
        }
      }
      snap.updatedAt = nowIso;
    };

    syncSnap(store.draftFitting);
    syncSnap(store.publishedFitting);
    store.fittingPublishedAt = nowIso;
  };

  const removeProductFromFittingSnapshots = (
    store: Awaited<ReturnType<typeof getStore>>,
    productId: string
  ) => {
    const nowIso = new Date().toISOString();
    const removeFromSnap = (snap: typeof store.draftFitting) => {
      if (!snap || !Array.isArray(snap.garments)) return;
      const removedIds = new Set(snap.garments.filter((g) => g.productId === productId).map((g) => g.id));
      if (removedIds.size === 0) return;
      snap.garments = snap.garments.filter((g) => g.productId !== productId);
      if (Array.isArray(snap.appearance?.garmentOrderIds)) {
        snap.appearance.garmentOrderIds = snap.appearance.garmentOrderIds.filter((id) => !removedIds.has(id));
      }
      snap.updatedAt = nowIso;
    };
    removeFromSnap(store.draftFitting);
    removeFromSnap(store.publishedFitting);
    store.fittingPublishedAt = nowIso;
  };

  app.post('/api/admin/products', requirePermission('products'), async (req, res) => {
    try {
      const store = await getStore();
      const b = req.body || {};
      const name = sanitizeString(b.name, 120);
      if (!name) {
        res.status(400).json({ error: 'El nombre del producto es obligatorio.' });
        return;
      }
      const requestedSku = sanitizeString(b.sku, 40);
      if (
        requestedSku &&
        store.products.some((p) => p.sku.trim().toLowerCase() === requestedSku.toLowerCase())
      ) {
        res.status(409).json({ error: `Ya existe un producto con el SKU "${requestedSku}".` });
        return;
      }
      let frontImageUrl = sanitizeString(b.frontImageUrl, 400);
      if (typeof b.frontDataUrl === 'string' && b.frontDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(b.frontDataUrl, 'public');
        frontImageUrl = saved.url;
      }
      let backImageUrl = sanitizeString(b.backImageUrl, 400);
      if (typeof b.backDataUrl === 'string' && b.backDataUrl.startsWith('data:')) {
        const saved = await saveDataUrlImage(b.backDataUrl, 'public');
        backImageUrl = saved.url;
      }
      let galleryUrls: string[] = [];
      if (Array.isArray(b.galleryUrls)) {
        for (const item of b.galleryUrls.slice(0, 20)) {
          if (typeof item !== 'string') continue;
          if (item.startsWith('data:')) {
            const saved = await saveDataUrlImage(item, 'public');
            galleryUrls.push(saved.url);
          } else if (isValidSafeUrl(item)) {
            galleryUrls.push(item);
          }
        }
      }
      if (Array.isArray(b.newGalleryDataUrls)) {
        for (const rawData of b.newGalleryDataUrls.slice(0, 20)) {
          if (typeof rawData === 'string' && rawData.startsWith('data:')) {
            const saved = await saveDataUrlImage(rawData, 'public');
            galleryUrls.push(saved.url);
          }
        }
      }
      galleryUrls = galleryUrls.slice(0, 20);
      if (!frontImageUrl && galleryUrls.length > 0) {
        frontImageUrl = galleryUrls[0];
      }
      const category = (['camisetas', 'tops', 'accesorios'].includes(b.category) ? b.category : 'camisetas') as GarmentCategory;
      const rawSil = sanitizeString(b.silhouette, 40) as GarmentSilhouette;
      const silhouette: GarmentSilhouette = ALLOWED_SILHOUETTES.has(rawSil) ? rawSil : (category === 'accesorios' ? 'tote_bag' : 'camiseta_oversize');
      const gender = b.gender === 'hombre' || b.gender === 'mujer' || b.gender === 'unisex' ? b.gender : undefined;
      const rawSizes = Array.isArray(b.sizes)
        ? b.sizes.map((s: unknown) => sanitizeString(s, 16)).filter(Boolean)
        : undefined;
      const sizes = category === 'accesorios'
        ? (rawSizes || [])
        : (rawSizes && rawSizes.length > 0 ? rawSizes : ['XS', 'S', 'M', 'L', 'XL']);
      const colors = sanitizeProductColors(b.colors);
      const finalColors = colors.length > 0
        ? colors
        : [
            { name: 'Marfil Atelier', hex: '#F3EFE7', code: 'ivory' },
            { name: 'Negro Carbón', hex: '#161616', code: 'black' },
          ];
      const priceCop = Math.max(1000, Math.round(Number(b.priceCop) || 129000));
      const promoPriceCop = b.promoPriceCop ? Math.max(0, Math.round(Number(b.promoPriceCop))) : undefined;
      const product: Product = {
        id: `prod-${crypto.randomBytes(4).toString('hex')}`,
        sku: requestedSku || `YES-${Date.now().toString().slice(-5)}`,
        name,
        collectionId: sanitizeString(b.collectionId, 60) || store.collections[0]?.id || 'col-urban',
        category,
        subcategory: sanitizeString(b.subcategory, 60) || (category === 'accesorios' ? 'Accesorio' : 'Oversize'),
        silhouette,
        gender,
        shortDescription: sanitizeString(b.shortDescription, 220) || undefined,
        description: sanitizeString(b.description, 1000),
        editorialStory: sanitizeString(b.editorialStory, 800),
        priceCop,
        promoPriceCop: promoPriceCop && promoPriceCop < priceCop ? promoPriceCop : undefined,
        stock: Math.max(0, Math.round(Number(b.stock) || 0)),
        variantStock: sanitizeVariantStock(b.variantStock),
        available: b.available !== false,
        customizable: Boolean(b.customizable),
        sizes,
        colors: finalColors,
        composition: sanitizeString(b.composition, 200) || '100% Algodón orgánico peinado',
        careInstructions: sanitizeString(b.careInstructions, 200) || 'Lavar al revés con agua fría.',
        sizeGuideText: sanitizeString(b.sizeGuideText, 400),
        grammage: sanitizeString(b.grammage, 40),
        fit: sanitizeString(b.fit, 100) || 'Oversize contemporáneo',
        defaultColorCode: sanitizeString(b.defaultColorCode, 40) || finalColors[0].code,
        designIds: Array.isArray(b.designIds) ? b.designIds : [],
        associatedModelIds: Array.isArray(b.associatedModelIds) ? b.associatedModelIds : [],
        featuredDesignId: sanitizeString(b.featuredDesignId, 60) || undefined,
        frontImageUrl: isValidSafeUrl(frontImageUrl) ? frontImageUrl || undefined : undefined,
        backImageUrl: isValidSafeUrl(backImageUrl) ? backImageUrl || undefined : undefined,
        galleryUrls,
        videoUrl: isValidSafeUrl(b.videoUrl) ? sanitizeString(b.videoUrl, 400) || undefined : undefined,
        seoTags: Array.isArray(b.seoTags) ? b.seoTags.map((t: unknown) => sanitizeString(t, 40)).filter(Boolean) : [],
        featured: Boolean(b.featured),
        isLimited: Boolean(b.isLimited),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.products.unshift(product);
      syncProductToFittingSnapshots(store, product);
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Productos', action: 'create', summary: `Producto creado: ${product.name}` });
      await persistStore(store);
      res.status(201).json({ product });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al crear producto.' });
    }
  });

  app.put('/api/admin/products/:id', requirePermission('products'), async (req, res) => {
    try {
      const store = await getStore();
      const prod = store.products.find((p) => p.id === req.params.id);
      if (!prod) {
        res.status(404).json({ error: 'Producto no encontrado.' });
        return;
      }
      const b = req.body || {};
      const identityChanged =
        (Boolean(b.name) && isFieldChanged(b.name, prod.name)) ||
        (b.description !== undefined && isFieldChanged(b.description, prod.description));
      if (rejectIfNonOwnerModifiesIdentity(req, res, identityChanged)) return;
      if (typeof b.sku === 'string' && b.sku.trim()) {
        const cleanSku = sanitizeString(b.sku, 40);
        if (store.products.some((p) => p.id !== prod.id && p.sku.trim().toLowerCase() === cleanSku.toLowerCase())) {
          res.status(409).json({ error: `Ya existe otro producto con el SKU "${cleanSku}".` });
          return;
        }
        prod.sku = cleanSku;
      }
      if (typeof b.name === 'string' && b.name.trim()) prod.name = sanitizeString(b.name, 120);
      if (typeof b.collectionId === 'string' && b.collectionId.trim()) prod.collectionId = sanitizeString(b.collectionId, 60);
      if (b.category && ['camisetas', 'tops', 'accesorios'].includes(b.category)) prod.category = b.category;
      if (b.subcategory !== undefined) prod.subcategory = sanitizeString(b.subcategory, 60);
      if (b.silhouette && ALLOWED_SILHOUETTES.has(b.silhouette as GarmentSilhouette)) prod.silhouette = b.silhouette as GarmentSilhouette;
      if (b.gender === 'hombre' || b.gender === 'mujer' || b.gender === 'unisex') {
        prod.gender = b.gender;
      } else if (b.gender === '') {
        prod.gender = undefined;
      }
      if (b.shortDescription !== undefined) prod.shortDescription = sanitizeString(b.shortDescription, 220) || undefined;
      if (b.description !== undefined) prod.description = sanitizeString(b.description, 1000);
      if (b.editorialStory !== undefined) prod.editorialStory = sanitizeString(b.editorialStory, 800);
      if (b.priceCop !== undefined) prod.priceCop = Math.max(1000, Math.round(Number(b.priceCop)));
      if (b.promoPriceCop !== undefined) {
        const promoVal = Math.round(Number(b.promoPriceCop));
        prod.promoPriceCop = promoVal > 0 && promoVal < prod.priceCop ? promoVal : undefined;
      }
      if (b.stock !== undefined) prod.stock = Math.max(0, Math.round(Number(b.stock)));
      if (b.variantStock !== undefined) prod.variantStock = sanitizeVariantStock(b.variantStock);
      if (typeof b.available === 'boolean') prod.available = b.available;
      if (typeof b.customizable === 'boolean') prod.customizable = b.customizable;
      if (typeof b.featured === 'boolean') prod.featured = b.featured;
      if (typeof b.isLimited === 'boolean') prod.isLimited = b.isLimited;
      if (Array.isArray(b.sizes)) {
        prod.sizes = b.sizes.map((s: unknown) => sanitizeString(s, 16)).filter(Boolean);
      }
      if (Array.isArray(b.colors)) {
        const cleanCols = sanitizeProductColors(b.colors);
        if (cleanCols.length > 0) {
          prod.colors = cleanCols;
          if (!cleanCols.some((c) => c.code === prod.defaultColorCode)) {
            prod.defaultColorCode = cleanCols[0].code;
          }
        }
      }
      if (Array.isArray(b.designIds)) prod.designIds = b.designIds;
      if (Array.isArray(b.associatedModelIds)) prod.associatedModelIds = b.associatedModelIds;
      if (b.composition !== undefined) prod.composition = sanitizeString(b.composition, 200);
      if (b.careInstructions !== undefined) prod.careInstructions = sanitizeString(b.careInstructions, 200);
      if (b.sizeGuideText !== undefined) prod.sizeGuideText = sanitizeString(b.sizeGuideText, 400);
      if (b.fit !== undefined) prod.fit = sanitizeString(b.fit, 100);
      if (typeof b.frontDataUrl === 'string' && b.frontDataUrl.startsWith('data:')) {
        prod.frontImageUrl = (await saveDataUrlImage(b.frontDataUrl, 'public')).url;
      } else if (typeof b.frontImageUrl === 'string') {
        const trimmed = b.frontImageUrl.trim();
        prod.frontImageUrl = trimmed && isValidSafeUrl(trimmed) ? trimmed : undefined;
      }
      if (typeof b.backDataUrl === 'string' && b.backDataUrl.startsWith('data:')) {
        prod.backImageUrl = (await saveDataUrlImage(b.backDataUrl, 'public')).url;
      } else if (typeof b.backImageUrl === 'string') {
        const trimmed = b.backImageUrl.trim();
        prod.backImageUrl = trimmed && isValidSafeUrl(trimmed) ? trimmed : undefined;
      }
      if (Array.isArray(b.galleryUrls)) {
        const cleanedGallery: string[] = [];
        for (const item of b.galleryUrls.slice(0, 20)) {
          if (typeof item !== 'string') continue;
          if (item.startsWith('data:')) {
            const saved = await saveDataUrlImage(item, 'public');
            cleanedGallery.push(saved.url);
          } else if (isValidSafeUrl(item)) {
            cleanedGallery.push(item);
          }
        }
        prod.galleryUrls = cleanedGallery;
      }
      if (Array.isArray(b.newGalleryDataUrls)) {
        const existing = Array.isArray(prod.galleryUrls) ? [...prod.galleryUrls] : [];
        for (const rawData of b.newGalleryDataUrls.slice(0, 20)) {
          if (typeof rawData === 'string' && rawData.startsWith('data:')) {
            const saved = await saveDataUrlImage(rawData, 'public');
            existing.push(saved.url);
          }
        }
        prod.galleryUrls = existing.slice(0, 20);
      }
      if (typeof b.videoUrl === 'string' && isValidSafeUrl(b.videoUrl)) prod.videoUrl = b.videoUrl || undefined;
      prod.updatedAt = new Date().toISOString();
      syncProductToFittingSnapshots(store, prod);
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Productos', action: 'update', summary: `Producto actualizado: ${prod.name}` });
      await persistStore(store);
      res.json({ product: prod });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al actualizar producto.' });
    }
  });

  app.post('/api/admin/products/:id/duplicate', requirePermission('products'), async (req, res) => {
    const store = await getStore();
    const original = store.products.find((p) => p.id === req.params.id);
    if (!original) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    const copy: Product = {
      ...JSON.parse(JSON.stringify(original)),
      id: `prod-${crypto.randomBytes(4).toString('hex')}`,
      sku: `${original.sku}-COPY-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      name: `${original.name} (Copia)`,
      available: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.products.unshift(copy);
    syncProductToFittingSnapshots(store, copy);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Productos', action: 'duplicate', summary: `Producto duplicado: ${original.name}` });
    await persistStore(store);
    res.status(201).json({ product: copy });
  });

  app.delete('/api/admin/products/:id', requirePermission('products'), async (req, res) => {
    const store = await getStore();
    const target = store.products.find((p) => p.id === req.params.id);
    store.products = store.products.filter((p) => p.id !== req.params.id);
    removeProductFromFittingSnapshots(store, req.params.id);
    if (target) {
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Productos', action: 'delete', summary: `Producto eliminado: ${target.name}` });
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 6. DESIGNS (PRIVATE MASTER VAULT CRUD + TRY-ON GALLERY SYNC) ===
  const syncDesignPublishToTryOn = (
    store: Awaited<ReturnType<typeof getStore>>,
    designId: string,
    publish: boolean
  ) => {
    const nowIso = new Date().toISOString();
    const ensureList = (snap: typeof store.draftFitting) => {
      if (!snap) return;
      if (!Array.isArray(snap.enabledDesignIds)) snap.enabledDesignIds = [];
      if (publish) {
        if (!snap.enabledDesignIds.includes(designId)) {
          snap.enabledDesignIds.push(designId);
        }
        for (const g of snap.garments || []) {
          if (!g.active) continue;
          if (!Array.isArray(g.allowedDesignIds)) g.allowedDesignIds = [];
          if (!g.allowedDesignIds.includes(designId)) {
            g.allowedDesignIds.push(designId);
          }
        }
      } else {
        snap.enabledDesignIds = snap.enabledDesignIds.filter((x) => x !== designId);
      }
      snap.updatedAt = nowIso;
    };
    ensureList(store.draftFitting);
    ensureList(store.publishedFitting);
    store.fittingPublishedAt = nowIso;
  };

  app.post('/api/admin/designs/reorder', requirePermission('designs'), async (req, res) => {
    try {
      const order: unknown[] = Array.isArray(req.body?.order) ? req.body.order : [];
      const cleanIds = order.filter((x): x is string => typeof x === 'string' && isSafeId(x));
      if (cleanIds.length === 0) {
        res.status(400).json({ error: 'Orden de galería inválido.' });
        return;
      }
      const store = await getStore();
      const indexMap = new Map<string, number>();
      cleanIds.forEach((id, idx) => indexMap.set(id, idx));
      let nextIdx = cleanIds.length;
      for (const d of store.designs) {
        if (indexMap.has(d.id)) {
          d.sortOrder = indexMap.get(d.id)!;
        } else {
          d.sortOrder = nextIdx++;
        }
      }
      store.designs.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Diseños', action: 'reorder', summary: 'Galería de diseños de autor reorganizada.' });
      await persistStore(store);
      res.json({ ok: true, designs: store.designs });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al reorganizar galería.' });
    }
  });

  app.post('/api/admin/designs', requirePermission('designs'), async (req, res) => {
    try {
      const store = await getStore();
      const b = req.body || {};
      const title = sanitizeString(b.title, 100);
      if (!title) {
        res.status(400).json({ error: 'El título de la obra es obligatorio.' });
        return;
      }
      let masterFilename: string | undefined;
      let masterMimeType: string | undefined;
      let previewImageUrl: string | undefined;
      if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')) {
        const master = await saveDataUrlImage(b.imageDataUrl, 'private_master');
        masterFilename = master.filename;
        masterMimeType = master.mimeType;
        const preview = await saveDataUrlImage(b.imageDataUrl, 'public');
        previewImageUrl = preview.url;
      }
      const shouldPublishToTryOn = Boolean(b.publishToTryOn);
      const isActive = shouldPublishToTryOn ? true : b.active !== false;
      const isActiveInTryOn = shouldPublishToTryOn ? true : b.activeInTryOn !== false;
      const minOrder = store.designs.reduce((min, x) => Math.min(min, x.sortOrder ?? 0), 0);
      const design: DesignAsset = {
        id: `des-${crypto.randomBytes(4).toString('hex')}`,
        title,
        category: sanitizeString(b.category, 60) || 'Ilustración de Autor',
        description: sanitizeString(b.description, 400),
        collectionId: sanitizeString(b.collectionId, 60) || undefined,
        authorNote: sanitizeString(b.authorNote, 300),
        artworkKey: sanitizeString(b.artworkKey, 60) || 'yes_emblem',
        previewImageUrl,
        hasPrivateMaster: Boolean(masterFilename),
        masterFilename,
        masterMimeType,
        watermarkText: '© YES — Obra de Autor Protegida',
        tags: Array.isArray(b.tags) ? b.tags.map((t: unknown) => sanitizeString(t, 40)).filter(Boolean) : [],
        featured: Boolean(b.featured),
        isNew: b.isNew !== false,
        active: isActive,
        activeInTryOn: isActiveInTryOn,
        showInCollections: Boolean(b.showInCollections),
        sortOrder: minOrder - 1,
        preserveOriginalColors: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.designs.unshift(design);
      if (shouldPublishToTryOn) {
        syncDesignPublishToTryOn(store, design.id, true);
      }
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Diseños',
        action: 'create',
        summary: `Diseño privado cargado: ${title}${shouldPublishToTryOn ? ' (publicado en probador virtual)' : ''}`,
      });
      await persistStore(store);
      res.status(201).json({ design });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al subir diseño.' });
    }
  });

  app.put('/api/admin/designs/:id', requirePermission('designs'), async (req, res) => {
    try {
      const store = await getStore();
      const d = store.designs.find((x) => x.id === req.params.id);
      if (!d) {
        res.status(404).json({ error: 'Diseño no encontrado.' });
        return;
      }
      const b = req.body || {};
      const identityChanged =
        (Boolean(b.title) && isFieldChanged(b.title, d.title)) ||
        (b.description !== undefined && isFieldChanged(b.description, d.description));
      if (rejectIfNonOwnerModifiesIdentity(req, res, identityChanged)) return;
      if (b.title) d.title = sanitizeString(b.title, 100);
      if (b.category !== undefined) d.category = sanitizeString(b.category, 60);
      if (b.description !== undefined) d.description = sanitizeString(b.description, 400);
      if (b.authorNote !== undefined) d.authorNote = sanitizeString(b.authorNote, 300);
      if (b.collectionId !== undefined) d.collectionId = sanitizeString(b.collectionId, 60) || undefined;
      if (typeof b.active === 'boolean') {
        d.active = b.active;
        if (!b.active) {
          syncDesignPublishToTryOn(store, d.id, false);
        }
      }
      if (typeof b.activeInTryOn === 'boolean') {
        d.activeInTryOn = b.activeInTryOn;
        if (!b.activeInTryOn) {
          syncDesignPublishToTryOn(store, d.id, false);
        }
      }
      if (typeof b.publishToTryOn === 'boolean') {
        if (b.publishToTryOn) {
          d.active = true;
          d.activeInTryOn = true;
          syncDesignPublishToTryOn(store, d.id, true);
        } else {
          d.activeInTryOn = false;
          syncDesignPublishToTryOn(store, d.id, false);
        }
      }
      if (typeof b.showInCollections === 'boolean') {
        d.showInCollections = b.showInCollections;
      }
      if (typeof b.featured === 'boolean') d.featured = b.featured;
      if (typeof b.isNew === 'boolean') d.isNew = b.isNew;
      if (typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder)) d.sortOrder = Math.floor(b.sortOrder);
      if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')) {
        const prevMaster = d.masterFilename;
        const prevPreviewUrl = d.previewImageUrl;
        const master = await saveDataUrlImage(b.imageDataUrl, 'private_master');
        d.masterFilename = master.filename;
        d.masterMimeType = master.mimeType;
        d.hasPrivateMaster = true;
        const preview = await saveDataUrlImage(b.imageDataUrl, 'public');
        d.previewImageUrl = preview.url;
        d.preserveOriginalColors = true;
        if (prevMaster && prevMaster !== master.filename) {
          const oldMasterPath = resolveInsideDir(PRIVATE_MASTERS_DIR, prevMaster);
          if (oldMasterPath) await fs.unlink(oldMasterPath).catch(() => undefined);
        }
        if (prevPreviewUrl && prevPreviewUrl !== preview.url && prevPreviewUrl.startsWith('/api/media/')) {
          const usages = findMediaUsages(store, prevPreviewUrl);
          if (usages.length === 0) {
            await deletePublicMediaFile(prevPreviewUrl.replace('/api/media/', '')).catch(() => undefined);
          }
        }
      }
      d.updatedAt = new Date().toISOString();
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Diseños', action: 'update', summary: `Diseño actualizado: ${d.title}` });
      await persistStore(store);
      res.json({ design: d });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al actualizar diseño.' });
    }
  });

  app.get('/api/admin/designs/:id/master', requirePermission('designs'), async (req, res) => {
    const store = await getStore();
    const d = store.designs.find((x) => x.id === req.params.id);
    if (!d || !d.masterFilename) {
      res.status(404).json({ error: 'Archivo maestro no disponible para este diseño.' });
      return;
    }
    const fullPath = resolveInsideDir(PRIVATE_MASTERS_DIR, d.masterFilename);
    if (!fullPath) {
      res.status(400).json({ error: 'Ruta inválida.' });
      return;
    }
    try {
      await fs.access(fullPath);
      res.setHeader('Cache-Control', 'no-store, private');
      if (d.masterMimeType) res.setHeader('Content-Type', d.masterMimeType);
      res.download(fullPath, `YES_MASTER_${d.id}`);
    } catch {
      res.status(404).json({ error: 'Archivo maestro no encontrado en bóveda.' });
    }
  });

  app.delete('/api/admin/designs/:id', requirePermission('designs'), async (req, res) => {
    const store = await getStore();
    const id = req.params.id;
    const d = store.designs.find((x) => x.id === id);
    store.designs = store.designs.filter((x) => x.id !== id);
    const removeFromSnap = (snap: typeof store.draftFitting) => {
      if (!snap) return;
      snap.enabledDesignIds = (snap.enabledDesignIds || []).filter((x) => x !== id);
      for (const g of snap.garments || []) {
        g.allowedDesignIds = (g.allowedDesignIds || []).filter((x) => x !== id);
      }
      snap.updatedAt = new Date().toISOString();
    };
    removeFromSnap(store.draftFitting);
    removeFromSnap(store.publishedFitting);
    if (d) {
      if (d.masterFilename) {
        const masterPath = resolveInsideDir(PRIVATE_MASTERS_DIR, d.masterFilename);
        if (masterPath) await fs.unlink(masterPath).catch(() => undefined);
      }
      if (d.previewImageUrl && d.previewImageUrl.startsWith('/api/media/')) {
        const usages = findMediaUsages(store, d.previewImageUrl);
        if (usages.length === 0) {
          await deletePublicMediaFile(d.previewImageUrl.replace('/api/media/', '')).catch(() => undefined);
        }
      }
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Diseños', action: 'delete', summary: `Diseño eliminado: ${d.title}` });
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 7. VIRTUAL MODELS (FULL CRUD) ===
  app.post('/api/admin/models', requirePermission('models'), async (req, res) => {
    try {
      const b = req.body || {};
      const name = sanitizeString(b.name, 80);
      if (!name) {
        res.status(400).json({ error: 'El nombre del modelo es obligatorio.' });
        return;
      }
      const allowedModelMime = /^data:image\/(jpeg|jpg|png|webp);base64,/i;
      let imageUrl = sanitizeString(b.imageUrl, 400);
      if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')) {
        if (!allowedModelMime.test(b.imageDataUrl)) {
          res.status(400).json({ error: 'Formato inválido. Solo se permiten imágenes JPG, JPEG, PNG o WEBP.' });
          return;
        }
        imageUrl = (await saveDataUrlImage(b.imageDataUrl, 'public')).url;
      }
      if (!imageUrl || !isValidSafeUrl(imageUrl)) {
        res.status(400).json({ error: 'Sube una fotografía frontal válida (JPG, JPEG, PNG o WEBP).' });
        return;
      }
      let backImageUrl: string | undefined;
      if (typeof b.backDataUrl === 'string' && b.backDataUrl.startsWith('data:')) {
        if (!allowedModelMime.test(b.backDataUrl)) {
          res.status(400).json({ error: 'Formato inválido en vista posterior. Usa JPG, JPEG, PNG o WEBP.' });
          return;
        }
        backImageUrl = (await saveDataUrlImage(b.backDataUrl, 'public')).url;
      } else if (typeof b.backImageUrl === 'string' && isValidSafeUrl(b.backImageUrl)) {
        backImageUrl = b.backImageUrl || undefined;
      }
      const store = await getStore();
      const line: ModelLine = b.line === 'editorial' ? 'editorial' : 'natural';
      const bodyType: ModelBodyType = ['delgada', 'atletica', 'media', 'curvy'].includes(b.bodyType) ? b.bodyType : 'media';
      const skinTone: ModelSkinTone = ['claro', 'medio', 'oliva', 'moreno', 'oscuro'].includes(b.skinTone) ? b.skinTone : 'medio';
      const model: ModelReference = {
        id: `mod-${crypto.randomBytes(4).toString('hex')}`,
        code: sanitizeString(b.code, 30) || `YES-M${store.models.length + 1}`,
        name,
        gender: ['masculino', 'femenino', 'unisex'].includes(b.gender) ? b.gender : 'unisex',
        category: sanitizeString(b.category, 60) || (line === 'editorial' ? 'Editorial' : 'Diversa'),
        line,
        bodyType,
        skinTone,
        hairStyle: sanitizeString(b.hairStyle, 60) || 'Natural',
        heightLabel: sanitizeString(b.heightLabel, 24) || '',
        supportedViews: backImageUrl ? ['front', 'back'] : ['front'],
        location: sanitizeString(b.location, 80) || 'Cartagena, CO',
        imageUrl,
        backImageUrl,
        associatedProductIds: Array.isArray(b.associatedProductIds) ? b.associatedProductIds : [],
        defaultGarmentColor: safeHex(b.defaultGarmentColor, '#F3EFE7'),
        garmentArea: { top: 44, left: 26, width: 46, height: 40 },
        active: b.active !== false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.models.push(model);
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Modelos', action: 'create', summary: `Modelo creado: ${model.name}` });
      await persistStore(store);
      res.status(201).json({ model });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al crear modelo.' });
    }
  });

  app.put('/api/admin/models/:id', requirePermission('models'), async (req, res) => {
    try {
      const store = await getStore();
      const m = store.models.find((x) => x.id === req.params.id);
      if (!m) {
        res.status(404).json({ error: 'Modelo no encontrado.' });
        return;
      }
      const b = req.body || {};
      if (rejectIfNonOwnerModifiesIdentity(req, res, Boolean(b.name) && isFieldChanged(b.name, m.name))) return;
      const allowedModelMime = /^data:image\/(jpeg|jpg|png|webp);base64,/i;
      if (b.name) m.name = sanitizeString(b.name, 80);
      if (b.code !== undefined) m.code = sanitizeString(b.code, 30);
      if (b.gender && ['masculino', 'femenino', 'unisex'].includes(b.gender)) m.gender = b.gender;
      if (b.line === 'editorial' || b.line === 'natural') m.line = b.line;
      if (['delgada', 'atletica', 'media', 'curvy'].includes(b.bodyType)) m.bodyType = b.bodyType;
      if (['claro', 'medio', 'oliva', 'moreno', 'oscuro'].includes(b.skinTone)) m.skinTone = b.skinTone;
      if (b.hairStyle !== undefined) m.hairStyle = sanitizeString(b.hairStyle, 60);
      if (b.heightLabel !== undefined) m.heightLabel = sanitizeString(b.heightLabel, 24);
      if (b.location !== undefined) m.location = sanitizeString(b.location, 80);
      if (b.category !== undefined) m.category = sanitizeString(b.category, 60);
      if (typeof b.active === 'boolean') m.active = b.active;
      if (Array.isArray(b.associatedProductIds)) m.associatedProductIds = b.associatedProductIds;

      if (b.removeImage === true) {
        m.imageUrl = '';
      } else if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')) {
        if (!allowedModelMime.test(b.imageDataUrl)) {
          res.status(400).json({ error: 'Formato inválido. Solo se permiten imágenes JPG, JPEG, PNG o WEBP.' });
          return;
        }
        m.imageUrl = (await saveDataUrlImage(b.imageDataUrl, 'public')).url;
      } else if (typeof b.imageUrl === 'string' && b.imageUrl.trim() && isValidSafeUrl(b.imageUrl)) {
        m.imageUrl = b.imageUrl.trim();
      }

      if (b.removeBackImage === true) {
        m.backImageUrl = undefined;
      } else if (typeof b.backDataUrl === 'string' && b.backDataUrl.startsWith('data:')) {
        if (!allowedModelMime.test(b.backDataUrl)) {
          res.status(400).json({ error: 'Formato inválido en vista posterior. Usa JPG, JPEG, PNG o WEBP.' });
          return;
        }
        m.backImageUrl = (await saveDataUrlImage(b.backDataUrl, 'public')).url;
      } else if (typeof b.backImageUrl === 'string' && b.backImageUrl.trim() && isValidSafeUrl(b.backImageUrl)) {
        m.backImageUrl = b.backImageUrl.trim();
      }

      const views: Array<'front' | 'back' | 'profile'> = [];
      if (m.imageUrl) views.push('front');
      if (m.backImageUrl) views.push('back');
      m.supportedViews = views;
      m.updatedAt = new Date().toISOString();
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Modelos', action: 'update', summary: `Modelo actualizado: ${m.name}` });
      await persistStore(store);
      res.json({ model: m });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Error al actualizar modelo.' });
    }
  });

  app.delete('/api/admin/models/:id', requirePermission('models'), async (req, res) => {
    const store = await getStore();
    const m = store.models.find((x) => x.id === req.params.id);
    store.models = store.models.filter((x) => x.id !== req.params.id);
    if (m) {
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Modelos', action: 'delete', summary: `Modelo eliminado: ${m.name}` });
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 8. VIRTUAL FITTING ADMIN CONTROLS ===
  app.put('/api/admin/tryon/settings', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const b = req.body || {};
    store.tryOnSettings = {
      enabled: b.enabled !== false,
      maxPerHour: Math.max(1, Math.min(200, Math.round(Number(b.maxPerHour || store.tryOnSettings.maxPerHour)))),
      retentionHours: Math.max(1, Math.min(720, Math.round(Number(b.retentionHours || store.tryOnSettings.retentionHours)))),
      allowedProductIds: Array.isArray(b.allowedProductIds) ? b.allowedProductIds : [],
      policyNote: sanitizeString(b.policyNote, 400) || store.tryOnSettings.policyNote,
    };
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Probador Virtual',
      action: 'update_settings',
      summary: `Probador ${store.tryOnSettings.enabled ? 'activado' : 'desactivado'} · Límite ${store.tryOnSettings.maxPerHour}/h · Retención ${store.tryOnSettings.retentionHours}h`,
    });
    await persistStore(store);
    res.json({ tryOnSettings: store.tryOnSettings });
  });

  app.post('/api/admin/tryon/test', requirePermission('tryon'), async (_req, res) => {
    const summary = getTryOnConfigSummary();
    const active = resolveActiveTryOnProvider();
    res.json({
      ok: Boolean(active),
      configured: summary.configured,
      activeProvider: summary.activeProvider,
      selectedProviderSetting: summary.selectedProviderSetting,
      message: active
        ? `Proveedor ${active.name.toUpperCase()} detectado con credenciales en servidor y listo para pruebas virtuales.`
        : 'No hay credenciales de IA activas en Secrets (TRYON_PROVIDER / TRYON_API_KEY). El probador operará en modo estudio de referencia hasta configurarlas.',
    });
  });

  app.post('/api/admin/tryon/purge', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    let removed = 0;
    if (req.body?.all === true) {
      for (const s of store.fittingSessions) {
        await deletePrivateFittingFile(s.sourceFilename);
        await deletePrivateFittingFile(s.resultFilename);
        removed++;
      }
      store.fittingSessions = [];
      await persistStore(store);
    } else {
      removed = await purgeExpiredFittingSessions();
    }
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Probador Virtual', action: 'purge', summary: `${removed} sesiones privadas eliminadas` });
    await persistStore(store);
    res.json({ ok: true, removed });
  });

  // === 9. PROMOTIONS & DISCOUNTS ===
  app.post('/api/admin/promotions', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const b = req.body || {};
    const title = sanitizeString(b.title, 100);
    const code = sanitizeString(b.code, 30).toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (!title || !code) {
      res.status(400).json({ error: 'Título y código promocional son obligatorios.' });
      return;
    }
    if (store.promotions.some((p) => p.code === code)) {
      res.status(409).json({ error: 'Ya existe una promoción con ese código.' });
      return;
    }
    const promo: Promotion = {
      id: `pro-${crypto.randomBytes(4).toString('hex')}`,
      code,
      title,
      description: sanitizeString(b.description, 240),
      bannerLabel: sanitizeString(b.bannerLabel, 80),
      type: b.type === 'fixed' ? 'fixed' : 'percent',
      value: Math.max(1, Number(b.value || 10)),
      scope: ['all', 'collection', 'product'].includes(b.scope) ? b.scope : 'all',
      targetId: sanitizeString(b.targetId, 60) || undefined,
      minSubtotalCop: Math.max(0, Math.round(Number(b.minSubtotalCop || 0))),
      minQuantity: Math.max(0, Math.round(Number(b.minQuantity || 0))),
      startDate: sanitizeString(b.startDate, 20) || undefined,
      endDate: sanitizeString(b.endDate, 20) || undefined,
      active: b.active !== false,
      showBanner: Boolean(b.showBanner),
      usageCount: 0,
      createdAt: new Date().toISOString(),
    };
    store.promotions.unshift(promo);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Promociones', action: 'create', summary: `Promoción creada: ${promo.code} (${promo.title})` });
    await persistStore(store);
    res.status(201).json({ promotion: promo });
  });

  app.put('/api/admin/promotions/:id', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const p = store.promotions.find((x) => x.id === req.params.id);
    if (!p) {
      res.status(404).json({ error: 'Promoción no encontrada.' });
      return;
    }
    const b = req.body || {};
    if (b.title) p.title = sanitizeString(b.title, 100);
    if (b.description !== undefined) p.description = sanitizeString(b.description, 240);
    if (b.bannerLabel !== undefined) p.bannerLabel = sanitizeString(b.bannerLabel, 80);
    if (typeof b.active === 'boolean') p.active = b.active;
    if (typeof b.showBanner === 'boolean') p.showBanner = b.showBanner;
    if (b.value !== undefined) p.value = Math.max(1, Number(b.value));
    if (b.minSubtotalCop !== undefined) p.minSubtotalCop = Math.max(0, Math.round(Number(b.minSubtotalCop)));
    if (b.minQuantity !== undefined) p.minQuantity = Math.max(0, Math.round(Number(b.minQuantity)));
    if (b.startDate !== undefined) p.startDate = sanitizeString(b.startDate, 20) || undefined;
    if (b.endDate !== undefined) p.endDate = sanitizeString(b.endDate, 20) || undefined;
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Promociones', action: 'update', summary: `Promoción actualizada: ${p.code}` });
    await persistStore(store);
    res.json({ promotion: p });
  });

  app.delete('/api/admin/promotions/:id', requirePermission('promotions'), async (req, res) => {
    const store = await getStore();
    const p = store.promotions.find((x) => x.id === req.params.id);
    store.promotions = store.promotions.filter((x) => x.id !== req.params.id);
    if (p) {
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Promociones', action: 'delete', summary: `Promoción eliminada: ${p.code}` });
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 10. ORDERS (TRACKING, VERIFIED PAYMENT GATE, CSV EXPORT) ===
  app.patch('/api/admin/orders/:id/status', requirePermission('orders'), async (req, res) => {
    const store = await getStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }
    const allowedStatuses: OrderStatus[] = [
      'pendiente_pago',
      'confirmado',
      'en_preparacion',
      'en_produccion',
      'enviado',
      'entregado',
      'cancelado',
    ];
    const nextStatus = req.body?.status as OrderStatus;
    if (!allowedStatuses.includes(nextStatus)) {
      res.status(400).json({ error: 'Estado de pedido inválido.' });
      return;
    }
    // Enforce explicit authorized payment verification before marking confirmado
    if (nextStatus === 'confirmado' && order.paymentStatus !== 'confirmado') {
      if (req.body?.paymentVerified !== true) {
        res.status(400).json({
          error: 'Debes confirmar explícitamente que el pago fue verificado en la pasarela o cuenta bancaria.',
        });
        return;
      }
      const { actor } = getSessionActor(req);
      order.paymentStatus = 'confirmado';
      order.paymentVerifiedBy = actor;
      order.paymentVerifiedAt = new Date().toISOString();
    }
    order.status = nextStatus;
    if (req.body?.trackingNumber !== undefined) {
      order.trackingNumber = sanitizeString(req.body.trackingNumber, 80) || undefined;
    }
    order.updatedAt = new Date().toISOString();
    if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
    const { actor, actorRole } = getSessionActor(req);
    order.statusHistory.unshift({
      status: nextStatus,
      note: sanitizeString(req.body?.note, 200) || `Estado actualizado a ${nextStatus}`,
      actor,
      at: order.updatedAt,
    });
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pedidos',
      action: 'update_status',
      summary: `Pedido ${order.orderNumber} -> ${nextStatus}`,
    });
    await persistStore(store);
    res.json({ order });
  });

  app.get('/api/admin/orders/export', requirePermission('orders'), async (_req, res) => {
    const store = await getStore();
    const header = [
      'Numero',
      'Fecha',
      'Cliente',
      'Documento',
      'Correo',
      'Telefono',
      'Ciudad',
      'MetodoPago',
      'EstadoPago',
      'EstadoPedido',
      'GuiaSeguimiento',
      'Cupon',
      'DescuentoCOP',
      'EnvioCOP',
      'TotalCOP',
    ].join(',');
    const rows = store.orders.map((o) =>
      [
        o.orderNumber,
        o.createdAt,
        o.customerName,
        o.customerDocument,
        o.customerEmail,
        o.customerPhone,
        `${o.city} (${o.department})`,
        o.paymentMethod,
        o.paymentStatus,
        o.status,
        o.trackingNumber || '',
        o.promoCode || '',
        o.discountCop || 0,
        o.shippingCop,
        o.totalCop,
      ]
        .map(csvCell)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="yes_pedidos.csv"');
    res.send([header, ...rows].join('\n'));
  });

  // === 11. CUSTOMERS ===
  app.put('/api/admin/customers/:id', requirePermission('customers'), async (req, res) => {
    const store = await getStore();
    const u = store.users.find((x) => x.id === req.params.id && x.role === 'customer');
    if (!u) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }
    const b = req.body || {};
    if (b.name) u.name = sanitizeString(b.name, 100);
    if (b.phone !== undefined) u.phone = sanitizeString(b.phone, 40);
    if (b.city !== undefined) u.city = sanitizeString(b.city, 80);
    if (b.notes !== undefined) u.notes = sanitizeString(b.notes, 400);
    if (typeof b.active === 'boolean') u.active = b.active;
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Clientes', action: 'update', summary: `Cliente actualizado: ${u.email}` });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 12. MEDIA LIBRARY (USAGE WARNING BEFORE DELETE) ===
  app.post('/api/admin/media', requirePermission('media'), async (req, res) => {
    try {
      const store = await getStore();
      const b = req.body || {};
      if (typeof b.dataUrl !== 'string' || !b.dataUrl.startsWith('data:')) {
        res.status(400).json({ error: 'Selecciona un archivo válido para cargar.' });
        return;
      }
      const saved = await saveMediaDataUrl(b.dataUrl);
      const asset = {
        id: `med_${crypto.randomBytes(5).toString('hex')}`,
        filename: saved.filename,
        originalName: sanitizeString(b.originalName, 120) || saved.filename,
        url: saved.url,
        folder: sanitizeString(b.folder, 40) || 'General',
        type: saved.type,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        width: b.width ? Number(b.width) : undefined,
        height: b.height ? Number(b.height) : undefined,
        isSystemAsset: false,
        createdAt: new Date().toISOString(),
      };
      store.mediaLibrary.unshift(asset);
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Medios', action: 'upload', summary: `Archivo cargado: ${asset.originalName}` });
      await persistStore(store);
      res.status(201).json({ asset });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo cargar el archivo.' });
    }
  });

  app.put('/api/admin/media/:id', requirePermission('media'), async (req, res) => {
    const store = await getStore();
    const m = store.mediaLibrary.find((x) => x.id === req.params.id);
    if (!m) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    if (req.body?.originalName) m.originalName = sanitizeString(req.body.originalName, 120);
    if (req.body?.folder) m.folder = sanitizeString(req.body.folder, 40);
    await persistStore(store);
    res.json({ asset: m });
  });

  app.delete('/api/admin/media/:id', requirePermission('media'), async (req, res) => {
    const store = await getStore();
    const m = store.mediaLibrary.find((x) => x.id === req.params.id);
    if (!m) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    if (m.isSystemAsset) {
      res.status(400).json({ error: 'Los activos oficiales base de la tienda no pueden eliminarse.' });
      return;
    }
    const usages = findMediaUsages(store, m.url);
    if (usages.length > 0 && req.query.force !== 'true') {
      res.status(409).json({
        error: 'Este archivo está siendo utilizado en la tienda.',
        usages,
      });
      return;
    }
    await deletePublicMediaFile(m.filename);
    store.mediaLibrary = store.mediaLibrary.filter((x) => x.id !== m.id);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Medios', action: 'delete', summary: `Archivo eliminado: ${m.originalName}` });
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 13. DYNAMIC INFORMATIONAL PAGES ===
  app.post('/api/admin/pages', requirePermission('pages'), async (req, res) => {
    const store = await getStore();
    const b = req.body || {};
    const title = sanitizeString(b.title, 120);
    if (!title) {
      res.status(400).json({ error: 'El título de la página es obligatorio.' });
      return;
    }
    const slug = (sanitizeString(b.slug, 80) || title)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const page: CustomPage = {
      id: `page-${crypto.randomBytes(4).toString('hex')}`,
      slug: slug || `pagina-${Date.now()}`,
      title,
      category: ['legal', 'info', 'envios', 'editorial'].includes(b.category) ? b.category : 'info',
      content: sanitizeString(b.content, 6000),
      visible: b.visible !== false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.pages.push(page);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Páginas', action: 'create', summary: `Página creada: ${title}` });
    await persistStore(store);
    res.status(201).json({ page });
  });

  app.put('/api/admin/pages/:id', requirePermission('pages'), async (req, res) => {
    const store = await getStore();
    const page = store.pages.find((p) => p.id === req.params.id);
    if (!page) {
      res.status(404).json({ error: 'Página no encontrada.' });
      return;
    }
    const b = req.body || {};
    if (b.title) page.title = sanitizeString(b.title, 120);
    if (b.content !== undefined) page.content = sanitizeString(b.content, 6000);
    if (b.category && ['legal', 'info', 'envios', 'editorial'].includes(b.category)) page.category = b.category;
    if (typeof b.visible === 'boolean') page.visible = b.visible;
    page.updatedAt = new Date().toISOString();
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Páginas', action: 'update', summary: `Página actualizada: ${page.title}` });
    await persistStore(store);
    res.json({ page });
  });

  app.delete('/api/admin/pages/:id', requirePermission('pages'), async (req, res) => {
    const store = await getStore();
    store.pages = store.pages.filter((p) => p.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 14. ADMIN USERS & RBAC PERMISSIONS ===
  app.post('/api/admin/users', requirePermission('users'), async (req, res) => {
    const store = await getStore();
    const b = req.body || {};
    const username = sanitizeString(b.username, 60);
    const name = sanitizeString(b.name, 100);
    const email = sanitizeString(b.email, 120).toLowerCase();
    const password = String(b.password || '');
    if (!username || !name || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Completa usuario, nombre, correo válido y contraseña (mín. 8 caracteres).' });
      return;
    }
    if (store.adminUsers.some((u) => u.email === email || u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'Ya existe un colaborador con ese usuario o correo.' });
      return;
    }
    const role: AdminRole = ['owner', 'editor', 'ops', 'marketing'].includes(b.role) ? b.role : 'editor';
    const permissions: AdminPermission[] =
      role === 'owner'
        ? [...ALL_ADMIN_PERMISSIONS]
        : Array.isArray(b.permissions)
        ? b.permissions.filter((p: AdminPermission) => ALL_ADMIN_PERMISSIONS.includes(p))
        : ['dashboard'];
    const { hash, salt } = hashPassword(password);
    const user: AdminUserRecord = {
      id: `adm-${crypto.randomBytes(4).toString('hex')}`,
      username,
      name,
      email,
      role,
      permissions,
      passwordHash: hash,
      salt,
      active: true,
      createdAt: new Date().toISOString(),
    };
    store.adminUsers.push(user);
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Usuarios', action: 'create', summary: `Colaborador agregado: ${username} (${role})` });
    await persistStore(store);
    res.status(201).json({
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        active: user.active,
        createdAt: user.createdAt,
      },
    });
  });

  app.put('/api/admin/users/:id', requirePermission('users'), async (req, res) => {
    const store = await getStore();
    const u = store.adminUsers.find((x) => x.id === req.params.id);
    if (!u) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const b = req.body || {};
    if (b.name) u.name = sanitizeString(b.name, 100);
    if (b.role && ['owner', 'editor', 'ops', 'marketing'].includes(b.role)) u.role = b.role;
    if (Array.isArray(b.permissions)) {
      u.permissions = u.role === 'owner' ? [...ALL_ADMIN_PERMISSIONS] : b.permissions.filter((p: AdminPermission) => ALL_ADMIN_PERMISSIONS.includes(p));
    }
    if (typeof b.active === 'boolean') u.active = b.active;
    if (typeof b.newPassword === 'string' && b.newPassword.length >= 8) {
      const { hash, salt } = hashPassword(b.newPassword);
      u.passwordHash = hash;
      u.salt = salt;
    }
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Usuarios', action: 'update', summary: `Permisos actualizados: ${u.username}` });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/admin/users/:id', requirePermission('users'), async (req, res) => {
    const store = await getStore();
    const target = store.adminUsers.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    if (target.role === 'owner' && store.adminUsers.filter((u) => u.role === 'owner').length <= 1) {
      res.status(400).json({ error: 'No puedes eliminar al único administrador principal.' });
      return;
    }
    store.adminUsers = store.adminUsers.filter((u) => u.id !== req.params.id);
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 15. BACKUPS & RESTORE ===
  app.post('/api/admin/backups', requirePermission('settings'), async (req, res) => {
    const store = await getStore();
    const snap = await createBackupSnapshot(sanitizeString(req.body?.label, 24));
    const { actor, actorRole } = getSessionActor(req);
    appendAuditLog(store, { actor, actorRole, module: 'Respaldos', action: 'create', summary: `Copia creada: ${snap.filename}` });
    await persistStore(store);
    res.status(201).json({ backup: snap, backups: await listBackups() });
  });

  app.get('/api/admin/backups/:filename/download', requirePermission('settings'), async (req, res) => {
    const full = resolveInsideDir(BACKUPS_DIR, req.params.filename);
    if (!full) {
      res.status(400).json({ error: 'Nombre de archivo inválido.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, private');
    res.download(full, path.basename(full));
  });

  app.post('/api/admin/backups/:filename/restore', requirePermission('settings'), async (req, res) => {
    try {
      await restoreBackupSnapshot(req.params.filename);
      const store = await getStore();
      const { actor, actorRole } = getSessionActor(req);
      appendAuditLog(store, { actor, actorRole, module: 'Respaldos', action: 'restore', summary: `Base restaurada desde ${req.params.filename}` });
      await persistStore(store);
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo restaurar el respaldo.' });
    }
  });
}
