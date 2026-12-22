import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Landmark,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import type {
  CartItem,
  IntegrationStatus,
  Order,
  PublicPaymentMethod,
  PublicPaymentsPayload,
  UserProfile,
} from '../types';
import {
  COLOMBIA_DEPARTMENTS,
  PAYMENT_STATUS_LABELS,
  formatCop,
  isSafeMediaUrl,
} from '../lib/format';
import { apiRequest } from '../lib/api';
import { useStoreTexts } from '../lib/storeTexts';
import { readFileAsDataUrl } from './admin/adminTypes';
import type { AppliedPromo } from './CartDrawer';

interface CheckoutModalProps {
  open: boolean;
  items: CartItem[];
  user: UserProfile | null;
  integrations: IntegrationStatus;
  payments?: PublicPaymentsPayload;
  freeShippingThresholdCop: number;
  standardShippingCop: number;
  appliedPromo: AppliedPromo | null;
  onApplyPromo: (promo: AppliedPromo | null) => void;
  onClose: () => void;
  onOrderCreated: (order: Order) => void;
}

function getMethodIcon(kind: PublicPaymentMethod['kind']) {
  if (kind === 'wallet') return <Smartphone className="w-4 h-4 text-[#1A1A1A] shrink-0" strokeWidth={1.6} />;
  if (kind === 'bank_transfer' || kind === 'deposit') {
    return <Landmark className="w-4 h-4 text-[#1A1A1A] shrink-0" strokeWidth={1.6} />;
  }
  return <CreditCard className="w-4 h-4 text-[#1A1A1A] shrink-0" strokeWidth={1.6} />;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  open,
  items,
  user,
  integrations,
  payments,
  freeShippingThresholdCop,
  standardShippingCop,
  appliedPromo,
  onApplyPromo,
  onClose,
  onOrderCreated,
}) => {
  const { tx, tAttr } = useStoreTexts();
  const activeMethods = useMemo<PublicPaymentMethod[]>(() => {
    const list = (payments?.methods || []).filter(
      (m) => m.active && (!m.kind.startsWith('gateway_') || m.gatewayReady)
    );
    if (list.length > 0) return list;
    return [
      {
        id: 'fallback-transfer',
        code: 'transferencia',
        name: 'Transferencia bancaria',
        kind: 'bank_transfer',
        provider: 'manual',
        description: 'Verificación manual en taller',
        instructions: 'Adjunta tu comprobante después de confirmar el pedido.',
        buyerMessage: 'Verificación manual antes del despacho.',
        conditions: '',
        requiresReceipt: true,
        featured: true,
        active: true,
        sortOrder: 1,
        accountIds: [],
        accounts: [],
        gatewayReady: true,
        createdAt: '',
      },
    ];
  }, [payments?.methods]);

  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerDocument, setCustomerDocument] = useState('');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [department, setDepartment] = useState('Bogotá D.C.');
  const [city, setCity] = useState(user?.city || 'Bogotá');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [gatewayNotice, setGatewayNotice] = useState<string | null>(null);

  // Copy & receipt upload state after order creation
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptNote, setReceiptNote] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptStatus, setReceiptStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!selectedMethodId && activeMethods.length > 0) {
      const preferred = activeMethods.find((m) => m.featured) || activeMethods[0];
      setSelectedMethodId(preferred.id);
      setSelectedAccountId(preferred.accounts?.[0]?.id || '');
    }
  }, [activeMethods, selectedMethodId]);

  if (!open) return null;

  const selectedMethod =
    activeMethods.find((m) => m.id === selectedMethodId) || activeMethods[0];
  const subtotal = items.reduce((s, i) => s + i.unitPriceCop * i.quantity, 0);
  const discountCop = appliedPromo ? Math.min(subtotal, appliedPromo.discountCop) : 0;
  const discountedSubtotal = Math.max(0, subtotal - discountCop);
  const shipping = discountedSubtotal >= freeShippingThresholdCop ? 0 : standardShippingCop;
  const total = discountedSubtotal + shipping;

  const handleSelectMethod = (method: PublicPaymentMethod) => {
    setSelectedMethodId(method.id);
    setSelectedAccountId(method.accounts?.[0]?.id || '');
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setPromoMsg(null);
    try {
      const res = await apiRequest<{ valid: boolean; discountCop: number; message: string }>(
        '/api/promotions/validate',
        {
          method: 'POST',
          body: JSON.stringify({
            code,
            items: items.map((it) => ({
              productId: it.productId,
              quantity: it.quantity,
              isCustom: Boolean(it.customDesign),
            })),
          }),
        }
      );
      if (res.valid) {
        onApplyPromo({ code, discountCop: res.discountCop, message: res.message });
        setPromoInput('');
      } else {
        setPromoMsg(res.message || 'Código inválido.');
      }
    } catch (err) {
      setPromoMsg(err instanceof Error ? err.message : 'Error validando código.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setGatewayNotice(null);
    setReceiptStatus(null);

    try {
      const { order } = await apiRequest<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerDocument,
          customerEmail,
          customerPhone,
          department,
          city,
          address,
          notes,
          paymentMethodId: selectedMethod?.id,
          paymentMethod: selectedMethod?.code || 'transferencia',
          bankAccountId: selectedAccountId || undefined,
          promoCode: appliedPromo?.code || undefined,
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            size: item.size,
            colorName: item.colorName,
            colorHex: item.colorHex,
            designId: item.designId,
            designTitle: item.designTitle,
            customDesign: item.customDesign,
          })),
        }),
      });

      setCreatedOrder(order);
      onOrderCreated(order);

      try {
        const paySession = await apiRequest<{ message?: string }>('/api/payments/create-session', {
          method: 'POST',
          body: JSON.stringify({ orderId: order.id }),
        });
        setGatewayNotice(paySession.message || order.gatewayMessage || null);
      } catch (payErr) {
        setGatewayNotice(
          payErr instanceof Error
            ? payErr.message
            : 'Pasarela electrónica pendiente de configurar en el servidor.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar el pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiptUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createdOrder || !receiptFile) return;
    if (receiptFile.size > 6 * 1024 * 1024) {
      setReceiptStatus({ ok: false, msg: 'El archivo no puede superar los 6 MB.' });
      return;
    }
    setUploadingReceipt(true);
    setReceiptStatus(null);
    try {
      const fileDataUrl = await readFileAsDataUrl(receiptFile);
      const res = await apiRequest<{ ok: boolean; paymentStatus: Order['paymentStatus']; message: string }>(
        '/api/payments/receipt',
        {
          method: 'POST',
          body: JSON.stringify({
            orderId: createdOrder.id,
            paymentReference: createdOrder.paymentReference,
            customerEmail: createdOrder.customerEmail,
            originalName: receiptFile.name,
            note: receiptNote.trim(),
            fileDataUrl,
          }),
        }
      );
      setCreatedOrder({
        ...createdOrder,
        paymentStatus: res.paymentStatus,
        gatewayMessage: res.message,
      });
      setReceiptFile(null);
      setReceiptNote('');
      setReceiptStatus({ ok: true, msg: res.message });
    } catch (err) {
      setReceiptStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo subir el comprobante.',
      });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const snap = createdOrder?.paymentSnapshot;
  const isManualOrder =
    snap?.methodKind === 'bank_transfer' ||
    snap?.methodKind === 'deposit' ||
    snap?.methodKind === 'wallet' ||
    snap?.methodKind === 'custom' ||
    snap?.requiresReceipt;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-6">
      <div className="fixed inset-0 bg-[#1A1A1A]/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-[1040px] h-full md:h-auto md:max-h-[92vh] bg-[#F6E8D4] border border-[#D8C1A3] overflow-y-auto">
        <div className="sticky top-0 z-20 bg-[#F6E8D4] px-6 py-4 border-b border-[#D8C1A3] flex items-center justify-between">
          <div>
            <p {...tAttr('checkout.eyebrow')} className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438]">
              {tx('checkout.eyebrow', 'Checkout Colombia')}
            </p>
            <h2 {...tAttr('checkout.title')} className="font-serif text-2xl text-[#1A1A1A]">
              {tx('checkout.title', 'Finalizar pedido YES')}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[#1A1A1A] hover:bg-[#E5D2B7] cursor-pointer">
            <X className="w-5 h-5" strokeWidth={1.6} />
          </button>
        </div>

        {createdOrder ? (
          <div className="p-6 md:p-9 space-y-6">
            <div className="flex items-start gap-3 pb-5 border-b border-[#D8C1A3]">
              <CheckCircle2 className="w-6 h-6 text-[#1A1A1A] shrink-0 mt-0.5" strokeWidth={1.6} />
              <div className="flex-1">
                <p className="text-[11px] font-mono tracking-[0.14em] uppercase text-[#4F4438]">
                  Pedido registrado · Referencia {createdOrder.paymentReference}
                </p>
                <h3 className="font-serif text-3xl text-[#1A1A1A] mt-1">
                  Orden {createdOrder.orderNumber}
                </h3>
                <p className="text-[14px] text-[#4F4438] mt-2">
                  Estado de pago:{' '}
                  <strong className="text-[#1A1A1A]">
                    {PAYMENT_STATUS_LABELS[createdOrder.paymentStatus] || createdOrder.paymentStatus}
                  </strong>{' '}
                  · Total: <span className="font-mono font-medium">{formatCop(createdOrder.totalCop)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(createdOrder.paymentReference, 'ref')}
                className="px-3 py-1.5 border border-[#D8C1A3] text-[11px] uppercase tracking-[0.08em] flex items-center gap-1.5 hover:border-[#0B4D5C] cursor-pointer shrink-0"
              >
                {copiedKey === 'ref' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'ref' ? 'Copiada' : 'Copiar ref.'}
              </button>
            </div>

            <div className="p-4 bg-[#EFE0C9] border border-[#D8C1A3] flex items-start gap-3 text-[13px] text-[#1A1A1A]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C4512E]" />
              <div>
                <p className="font-medium">
                  Medio seleccionado: {snap?.methodName || createdOrder.paymentMethod.toUpperCase()}
                </p>
                <p className="mt-1 leading-relaxed text-[#4F4438]">
                  {gatewayNotice || createdOrder.gatewayMessage}
                </p>
              </div>
            </div>

            {/* Frozen bank/wallet snapshot + QR + Copy account number */}
            {snap?.account && (
              <div className="p-5 border border-[#0B4D5C] bg-white grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                <div className={`${snap.account.qrImageUrl && isSafeMediaUrl(snap.account.qrImageUrl) ? 'md:col-span-8' : 'md:col-span-12'} space-y-2 text-[13px]`}>
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">
                    Datos de la cuenta ({snap.account.kind === 'wallet' ? 'Billetera digital' : 'Cuenta bancaria'})
                  </p>
                  <p className="font-serif text-2xl text-[#1A1A1A]">{snap.account.entityName}</p>
                  <p className="text-[#4F4438]">
                    Tipo: <strong>{snap.account.accountType}</strong>
                  </p>
                  <div className="flex flex-wrap items-center gap-3 py-2 px-3 bg-[#EFE0C9] border border-[#D8C1A3]">
                    <span className="font-mono text-base font-semibold text-[#1A1A1A] tracking-wide">
                      {snap.account.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(snap.account!.accountNumber, 'acc')}
                      className="ml-auto px-3 py-1 bg-[#0B4D5C] text-[#F6E8D4] text-[11px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedKey === 'acc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'acc' ? 'Copiado' : 'Copiar número'}
                    </button>
                  </div>
                  <p className="text-[#4F4438]">
                    Titular: <strong>{snap.account.holderName}</strong>
                    {snap.account.holderDocNumber && (
                      <span> · {snap.account.holderDocType} {snap.account.holderDocNumber}</span>
                    )}
                  </p>
                  {snap.account.businessName && (
                    <p className="text-[#4F4438]">Nombre comercial: {snap.account.businessName}</p>
                  )}
                  {snap.account.instructions && (
                    <p className="text-[12.5px] text-[#4F4438] pt-1 border-t border-[#D8C1A3]">
                      {snap.account.instructions}
                    </p>
                  )}
                  {snap.account.additionalInfo && (
                    <p className="text-[12px] text-[#4F4438]">{snap.account.additionalInfo}</p>
                  )}
                </div>
                {snap.account.qrImageUrl && isSafeMediaUrl(snap.account.qrImageUrl) && (
                  <div className="md:col-span-4 flex flex-col items-center p-3 border border-[#D8C1A3] bg-[#F6E8D4]">
                    <img
                      src={snap.account.qrImageUrl}
                      alt={`Código QR ${snap.account.entityName}`}
                      className="w-40 h-40 object-contain"
                    />
                    <span className="mt-2 text-[10.5px] uppercase tracking-[0.12em] text-[#4F4438]">
                      Escanea para pagar
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Receipt upload form for manual/bank/wallet payments */}
            {isManualOrder && (
              <form onSubmit={handleReceiptUpload} className="p-5 bg-[#EFE0C9] border border-[#D8C1A3] space-y-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#1A1A1A] uppercase tracking-[0.1em]">
                  <Upload className="w-4 h-4" />
                  Subir comprobante de pago (imagen o PDF)
                </div>
                <p className="text-[12px] text-[#4F4438]">
                  Al adjuntar tu comprobante, el pedido cambia a <strong>Comprobante recibido</strong>. Un miembro del equipo verificará el ingreso antes de confirmar el pago y despachar.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="file"
                    required
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                    className="bg-[#F6E8D4] border border-[#D8C1A3] px-3 py-2 text-[12px] file:mr-3 file:border-0 file:bg-[#0B4D5C] file:text-white file:px-3 file:py-1 file:text-[11px] file:uppercase file:cursor-pointer"
                  />
                  <input
                    type="text"
                    value={receiptNote}
                    onChange={(e) => setReceiptNote(e.target.value)}
                    placeholder="Nota opcional (últimos 4 dígitos, fecha u hora)"
                    className="bg-[#F6E8D4] border border-[#D8C1A3] px-3 py-2 text-[12.5px]"
                  />
                </div>
                {receiptStatus && (
                  <p
                    className={`p-3 text-[12.5px] border ${
                      receiptStatus.ok
                        ? 'bg-white border-[#0B4D5C] text-[#1A1A1A]'
                        : 'bg-[#FBF3ED] border-[#C99B79] text-[#7A2D16]'
                    }`}
                  >
                    {receiptStatus.msg}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={!receiptFile || uploadingReceipt}
                  className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11.5px] tracking-[0.12em] uppercase disabled:opacity-50 cursor-pointer"
                >
                  {uploadingReceipt ? 'Enviando comprobante...' : 'Enviar comprobante para verificación'}
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[13px]">
              <div className="p-4 border border-[#D8C1A3] space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438] mb-2">
                  Datos de envío
                </p>
                <p className="font-medium text-[#1A1A1A]">{createdOrder.customerName}</p>
                <p className="text-[#4F4438]">CC/NIT: {createdOrder.customerDocument}</p>
                <p className="text-[#4F4438]">{createdOrder.address}</p>
                <p className="text-[#4F4438]">
                  {createdOrder.city}, {createdOrder.department}
                </p>
                <p className="text-[#4F4438]">{createdOrder.customerPhone} · {createdOrder.customerEmail}</p>
              </div>
              <div className="p-4 border border-[#D8C1A3] space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438] mb-2">
                  Resumen del pedido
                </p>
                {createdOrder.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between gap-2 text-[#4F4438]">
                    <span className="truncate">
                      {it.quantity}× {it.name} ({it.size}, {it.colorName})
                      {it.customDesign ? ' · Personalizada' : ''}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatCop(it.unitPriceCop * it.quantity)}
                    </span>
                  </div>
                ))}
                <div className="pt-2 border-t border-[#D8C1A3] flex justify-between font-medium text-[#1A1A1A]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatCop(createdOrder.totalCop)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-7 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase cursor-pointer"
              >
                Volver a la tienda
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12">
            {/* Form */}
            <div className="lg:col-span-7 p-6 md:p-8 space-y-5 border-b lg:border-b-0 lg:border-r border-[#D8C1A3]">
              <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438]">
                01. Datos de envío y facturación
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nombre completo *"
                  className="bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
                />
                <input
                  required
                  value={customerDocument}
                  onChange={(e) => setCustomerDocument(e.target.value)}
                  placeholder="Cédula o NIT *"
                  className="bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
                />
                <input
                  required
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Correo electrónico *"
                  className="bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
                />
                <input
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Celular / WhatsApp *"
                  className="bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
                />
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
                >
                  {COLOMBIA_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ciudad *"
                  className="bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
                />
              </div>
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Dirección completa, barrio y apartamento *"
                className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
              />
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notas de entrega o indicaciones de personalización (opcional)"
                className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
              />

              <div className="pt-4 border-t border-[#D8C1A3]">
                <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438] mb-3">
                  02. Medio de pago disponible
                </p>
                <div className="space-y-2">
                  {activeMethods.map((method) => {
                    const isSelected = selectedMethod?.id === method.id;
                    const badge = method.kind.startsWith('gateway_')
                      ? method.gatewayReady ||
                        (method.code === 'wompi' && integrations.wompiConfigured) ||
                        (method.code === 'mercadopago' && integrations.mercadopagoConfigured)
                        ? 'Activa'
                        : 'Por configurar'
                      : method.requiresReceipt
                      ? 'Con comprobante'
                      : 'Manual';

                    return (
                      <div key={method.id} className="space-y-2">
                        <button
                          type="button"
                          onClick={() => handleSelectMethod(method)}
                          className={`w-full p-3.5 border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#0B4D5C] bg-[#EFE0C9]'
                              : 'border-[#D8C1A3] hover:border-[#9E978B]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {method.logoUrl && isSafeMediaUrl(method.logoUrl) ? (
                              <img
                                src={method.logoUrl}
                                alt={method.name}
                                className="w-7 h-7 object-contain bg-white border border-[#D8C1A3] p-0.5 shrink-0"
                              />
                            ) : (
                              getMethodIcon(method.kind)
                            )}
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium text-[#1A1A1A] flex items-center gap-2">
                                <span className="truncate">{method.name}</span>
                                {method.featured && (
                                  <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] px-1.5 py-0.5 bg-[#0B4D5C] text-white shrink-0">
                                    Sugerido
                                  </span>
                                )}
                              </p>
                              <p className="text-[11.5px] text-[#4F4438] truncate">
                                {method.description || method.buyerMessage}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10.5px] font-mono text-[#4F4438] shrink-0">
                            {badge}
                          </span>
                        </button>

                        {isSelected && method.accounts && method.accounts.length > 0 && (
                          <div className="ml-4 pl-3 border-l-2 border-[#0B4D5C] space-y-2 py-1">
                            <p className="text-[10.5px] uppercase tracking-[0.12em] text-[#4F4438]">
                              Selecciona la cuenta o billetera
                            </p>
                            {method.accounts.map((acc) => (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => setSelectedAccountId(acc.id)}
                                className={`w-full p-2.5 border text-left text-[12px] flex items-center justify-between cursor-pointer ${
                                  selectedAccountId === acc.id
                                    ? 'border-[#0B4D5C] bg-white'
                                    : 'border-[#D8C1A3] bg-[#F6E8D4]'
                                }`}
                              >
                                <span className="font-medium text-[#1A1A1A]">
                                  {acc.entityName} · {acc.accountType}
                                </span>
                                <span className="font-mono text-[#4F4438]">{acc.accountNumber}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {isSelected &&
                          !method.kind.startsWith('gateway_') &&
                          (!method.accounts || method.accounts.length === 0) && (
                            <p className="ml-4 pl-3 border-l-2 border-[#D8C1A3] py-1 text-[11.5px] text-[#4F4438]">
                              Tu pedido quedará registrado como <strong>pendiente de pago</strong>. Los datos de la cuenta se compartirán y verificarán manualmente por el equipo YES.
                            </p>
                          )}
                      </div>
                    );
                  })}
                </div>
                {selectedMethod?.conditions && (
                  <p className="mt-3 text-[11.5px] text-[#4F4438]">{selectedMethod.conditions}</p>
                )}
              </div>

              {error && (
                <div className="p-3 bg-[#FBF3ED] border border-[#C99B79] text-[12.5px] text-[#7A2D16]">
                  {error}
                </div>
              )}
            </div>

            {/* Summary */}
            <div className="lg:col-span-5 bg-[#EFE0C9] p-6 md:p-8 flex flex-col justify-between gap-6">
              <div>
                <p className="text-[11px] tracking-[0.14em] uppercase text-[#4F4438] mb-4">
                  Resumen de compra
                </p>
                <div className="space-y-3 max-h-64 overflow-y-auto pr-1 divide-y divide-[#D8C1A3]">
                  {items.map((item) => (
                    <div key={item.key} className="pt-3 first:pt-0 flex justify-between gap-3 text-[13px]">
                      <div>
                        <p className="text-[#1A1A1A] font-medium">{item.name}</p>
                        <p className="text-[11.5px] text-[#4F4438]">
                          {item.quantity}× · {item.colorName} · Talla {item.size}
                        </p>
                        {item.customDesign && (
                          <p className="text-[11px] text-[#C4512E]">
                            Diseño personalizado ({item.customDesign.placement})
                          </p>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-[#1A1A1A] shrink-0">
                        {formatCop(item.unitPriceCop * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-6 pt-4 border-t border-[#D8C1A3] space-y-2 text-[13px]">
                  {appliedPromo ? (
                    <div className="flex items-center justify-between text-[12px] bg-[#F6E8D4] border border-[#0B4D5C] px-3 py-1.5 mb-2">
                      <span className="font-mono">{appliedPromo.code}</span>
                      <button
                        type="button"
                        onClick={() => onApplyPromo(null)}
                        className="underline text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1 mb-3">
                      <div className="flex gap-2">
                        <input
                          value={promoInput}
                          onChange={(e) => {
                            setPromoInput(e.target.value.toUpperCase());
                            setPromoMsg(null);
                          }}
                          placeholder="Código promocional"
                          className="flex-1 bg-[#F6E8D4] border border-[#D8C1A3] px-3 py-1.5 text-[12px] font-mono uppercase"
                        />
                        <button
                          type="button"
                          onClick={handleApplyPromo}
                          className="px-3.5 py-1.5 border border-[#0B4D5C] text-[11px] uppercase tracking-[0.08em] cursor-pointer"
                        >
                          Aplicar
                        </button>
                      </div>
                      {promoMsg && <p className="text-[11px] text-[#C4512E]">{promoMsg}</p>}
                    </div>
                  )}
                  <div className="flex justify-between text-[#4F4438]">
                    <span {...tAttr('checkout.subtotalLabel')}>{tx('checkout.subtotalLabel', 'Subtotal')}</span>
                    <span className="font-mono tabular-nums">{formatCop(subtotal)}</span>
                  </div>
                  {discountCop > 0 && (
                    <div className="flex justify-between text-[#C4512E]">
                      <span>Descuento ({appliedPromo?.code})</span>
                      <span className="font-mono tabular-nums">-{formatCop(discountCop)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#4F4438]">
                    <span {...tAttr('checkout.shippingLabel')}>{tx('checkout.shippingLabel', 'Envío')} ({city || 'Colombia'})</span>
                    <span className="font-mono tabular-nums">
                      {shipping === 0 ? tx('cart.freeLabel', 'Gratis') : formatCop(shipping)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[16px] font-medium text-[#1A1A1A] pt-2 border-t border-[#D8C1A3]">
                    <span {...tAttr('checkout.totalLabel')}>{tx('checkout.totalLabel', 'Total a pagar')}</span>
                    <span className="font-mono tabular-nums">{formatCop(total)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <button
                  type="submit"
                  disabled={submitting}
                  {...tAttr('checkout.confirmBtn')}
                  className="w-full py-4 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Registrando pedido...' : tx('checkout.confirmBtn', 'Confirmar pedido y ver instrucciones')}
                </button>
                <div className="flex items-start gap-2 text-[11px] text-[#4F4438] leading-relaxed">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#1A1A1A]" />
                  <span>
                    Tu pedido queda pendiente de pago hasta verificar tu comprobante o recibir la confirmación firmada de la pasarela.
                  </span>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
