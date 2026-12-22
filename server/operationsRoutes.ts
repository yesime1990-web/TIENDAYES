import crypto from 'crypto';
import type { Express, Request } from 'express';
import type { FittingAccessoryCategory, FittingAccessoryItem } from './types.ts';
import {
  isFieldChanged,
  rejectIfNonOwnerModifiesIdentity,
  requirePermission,
  type SessionRecord,
} from './auth.ts';
import {
  appendAuditLog,
  createDefaultNotificationSettings,
  getStore,
  persistStore,
  pushAdminNotification,
  recordInventoryMovement,
  saveMediaDataUrl,
} from './store.ts';

function sanitizeString(input: unknown, maxLen = 400): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function getActor(req: Request): { actor: string; actorRole: string } {
  const s = (req as Request & { session?: SessionRecord }).session;
  return {
    actor: s?.username || s?.email || 'admin',
    actorRole: s?.adminRole || 'owner',
  };
}

const VALID_ACCESSORY_CATEGORIES: FittingAccessoryCategory[] = [
  'gorras',
  'sombreros',
  'gafas',
  'bolsos',
  'carteras',
  'collares',
  'pulseras',
  'aretes',
  'otros',
];

async function maybeSaveImage(input: unknown, fallback = ''): Promise<string> {
  if (typeof input === 'string' && input.startsWith('data:image/')) {
    const saved = await saveMediaDataUrl(input);
    return saved.url;
  }
  if (typeof input === 'string' && (input.startsWith('/assets/') || input.startsWith('/api/media/'))) {
    return input.trim();
  }
  return fallback;
}

export function registerOperationsRoutes(app: Express): void {
  // === 0. PUBLIC COLLECTION VIEW COUNTER (non-destructive, real metrics) ===
  app.post('/api/collections/:id/view', async (req, res) => {
    const id = sanitizeString(String(req.params.id || ''), 80);
    if (!id) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const store = await getStore();
    const col = store.collections.find((c) => c.id === id);
    if (!col) {
      res.status(404).json({ error: 'Colección no encontrada.' });
      return;
    }
    col.viewCount = (col.viewCount || 0) + 1;
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 1. INVENTORY MANAGEMENT ===
  app.get('/api/admin/inventory/state', requirePermission('inventory'), async (_req, res) => {
    const store = await getStore();
    const settings = store.notificationSettings || createDefaultNotificationSettings();
    const threshold = Math.max(1, Number(settings.lowStockThreshold) || 5);
    const products = store.products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      stock: p.stock,
      available: p.available,
      sizes: p.sizes,
      colors: p.colors,
      variantStock: p.variantStock || null,
      frontImageUrl: p.frontImageUrl,
      lowStock: p.stock > 0 && p.stock <= threshold,
      outOfStock: p.stock <= 0,
    }));
    const totalUnits = products.reduce((sum, p) => sum + Math.max(0, p.stock), 0);
    res.json({
      threshold,
      summary: {
        productsCount: products.length,
        availableCount: products.filter((p) => p.stock > 0 && p.available).length,
        lowStockCount: products.filter((p) => p.lowStock).length,
        outOfStockCount: products.filter((p) => p.outOfStock).length,
        totalUnits,
      },
      products,
      movements: (store.inventoryMovements || []).slice(0, 250),
    });
  });

  app.post('/api/admin/inventory/adjust', requirePermission('inventory'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const productId = sanitizeString(req.body?.productId, 128);
    const type = req.body?.type;
    const rawQty = Math.floor(Number(req.body?.quantity));
    const reason = sanitizeString(req.body?.reason, 240) || 'Ajuste manual de inventario';
    const size = sanitizeString(req.body?.size, 20) || undefined;
    const colorName = sanitizeString(req.body?.colorName, 60) || undefined;

    if (!['entrada', 'salida', 'ajuste'].includes(type)) {
      res.status(400).json({ error: 'Tipo de movimiento inválido.' });
      return;
    }
    if (!Number.isFinite(rawQty) || rawQty < 0 || rawQty > 100000) {
      res.status(400).json({ error: 'Cantidad inválida.' });
      return;
    }
    const product = store.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }

    const previousStock = product.stock;
    let nextStock = previousStock;
    if (type === 'entrada') nextStock = previousStock + rawQty;
    else if (type === 'salida') nextStock = previousStock - rawQty;
    else nextStock = rawQty;

    if (nextStock < 0) {
      res.status(409).json({
        error: `No se puede descontar ${rawQty} uds: solo hay ${previousStock} uds disponibles.`,
      });
      return;
    }

    const delta = nextStock - previousStock;
    product.stock = nextStock;
    product.updatedAt = new Date().toISOString();

    recordInventoryMovement(store, {
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      type,
      quantityDelta: delta,
      previousStock,
      nextStock,
      size,
      colorName,
      reason,
      actor,
    });

    const threshold = (store.notificationSettings || createDefaultNotificationSettings()).lowStockThreshold;
    if (nextStock === 0 && previousStock > 0) {
      pushAdminNotification(store, {
        type: 'out_of_stock',
        severity: 'critical',
        title: `Producto agotado: ${product.name}`,
        message: `El SKU ${product.sku} quedó en 0 unidades tras un movimiento de inventario.`,
        targetTab: 'inventory',
        targetId: product.id,
      });
    } else if (nextStock > 0 && nextStock <= threshold && previousStock > threshold) {
      pushAdminNotification(store, {
        type: 'low_stock',
        severity: 'warning',
        title: `Existencias bajas: ${product.name}`,
        message: `Quedan ${nextStock} unidades disponibles (umbral de alerta: ${threshold}).`,
        targetTab: 'inventory',
        targetId: product.id,
      });
    }

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Inventario',
      action: `inventory_${type}`,
      summary: `${product.name} (${product.sku}): ${previousStock} → ${nextStock} uds (${type})`,
    });
    await persistStore(store);
    res.json({ ok: true, product: { id: product.id, stock: product.stock } });
  });

  app.put('/api/admin/inventory/:productId/variants', requirePermission('inventory'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const product = store.products.find((p) => p.id === String(req.params.productId));
    if (!product) {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    const rawMatrix = req.body?.variantStock;
    if (!rawMatrix || typeof rawMatrix !== 'object' || Array.isArray(rawMatrix)) {
      res.status(400).json({ error: 'Matriz de variantes inválida.' });
      return;
    }
    const sanitized: Record<string, number> = {};
    let total = 0;
    for (const [k, v] of Object.entries(rawMatrix)) {
      const cleanKey = sanitizeString(k, 80);
      if (!cleanKey || !cleanKey.includes('::')) continue;
      const qty = Math.floor(Number(v));
      if (!Number.isFinite(qty) || qty < 0 || qty > 100000) {
        res.status(400).json({ error: `Cantidad inválida para variante ${cleanKey}.` });
        return;
      }
      sanitized[cleanKey] = qty;
      total += qty;
    }

    const previousStock = product.stock;
    product.variantStock = sanitized;
    product.stock = total;
    product.updatedAt = new Date().toISOString();

    recordInventoryMovement(store, {
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      type: 'ajuste',
      quantityDelta: total - previousStock,
      previousStock,
      nextStock: total,
      reason: 'Actualización de stock por talla y color',
      actor,
    });

    const threshold = (store.notificationSettings || createDefaultNotificationSettings()).lowStockThreshold;
    if (total === 0 && previousStock > 0) {
      pushAdminNotification(store, {
        type: 'out_of_stock',
        severity: 'critical',
        title: `Producto agotado: ${product.name}`,
        message: `El SKU ${product.sku} quedó en 0 unidades tras ajustar variantes.`,
        targetTab: 'inventory',
        targetId: product.id,
      });
    } else if (total > 0 && total <= threshold && previousStock > threshold) {
      pushAdminNotification(store, {
        type: 'low_stock',
        severity: 'warning',
        title: `Existencias bajas: ${product.name}`,
        message: `Quedan ${total} unidades en total (umbral: ${threshold}).`,
        targetTab: 'inventory',
        targetId: product.id,
      });
    }

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Inventario',
      action: 'inventory_variants',
      summary: `Variantes actualizadas para ${product.name}: ${previousStock} → ${total} uds`,
    });
    await persistStore(store);
    res.json({ ok: true, product: { id: product.id, stock: product.stock, variantStock: product.variantStock } });
  });

  // === 2. ADMIN NOTIFICATIONS ===
  app.get('/api/admin/notifications/state', requirePermission('notifications'), async (_req, res) => {
    const store = await getStore();
    const notifications = store.adminNotifications || [];
    const settings = store.notificationSettings || createDefaultNotificationSettings();
    res.json({
      unreadCount: notifications.filter((n) => !n.read).length,
      notifications: notifications.slice(0, 150),
      settings,
      channels: {
        emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim() || (process.env.SMTP_HOST || '').trim()),
        whatsappConfigured: Boolean(
          (process.env.WHATSAPP_WEBHOOK_URL || '').trim() &&
            (process.env.WHATSAPP_ACCESS_TOKEN || '').trim()
        ),
      },
    });
  });

  app.put('/api/admin/notifications/settings', requirePermission('notifications'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const curr = store.notificationSettings || createDefaultNotificationSettings();
    const b = req.body || {};

    store.notificationSettings = {
      lowStockThreshold: Math.max(1, Math.min(500, Math.floor(Number(b.lowStockThreshold) || curr.lowStockThreshold))),
      alertEmail: typeof b.alertEmail === 'string' ? sanitizeString(b.alertEmail, 160).toLowerCase() : curr.alertEmail,
      emailEnabled: typeof b.emailEnabled === 'boolean' ? b.emailEnabled : curr.emailEnabled,
      whatsappPhone: typeof b.whatsappPhone === 'string' ? sanitizeString(b.whatsappPhone, 40) : curr.whatsappPhone,
      whatsappEnabled: typeof b.whatsappEnabled === 'boolean' ? b.whatsappEnabled : curr.whatsappEnabled,
      notifyOnNewOrder: typeof b.notifyOnNewOrder === 'boolean' ? b.notifyOnNewOrder : curr.notifyOnNewOrder,
      notifyOnPaymentConfirmed:
        typeof b.notifyOnPaymentConfirmed === 'boolean' ? b.notifyOnPaymentConfirmed : curr.notifyOnPaymentConfirmed,
      notifyOnOrderCanceled:
        typeof b.notifyOnOrderCanceled === 'boolean' ? b.notifyOnOrderCanceled : curr.notifyOnOrderCanceled,
      notifyOnNewCustomer:
        typeof b.notifyOnNewCustomer === 'boolean' ? b.notifyOnNewCustomer : curr.notifyOnNewCustomer,
      notifyOnLowStock: typeof b.notifyOnLowStock === 'boolean' ? b.notifyOnLowStock : curr.notifyOnLowStock,
    };

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Notificaciones',
      action: 'update_settings',
      summary: `Preferencias de alertas actualizadas (umbral stock bajo: ${store.notificationSettings.lowStockThreshold} uds).`,
    });
    await persistStore(store);
    res.json({ ok: true, settings: store.notificationSettings });
  });

  app.post('/api/admin/notifications/mark-read', requirePermission('notifications'), async (req, res) => {
    const store = await getStore();
    if (!Array.isArray(store.adminNotifications)) store.adminNotifications = [];
    const id = sanitizeString(req.body?.id, 80);
    if (req.body?.all === true) {
      store.adminNotifications.forEach((n) => {
        n.read = true;
      });
    } else if (id) {
      const target = store.adminNotifications.find((n) => n.id === id);
      if (target) target.read = true;
    }
    await persistStore(store);
    res.json({ ok: true });
  });

  app.delete('/api/admin/notifications/:id', requirePermission('notifications'), async (req, res) => {
    const store = await getStore();
    const id = String(req.params.id);
    store.adminNotifications = (store.adminNotifications || []).filter((n) => n.id !== id);
    await persistStore(store);
    res.json({ ok: true });
  });

  // === 3. VIRTUAL FITTING ACCESSORIES CRUD ===
  app.get('/api/admin/fitting/accessories', requirePermission('tryon'), async (_req, res) => {
    const store = await getStore();
    const list = [...(store.fittingAccessories || [])].sort((a, b) => a.sortOrder - b.sortOrder);
    res.json({ accessories: list });
  });

  app.post('/api/admin/fitting/accessories', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const name = sanitizeString(b.name, 100);
      if (!name) {
        res.status(400).json({ error: 'El nombre del accesorio es obligatorio.' });
        return;
      }
      const category: FittingAccessoryCategory = VALID_ACCESSORY_CATEGORIES.includes(b.category)
        ? b.category
        : 'otros';
      const imageUrl = await maybeSaveImage(b.imageDataUrl || b.imageUrl, '');
      const now = new Date().toISOString();
      const acc: FittingAccessoryItem = {
        id: `accfit-${crypto.randomBytes(4).toString('hex')}`,
        productId: typeof b.productId === 'string' && b.productId ? sanitizeString(b.productId, 80) : undefined,
        name,
        category,
        imageUrl,
        description: sanitizeString(b.description, 320),
        priceCop: Math.max(0, Math.round(Number(b.priceCop) || 0)),
        colors: Array.isArray(b.colors)
          ? b.colors.map((c: unknown) => sanitizeString(c, 40)).filter(Boolean).slice(0, 12)
          : [],
        active: b.active !== false,
        sortOrder: (store.fittingAccessories || []).length + 1,
        createdAt: now,
        updatedAt: now,
      };
      if (!Array.isArray(store.fittingAccessories)) store.fittingAccessories = [];
      store.fittingAccessories.push(acc);
      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Probador Virtual',
        action: 'create_accessory',
        summary: `Accesorio agregado: ${acc.name} (${acc.category})`,
      });
      await persistStore(store);
      res.status(201).json({ accessory: acc });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando accesorio.' });
    }
  });

  app.put('/api/admin/fitting/accessories/:id', requirePermission('tryon'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const id = String(req.params.id);
      const acc = (store.fittingAccessories || []).find((a) => a.id === id);
      if (!acc) {
        res.status(404).json({ error: 'Accesorio no encontrado.' });
        return;
      }
      const b = req.body || {};
      const accIdentityChanged =
        (typeof b.name === 'string' && Boolean(b.name.trim()) && isFieldChanged(b.name, acc.name)) ||
        (typeof b.description === 'string' && isFieldChanged(b.description, acc.description));
      if (rejectIfNonOwnerModifiesIdentity(req, res, accIdentityChanged)) return;
      if (typeof b.name === 'string' && b.name.trim()) acc.name = sanitizeString(b.name, 100);
      if (VALID_ACCESSORY_CATEGORIES.includes(b.category)) acc.category = b.category;
      if (typeof b.description === 'string') acc.description = sanitizeString(b.description, 320);
      if (b.priceCop !== undefined) acc.priceCop = Math.max(0, Math.round(Number(b.priceCop) || 0));
      if (typeof b.productId === 'string') acc.productId = sanitizeString(b.productId, 80) || undefined;
      if (Array.isArray(b.colors)) {
        acc.colors = b.colors.map((c: unknown) => sanitizeString(c, 40)).filter(Boolean).slice(0, 12);
      }
      if (typeof b.active === 'boolean') acc.active = b.active;
      if (b.imageDataUrl) acc.imageUrl = await maybeSaveImage(b.imageDataUrl, acc.imageUrl);
      acc.updatedAt = new Date().toISOString();

      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Probador Virtual',
        action: 'update_accessory',
        summary: `Accesorio actualizado: ${acc.name}`,
      });
      await persistStore(store);
      res.json({ accessory: acc });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando accesorio.' });
    }
  });

  app.delete('/api/admin/fitting/accessories/:id', requirePermission('tryon'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const id = String(req.params.id);
    const list = store.fittingAccessories || [];
    const idx = list.findIndex((a) => a.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Accesorio no encontrado.' });
      return;
    }
    const [removed] = list.splice(idx, 1);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Probador Virtual',
      action: 'delete_accessory',
      summary: `Accesorio eliminado: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });
}
