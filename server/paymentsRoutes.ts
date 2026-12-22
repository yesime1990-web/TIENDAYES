import crypto from 'crypto';
import fs from 'fs/promises';
import type { Express, Request } from 'express';
import type {
  BankAccountConfig,
  OrderPaymentStatus,
  PaymentMethodConfig,
  PaymentMethodKind,
} from './types.ts';
import { requirePermission, safeCompareString, type SessionRecord } from './auth.ts';
import {
  PRIVATE_RECEIPTS_DIR,
  appendAuditLog,
  appendPaymentTransaction,
  getStore,
  isSafeId,
  persistStore,
  pushAdminNotification,
  resolveInsideDir,
  saveMediaDataUrl,
  savePrivateReceiptDataUrl,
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

const VALID_KINDS: PaymentMethodKind[] = [
  'bank_transfer',
  'deposit',
  'wallet',
  'gateway_pse',
  'gateway_card',
  'gateway_wompi',
  'gateway_mercadopago',
  'custom',
];

const VALID_PAYMENT_STATUSES: OrderPaymentStatus[] = [
  'pendiente_pago',
  'comprobante_recibido',
  'en_verificacion',
  'pago_confirmado',
  'pago_rechazado',
  'pago_vencido',
  'reembolso_solicitado',
  'reembolsado',
];

async function maybeSaveLogoOrQr(input: unknown, fallback = ''): Promise<string> {
  if (typeof input === 'string' && input.startsWith('data:image/')) {
    const saved = await saveMediaDataUrl(input);
    return saved.url;
  }
  if (typeof input === 'string' && (input.startsWith('/assets/') || input.startsWith('/api/media/'))) {
    return input.trim();
  }
  return fallback;
}

function getGatewayEnvStatus() {
  return {
    wompiConfigured: Boolean(
      (process.env.WOMPI_PUBLIC_KEY || '').trim() &&
        (process.env.WOMPI_INTEGRITY_SECRET || '').trim()
    ),
    wompiPrivateKeyConfigured: Boolean((process.env.WOMPI_PRIVATE_KEY || '').trim()),
    wompiWebhookConfigured: Boolean((process.env.WOMPI_EVENTS_SECRET || '').trim()),
    mercadopagoConfigured: Boolean((process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim()),
    envBankFallbackConfigured: Boolean((process.env.BANK_TRANSFER_INFO || '').trim()),
  };
}

function getWompiPrep(store: Awaited<ReturnType<typeof getStore>>) {
  return {
    enabled: Boolean(store.wompiPreparation?.enabled),
    environment: store.wompiPreparation?.environment === 'production' ? 'production' as const : 'sandbox' as const,
    publicKeyPlaceholder: store.wompiPreparation?.publicKeyPlaceholder || '',
    redirectUrl: store.wompiPreparation?.redirectUrl || '',
    updatedAt: store.wompiPreparation?.updatedAt || '',
  };
}

export function buildPublicPaymentsPayload(store: Awaited<ReturnType<typeof getStore>>) {
  const activeAccounts = [...(store.bankAccounts || [])]
    .filter((a) => a.active)
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  const accountMap = new Map(activeAccounts.map((a) => [a.id, a]));
  const gateways = getGatewayEnvStatus();
  const wompiPrep = getWompiPrep(store);

  const activeMethods = [...(store.paymentMethods || [])]
    .filter((m) => m.active)
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999))
    .map((m) => {
      const isGateway = m.kind.startsWith('gateway_');
      const gatewayReady =
        m.kind === 'gateway_mercadopago' || m.provider === 'mercadopago'
          ? gateways.mercadopagoConfigured
          : isGateway
          ? gateways.wompiConfigured && wompiPrep.enabled
          : true;
      return {
        ...m,
        accounts: (m.accountIds || [])
          .map((id) => accountMap.get(id))
          .filter((x): x is BankAccountConfig => Boolean(x)),
        gatewayReady,
      };
    })
    // Hide unconfigured online payment buttons from shoppers until credentials are active
    .filter((m) => !m.kind.startsWith('gateway_') || m.gatewayReady);

  return {
    methods: activeMethods,
    accounts: activeAccounts,
    gateways,
  };
}

export function registerPaymentsRoutes(app: Express): void {
  // Public catalog of active payment methods & published bank/wallet accounts
  app.get('/api/payments/public', async (_req, res) => {
    const store = await getStore();
    res.json(buildPublicPaymentsPayload(store));
  });

  // Public receipt upload tied to orderId + paymentReference + customerEmail verification
  // IMPORTANT: Uploading a receipt NEVER confirms payment automatically!
  app.post('/api/payments/receipt', async (req, res) => {
    try {
      const orderId = sanitizeString(req.body?.orderId, 128);
      const paymentReference = sanitizeString(req.body?.paymentReference, 80);
      const customerEmail = sanitizeString(req.body?.customerEmail, 160).toLowerCase();
      const note = sanitizeString(req.body?.note, 400);
      const originalName = sanitizeString(req.body?.originalName, 140) || 'comprobante';
      const fileDataUrl = req.body?.fileDataUrl;

      if (!isSafeId(orderId) || !paymentReference || !customerEmail) {
        res.status(400).json({ error: 'Faltan datos del pedido para asociar el comprobante.' });
        return;
      }

      const store = await getStore();
      const order = store.orders.find((o) => o.id === orderId);
      if (
        !order ||
        !safeCompareString(order.paymentReference, paymentReference) ||
        !safeCompareString(order.customerEmail.toLowerCase(), customerEmail)
      ) {
        res.status(403).json({ error: 'No se pudo validar la pertenencia del pedido.' });
        return;
      }

      const saved = await savePrivateReceiptDataUrl(fileDataUrl);
      const now = new Date().toISOString();
      const receiptId = `rcp_${crypto.randomBytes(6).toString('hex')}`;

      store.paymentReceipts.unshift({
        id: receiptId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentReference: order.paymentReference,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        methodName: order.paymentSnapshot?.methodName || order.paymentMethod,
        amountCop: order.totalCop,
        filename: saved.filename,
        originalName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        note: note || undefined,
        status: 'comprobante_recibido',
        uploadedAt: now,
      });

      order.receiptId = receiptId;
      order.paymentStatus = 'comprobante_recibido';
      order.gatewayMessage =
        'Comprobante recibido correctamente. Tu pago queda PENDIENTE DE VERIFICACIÓN manual antes de confirmar y despachar el pedido.';
      order.updatedAt = now;
      if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
      order.statusHistory.push({
        status: order.status,
        note: `Comprobante cargado por el cliente (${originalName}). Pendiente de revisión.`,
        actor: order.customerEmail,
        at: now,
      });

      appendPaymentTransaction(store, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentReference: order.paymentReference,
        methodName: order.paymentSnapshot?.methodName || order.paymentMethod,
        methodKind: order.paymentSnapshot?.methodKind || 'bank_transfer',
        amountCop: order.totalCop,
        currency: 'COP',
        status: 'comprobante_recibido',
        actor: order.customerEmail,
        source: 'receipt_upload',
        detail: `Comprobante adjunto (${originalName}, ${Math.round(saved.sizeBytes / 1024)} KB). En espera de verificación manual.`,
      });

      await persistStore(store);

      res.status(201).json({
        ok: true,
        receiptId,
        paymentStatus: order.paymentStatus,
        message:
          'Recibimos tu comprobante de pago. Nuestro equipo lo verificará manualmente antes de confirmar tu pedido.',
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo cargar el comprobante.',
      });
    }
  });

  // --- ADMIN: Full Payments & Accounts State ---
  app.get('/api/admin/payments/state', requirePermission('payments'), async (_req, res) => {
    const store = await getStore();
    const safeReceipts = (store.paymentReceipts || []).map(
      ({ filename: _fn, ...rest }) => rest
    );
    res.json({
      methods: [...(store.paymentMethods || [])].sort((a, b) => a.sortOrder - b.sortOrder),
      accounts: [...(store.bankAccounts || [])].sort((a, b) => a.sortOrder - b.sortOrder),
      receipts: safeReceipts,
      transactions: (store.paymentTransactions || []).slice(0, 200),
      gateways: getGatewayEnvStatus(),
      wompiPreparation: getWompiPrep(store),
      orders: store.orders.slice(0, 100).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        paymentReference: o.paymentReference,
        customerName: o.customerName,
        customerEmail: o.customerEmail,
        totalCop: o.totalCop,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        status: o.status,
        hasReceipt: Boolean(o.receiptId),
        paymentSnapshot: o.paymentSnapshot,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      })),
    });
  });

  // --- ADMIN: Non-secret Wompi Colombia Preparation Settings (no private keys stored in DB) ---
  app.put('/api/admin/payments/gateways/wompi', requirePermission('payments'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const b = req.body || {};
    const gateways = getGatewayEnvStatus();
    const nextEnabled = Boolean(b.enabled);

    if (nextEnabled && !gateways.wompiConfigured) {
      res.status(400).json({
        error:
          'Wompi aún no puede activarse porque faltan las variables seguras del servidor (WOMPI_PUBLIC_KEY y WOMPI_INTEGRITY_SECRET).',
      });
      return;
    }

    const rawRedirect = sanitizeString(b.redirectUrl, 240);
    const safeRedirect =
      !rawRedirect || /^https?:\/\//i.test(rawRedirect) || rawRedirect.startsWith('/')
        ? rawRedirect
        : '';

    store.wompiPreparation = {
      enabled: nextEnabled,
      environment: b.environment === 'production' ? 'production' : 'sandbox',
      publicKeyPlaceholder: sanitizeString(b.publicKeyPlaceholder, 140),
      redirectUrl: safeRedirect,
      updatedAt: new Date().toISOString(),
    };

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pagos y Finanzas',
      action: 'update_wompi_prep',
      summary: `Preparación Wompi actualizada (${store.wompiPreparation.environment}, ${nextEnabled ? 'activa' : 'desactivada'}).`,
    });
    await persistStore(store);
    res.json({ ok: true, wompiPreparation: store.wompiPreparation });
  });

  // --- ADMIN: Payment Methods CRUD ---
  app.post('/api/admin/payments/methods', requirePermission('payments'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const name = sanitizeString(b.name, 80);
      if (!name) {
        res.status(400).json({ error: 'El nombre del medio de pago es obligatorio.' });
        return;
      }
      const id = `pm-${crypto.randomBytes(4).toString('hex')}`;
      const code =
        sanitizeString(b.code, 40).toLowerCase().replace(/[^a-z0-9_]+/g, '_') ||
        name.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const logoUrl = await maybeSaveLogoOrQr(b.logoDataUrl || b.logoUrl, '');
      const kind: PaymentMethodKind = VALID_KINDS.includes(b.kind) ? b.kind : 'custom';
      const now = new Date().toISOString();

      const method: PaymentMethodConfig = {
        id,
        code,
        name,
        kind,
        provider: ['wompi', 'mercadopago', 'manual', 'custom'].includes(b.provider)
          ? b.provider
          : kind.startsWith('gateway_')
          ? 'wompi'
          : 'manual',
        description: sanitizeString(b.description, 240),
        logoUrl: logoUrl || undefined,
        instructions: sanitizeString(b.instructions, 600),
        buyerMessage: sanitizeString(b.buyerMessage, 300),
        conditions: sanitizeString(b.conditions, 300),
        requiresReceipt: Boolean(b.requiresReceipt),
        featured: Boolean(b.featured),
        active: b.active !== false,
        sortOrder: store.paymentMethods.length + 1,
        accountIds: Array.isArray(b.accountIds)
          ? b.accountIds.filter((x: unknown) => typeof x === 'string')
          : [],
        createdAt: now,
        updatedAt: now,
      };
      store.paymentMethods.push(method);
      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Pagos y Finanzas',
        action: 'create_payment_method',
        summary: `Medio de pago creado: ${method.name}`,
      });
      await persistStore(store);
      res.status(201).json({ method });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando medio de pago.' });
    }
  });

  app.put('/api/admin/payments/methods/reorder', requirePermission('payments'), async (req, res) => {
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    orderedIds.forEach((id: string, idx: number) => {
      const m = store.paymentMethods.find((x) => x.id === id);
      if (m) m.sortOrder = idx + 1;
    });
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pagos y Finanzas',
      action: 'reorder_payment_methods',
      summary: 'Orden de medios de pago actualizado.',
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  app.put('/api/admin/payments/methods/:id', requirePermission('payments'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const m = store.paymentMethods.find((x) => x.id === id);
      if (!m) {
        res.status(404).json({ error: 'Medio de pago no encontrado.' });
        return;
      }
      const b = req.body || {};
      if (typeof b.name === 'string' && b.name.trim()) m.name = sanitizeString(b.name, 80);
      if (VALID_KINDS.includes(b.kind)) m.kind = b.kind;
      if (['wompi', 'mercadopago', 'manual', 'custom'].includes(b.provider)) m.provider = b.provider;
      if (typeof b.description === 'string') m.description = sanitizeString(b.description, 240);
      if (typeof b.instructions === 'string') m.instructions = sanitizeString(b.instructions, 600);
      if (typeof b.buyerMessage === 'string') m.buyerMessage = sanitizeString(b.buyerMessage, 300);
      if (typeof b.conditions === 'string') m.conditions = sanitizeString(b.conditions, 300);
      if (typeof b.requiresReceipt === 'boolean') m.requiresReceipt = b.requiresReceipt;
      if (typeof b.featured === 'boolean') m.featured = b.featured;
      if (typeof b.active === 'boolean') m.active = b.active;
      if (Array.isArray(b.accountIds)) {
        const validIds = new Set(store.bankAccounts.map((a) => a.id));
        m.accountIds = b.accountIds.filter((x: unknown): x is string => typeof x === 'string' && validIds.has(x));
      }
      if (b.clearLogo === true) m.logoUrl = undefined;
      else if (b.logoDataUrl) m.logoUrl = await maybeSaveLogoOrQr(b.logoDataUrl, m.logoUrl || '');
      m.updatedAt = new Date().toISOString();

      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Pagos y Finanzas',
        action: 'update_payment_method',
        summary: `Medio de pago actualizado: ${m.name}`,
      });
      await persistStore(store);
      res.json({ method: m });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando medio de pago.' });
    }
  });

  app.delete('/api/admin/payments/methods/:id', requirePermission('payments'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.paymentMethods.findIndex((x) => x.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Medio de pago no encontrado.' });
      return;
    }
    const [removed] = store.paymentMethods.splice(idx, 1);
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pagos y Finanzas',
      action: 'delete_payment_method',
      summary: `Medio de pago eliminado: ${removed.name}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // --- ADMIN: Bank Accounts & Digital Wallets CRUD ---
  app.post('/api/admin/payments/accounts', requirePermission('payments'), async (req, res) => {
    try {
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const b = req.body || {};
      const entityName = sanitizeString(b.entityName, 80);
      const accountNumber = sanitizeString(b.accountNumber, 80);
      const holderName = sanitizeString(b.holderName, 120);
      if (!entityName || !accountNumber || !holderName) {
        res.status(400).json({ error: 'Entidad, número de cuenta/billetera y titular son obligatorios.' });
        return;
      }
      const logoUrl = await maybeSaveLogoOrQr(b.logoDataUrl, '');
      const qrImageUrl = await maybeSaveLogoOrQr(b.qrDataUrl, '');
      const now = new Date().toISOString();
      const account: BankAccountConfig = {
        id: `acc-${crypto.randomBytes(4).toString('hex')}`,
        kind: b.kind === 'wallet' ? 'wallet' : 'bank',
        entityName,
        accountType: sanitizeString(b.accountType, 60) || (b.kind === 'wallet' ? 'Billetera digital' : 'Ahorros'),
        accountNumber,
        holderName,
        holderDocType: sanitizeString(b.holderDocType, 20) || 'CC',
        holderDocNumber: sanitizeString(b.holderDocNumber, 40),
        businessName: sanitizeString(b.businessName, 120) || undefined,
        logoUrl: logoUrl || undefined,
        qrImageUrl: qrImageUrl || undefined,
        instructions: sanitizeString(b.instructions, 500) || undefined,
        additionalInfo: sanitizeString(b.additionalInfo, 400) || undefined,
        active: b.active !== false,
        sortOrder: store.bankAccounts.length + 1,
        createdAt: now,
        updatedAt: now,
      };
      store.bankAccounts.push(account);
      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Pagos y Finanzas',
        action: 'create_bank_account',
        summary: `Cuenta/billetera registrada: ${account.entityName} (${account.accountType})`,
      });
      await persistStore(store);
      res.status(201).json({ account });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando cuenta.' });
    }
  });

  app.put('/api/admin/payments/accounts/:id', requirePermission('payments'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const store = await getStore();
      const { actor, actorRole } = getActor(req);
      const a = store.bankAccounts.find((x) => x.id === id);
      if (!a) {
        res.status(404).json({ error: 'Cuenta no encontrada.' });
        return;
      }
      const b = req.body || {};
      if (b.kind === 'wallet' || b.kind === 'bank') a.kind = b.kind;
      if (typeof b.entityName === 'string' && b.entityName.trim()) a.entityName = sanitizeString(b.entityName, 80);
      if (typeof b.accountType === 'string') a.accountType = sanitizeString(b.accountType, 60);
      if (typeof b.accountNumber === 'string' && b.accountNumber.trim()) a.accountNumber = sanitizeString(b.accountNumber, 80);
      if (typeof b.holderName === 'string' && b.holderName.trim()) a.holderName = sanitizeString(b.holderName, 120);
      if (typeof b.holderDocType === 'string') a.holderDocType = sanitizeString(b.holderDocType, 20);
      if (typeof b.holderDocNumber === 'string') a.holderDocNumber = sanitizeString(b.holderDocNumber, 40);
      if (typeof b.businessName === 'string') a.businessName = sanitizeString(b.businessName, 120) || undefined;
      if (typeof b.instructions === 'string') a.instructions = sanitizeString(b.instructions, 500) || undefined;
      if (typeof b.additionalInfo === 'string') a.additionalInfo = sanitizeString(b.additionalInfo, 400) || undefined;
      if (typeof b.active === 'boolean') a.active = b.active;
      if (b.clearLogo === true) a.logoUrl = undefined;
      else if (b.logoDataUrl) a.logoUrl = await maybeSaveLogoOrQr(b.logoDataUrl, a.logoUrl || '');
      if (b.clearQr === true) a.qrImageUrl = undefined;
      else if (b.qrDataUrl) a.qrImageUrl = await maybeSaveLogoOrQr(b.qrDataUrl, a.qrImageUrl || '');
      a.updatedAt = new Date().toISOString();

      appendAuditLog(store, {
        actor,
        actorRole,
        module: 'Pagos y Finanzas',
        action: 'update_bank_account',
        summary: `Cuenta actualizada: ${a.entityName} (los pedidos previos conservan su copia histórica).`,
      });
      await persistStore(store);
      res.json({ account: a });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando cuenta.' });
    }
  });

  app.delete('/api/admin/payments/accounts/:id', requirePermission('payments'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const idx = store.bankAccounts.findIndex((x) => x.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }
    const [removed] = store.bankAccounts.splice(idx, 1);
    store.paymentMethods.forEach((m) => {
      m.accountIds = (m.accountIds || []).filter((x) => x !== id);
    });
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pagos y Finanzas',
      action: 'delete_bank_account',
      summary: `Cuenta eliminada: ${removed.entityName}`,
    });
    await persistStore(store);
    res.json({ ok: true });
  });

  // --- ADMIN: Private Receipt Viewing & Verification ---
  app.get('/api/admin/payments/receipts/:id/file', requirePermission('payments'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const receipt = store.paymentReceipts.find((r) => r.id === id);
    if (!receipt) {
      res.status(404).json({ error: 'Comprobante no encontrado.' });
      return;
    }
    const fullPath = resolveInsideDir(PRIVATE_RECEIPTS_DIR, receipt.filename);
    if (!fullPath) {
      res.status(403).json({ error: 'Ruta de comprobante inválida.' });
      return;
    }
    try {
      await fs.access(fullPath);
      res.setHeader('Content-Type', receipt.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(fullPath);
    } catch {
      res.status(404).json({ error: 'Archivo de comprobante no encontrado en bóveda.' });
    }
  });

  app.patch('/api/admin/payments/receipts/:id/review', requirePermission('payments'), async (req, res) => {
    const id = String(req.params.id);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const receipt = store.paymentReceipts.find((r) => r.id === id);
    if (!receipt) {
      res.status(404).json({ error: 'Comprobante no encontrado.' });
      return;
    }
    const status = req.body?.status;
    if (!['en_verificacion', 'pago_confirmado', 'pago_rechazado'].includes(status)) {
      res.status(400).json({ error: 'Estado de revisión inválido.' });
      return;
    }
    const reviewNote = sanitizeString(req.body?.reviewNote, 400);
    const now = new Date().toISOString();
    receipt.status = status;
    receipt.reviewedBy = actor;
    receipt.reviewedAt = now;
    receipt.reviewNote = reviewNote || undefined;

    const order = store.orders.find((o) => o.id === receipt.orderId);
    if (order) {
      order.paymentStatus = status;
      order.paymentVerifiedBy = actor;
      order.paymentVerifiedAt = now;
      if (status === 'pago_confirmado' && order.status === 'pendiente_pago') {
        order.status = 'confirmado';
      }
      if (status === 'pago_confirmado') {
        pushAdminNotification(store, {
          type: 'payment_confirmed',
          severity: 'success',
          title: `Pago verificado: ${order.orderNumber}`,
          message: `Comprobante aprobado por ${actor} ($${order.totalCop.toLocaleString('es-CO')} COP).`,
          targetTab: 'payments',
          targetId: order.id,
        });
      }
      order.gatewayMessage =
        status === 'pago_confirmado'
          ? `Pago verificado manualmente por ${actor}.`
          : status === 'pago_rechazado'
          ? `Comprobante rechazado: ${reviewNote || 'Verifica el soporte enviado.'}`
          : 'Comprobante en verificación manual.';
      order.updatedAt = now;
      if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
      order.statusHistory.push({
        status: order.status,
        note: `Revisión de comprobante: ${status}${reviewNote ? ` — ${reviewNote}` : ''}`,
        actor,
        at: now,
      });

      appendPaymentTransaction(store, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentReference: order.paymentReference,
        methodName: order.paymentSnapshot?.methodName || order.paymentMethod,
        methodKind: order.paymentSnapshot?.methodKind || 'bank_transfer',
        amountCop: order.totalCop,
        currency: 'COP',
        status,
        actor,
        source: 'admin',
        detail: reviewNote || `Estado de comprobante actualizado a ${status}`,
      });
    }

    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pagos y Finanzas',
      action: 'review_receipt',
      summary: `Comprobante ${receipt.orderNumber} marcado como ${status}.`,
    });
    await persistStore(store);
    res.json({ ok: true, status });
  });

  // --- ADMIN: Update Order Payment Status (All 8 statuses including refunds & expiry) ---
  app.patch('/api/admin/payments/orders/:orderId/status', requirePermission('payments'), async (req, res) => {
    const orderId = String(req.params.orderId);
    const store = await getStore();
    const { actor, actorRole } = getActor(req);
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }
    const paymentStatus = req.body?.paymentStatus as OrderPaymentStatus;
    if (!VALID_PAYMENT_STATUSES.includes(paymentStatus)) {
      res.status(400).json({ error: 'Estado de pago no permitido.' });
      return;
    }
    const note = sanitizeString(req.body?.note, 400);
    const cancelOrder = req.body?.orderStatus === 'cancelado';
    const now = new Date().toISOString();
    order.paymentStatus = paymentStatus;
    order.paymentVerifiedBy = actor;
    order.paymentVerifiedAt = now;
    if (cancelOrder) {
      order.status = 'cancelado';
    } else if (paymentStatus === 'pago_confirmado' && order.status === 'pendiente_pago') {
      order.status = 'confirmado';
    }
    if (paymentStatus === 'pago_confirmado') {
      pushAdminNotification(store, {
        type: 'payment_confirmed',
        severity: 'success',
        title: `Pago confirmado: ${order.orderNumber}`,
        message: `Actualizado por ${actor} ($${order.totalCop.toLocaleString('es-CO')} COP).`,
        targetTab: 'payments',
        targetId: order.id,
      });
    }
    order.updatedAt = now;
    if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
    order.statusHistory.push({
      status: order.status,
      note: `Pago actualizado a ${paymentStatus}${note ? ` — ${note}` : ''}`,
      actor,
      at: now,
    });

    appendPaymentTransaction(store, {
      orderId: order.id,
      orderNumber: order.orderNumber,
      paymentReference: order.paymentReference,
      methodName: order.paymentSnapshot?.methodName || order.paymentMethod,
      methodKind: order.paymentSnapshot?.methodKind || 'custom',
      amountCop: order.totalCop,
      currency: 'COP',
      status: paymentStatus,
      actor,
      source: paymentStatus === 'reembolsado' || paymentStatus === 'reembolso_solicitado' ? 'refund' : 'admin',
      detail: note || `Estado actualizado manualmente a ${paymentStatus}.`,
    });
    appendAuditLog(store, {
      actor,
      actorRole,
      module: 'Pagos y Finanzas',
      action: 'update_order_payment_status',
      summary: `Pedido ${order.orderNumber}: estado de pago ${paymentStatus}`,
    });
    await persistStore(store);
    res.json({ ok: true, paymentStatus });
  });
}
