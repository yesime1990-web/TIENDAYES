import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Landmark,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BankAccountConfig,
  OrderPaymentSnapshot,
  OrderPaymentStatus,
  PaymentMethodConfig,
  PaymentMethodKind,
  PaymentReceiptSummary,
  PaymentTransactionRecord,
} from '../../../types';
import { PAYMENT_STATUS_LABELS, formatBytes, formatCop, isSafeMediaUrl } from '../../../lib/format';
import { apiRequest, getAdminToken, resolveApiUrl } from '../../../lib/api';
import { readFileAsDataUrl } from '../adminTypes';

interface PaymentsStudioProps {
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

interface AdminOrderRow {
  id: string;
  orderNumber: string;
  paymentReference: string;
  customerName: string;
  customerEmail: string;
  totalCop: number;
  paymentMethod: string;
  paymentStatus: OrderPaymentStatus;
  status: string;
  hasReceipt: boolean;
  paymentSnapshot?: OrderPaymentSnapshot;
  createdAt: string;
  updatedAt: string;
}

interface PaymentsAdminState {
  methods: PaymentMethodConfig[];
  accounts: BankAccountConfig[];
  receipts: PaymentReceiptSummary[];
  transactions: PaymentTransactionRecord[];
  gateways: {
    wompiConfigured: boolean;
    wompiPrivateKeyConfigured?: boolean;
    wompiWebhookConfigured: boolean;
    mercadopagoConfigured: boolean;
    envBankFallbackConfigured: boolean;
  };
  wompiPreparation?: {
    enabled: boolean;
    environment: 'sandbox' | 'production';
    publicKeyPlaceholder?: string;
    redirectUrl?: string;
    updatedAt?: string;
  };
  orders: AdminOrderRow[];
}

type PaymentsTab = 'methods' | 'banks' | 'wallets' | 'gateways' | 'receipts' | 'history';

const METHOD_KIND_LABELS: Record<PaymentMethodKind, string> = {
  bank_transfer: 'Transferencia bancaria',
  deposit: 'Consignación bancaria',
  wallet: 'Billetera digital',
  gateway_pse: 'PSE',
  gateway_card: 'Tarjetas débito / crédito',
  gateway_wompi: 'Wompi',
  gateway_mercadopago: 'Mercado Pago',
  custom: 'Medio personalizado',
};

const EIGHT_STATUSES: OrderPaymentStatus[] = [
  'pendiente_pago',
  'comprobante_recibido',
  'en_verificacion',
  'pago_confirmado',
  'pago_rechazado',
  'pago_vencido',
  'reembolso_solicitado',
  'reembolsado',
];

export const PaymentsStudio: React.FC<PaymentsStudioProps> = ({ onNotify, onStoreChanged }) => {
  const [subtab, setSubtab] = useState<PaymentsTab>('methods');
  const [state, setState] = useState<PaymentsAdminState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Payment method modal/form state
  const [editingMethod, setEditingMethod] = useState<Partial<PaymentMethodConfig> | null>(null);
  const [methodLogoData, setMethodLogoData] = useState<string | null>(null);
  const [savingMethod, setSavingMethod] = useState(false);

  // Bank/wallet account form state
  const [editingAccount, setEditingAccount] = useState<Partial<BankAccountConfig> | null>(null);
  const [accountLogoData, setAccountLogoData] = useState<string | null>(null);
  const [accountQrData, setAccountQrData] = useState<string | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);

  // Receipt viewer modal
  const [previewReceipt, setPreviewReceipt] = useState<{
    receipt: PaymentReceiptSummary;
    blobUrl: string;
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  // Wompi non-secret preparation state (private keys remain strictly in server env)
  const [wompiEnv, setWompiEnv] = useState<'sandbox' | 'production'>('sandbox');
  const [wompiEnabled, setWompiEnabled] = useState(false);
  const [wompiPublicRef, setWompiPublicRef] = useState('');
  const [wompiRedirectUrl, setWompiRedirectUrl] = useState('');
  const [savingWompi, setSavingWompi] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<PaymentsAdminState>('/api/admin/payments/state', {
        useAdminToken: true,
      });
      setState(data);
      if (data.wompiPreparation) {
        setWompiEnv(data.wompiPreparation.environment === 'production' ? 'production' : 'sandbox');
        setWompiEnabled(Boolean(data.wompiPreparation.enabled));
        setWompiPublicRef(data.wompiPreparation.publicKeyPlaceholder || '');
        setWompiRedirectUrl(data.wompiPreparation.redirectUrl || '');
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la configuración de pagos.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSaveWompiPrep = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWompi(true);
    try {
      await apiRequest('/api/admin/payments/gateways/wompi', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          enabled: wompiEnabled,
          environment: wompiEnv,
          publicKeyPlaceholder: wompiPublicRef,
          redirectUrl: wompiRedirectUrl,
        }),
      });
      onNotify('Configuración de preparación Wompi guardada.');
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la configuración Wompi.');
    } finally {
      setSavingWompi(false);
    }
  };

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    return () => {
      if (previewReceipt?.blobUrl) URL.revokeObjectURL(previewReceipt.blobUrl);
    };
  }, [previewReceipt]);

  const handleSaveMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMethod) return;
    setSavingMethod(true);
    try {
      const payload = {
        ...editingMethod,
        logoDataUrl: methodLogoData || undefined,
      };
      if (editingMethod.id) {
        await apiRequest(`/api/admin/payments/methods/${editingMethod.id}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Medio de pago actualizado.');
      } else {
        await apiRequest('/api/admin/payments/methods', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Medio de pago creado.');
      }
      setEditingMethod(null);
      setMethodLogoData(null);
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando medio de pago.');
    } finally {
      setSavingMethod(false);
    }
  };

  const handleMoveMethod = async (idx: number, dir: -1 | 1) => {
    if (!state) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= state.methods.length) return;
    const copy = [...state.methods];
    const [item] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, item);
    await apiRequest('/api/admin/payments/methods/reorder', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ orderedIds: copy.map((m) => m.id) }),
    });
    await loadState();
    onStoreChanged();
  };

  const handleDeleteMethod = async (id: string, name: string) => {
    if (!window.confirm(`¿Eliminar el medio de pago "${name}"?`)) return;
    await apiRequest(`/api/admin/payments/methods/${id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    onNotify(`Medio de pago eliminado: ${name}`);
    await loadState();
    onStoreChanged();
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setSavingAccount(true);
    try {
      const payload = {
        ...editingAccount,
        logoDataUrl: accountLogoData || undefined,
        qrDataUrl: accountQrData || undefined,
      };
      if (editingAccount.id) {
        await apiRequest(`/api/admin/payments/accounts/${editingAccount.id}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Cuenta actualizada (los pedidos anteriores mantienen su copia histórica).');
      } else {
        await apiRequest('/api/admin/payments/accounts', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Cuenta / billetera registrada.');
      }
      setEditingAccount(null);
      setAccountLogoData(null);
      setAccountQrData(null);
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando cuenta.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (id: string, label: string) => {
    if (!window.confirm(`¿Eliminar "${label}"? Los pedidos históricos conservan sus datos intactos.`)) {
      return;
    }
    await apiRequest(`/api/admin/payments/accounts/${id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    onNotify(`Cuenta eliminada: ${label}`);
    await loadState();
    onStoreChanged();
  };

  const handleOpenReceipt = async (receipt: PaymentReceiptSummary) => {
    try {
      const token = getAdminToken();
      const res = await fetch(resolveApiUrl(`/api/admin/payments/receipts/${receipt.id}/file`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('No se pudo abrir el comprobante privado.');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      if (previewReceipt?.blobUrl) URL.revokeObjectURL(previewReceipt.blobUrl);
      setPreviewReceipt({ receipt, blobUrl });
      setReviewNote(receipt.reviewNote || '');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error abriendo comprobante.');
    }
  };

  const handleReviewReceipt = async (
    id: string,
    status: 'en_verificacion' | 'pago_confirmado' | 'pago_rechazado'
  ) => {
    await apiRequest(`/api/admin/payments/receipts/${id}/review`, {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify({ status, reviewNote: reviewNote.trim() }),
    });
    onNotify(`Comprobante actualizado: ${PAYMENT_STATUS_LABELS[status]}`);
    setPreviewReceipt(null);
    setReviewNote('');
    await loadState();
    onStoreChanged();
  };

  const handleChangeOrderPaymentStatus = async (
    orderId: string,
    paymentStatus: OrderPaymentStatus,
    orderStatus?: 'cancelado'
  ) => {
    await apiRequest(`/api/admin/payments/orders/${orderId}/status`, {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify({ paymentStatus, ...(orderStatus ? { orderStatus } : {}) }),
    });
    onNotify(
      orderStatus === 'cancelado'
        ? 'Pedido marcado como cancelado.'
        : `Estado de pago actualizado: ${PAYMENT_STATUS_LABELS[paymentStatus]}`
    );
    await loadState();
    onStoreChanged();
  };

  const bankAccounts = (state?.accounts || []).filter((a) => a.kind === 'bank');
  const walletAccounts = (state?.accounts || []).filter((a) => a.kind === 'wallet');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Pagos y Finanzas
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Medios de pago y cuentas</h1>
          <p className="text-[13px] text-[#4F4438] mt-1">
            Configura cuentas bancarias, billeteras digitales, medios personalizados, comprobantes y estado real de pasarelas.
          </p>
        </div>
        <button
          type="button"
          onClick={loadState}
          className="px-4 py-2 border border-[#D8C1A3] text-[12px] flex items-center gap-1.5 hover:border-[#0B4D5C] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Actualizar
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#D8C1A3] pb-3">
        {(
          [
            { id: 'methods', label: 'Medios de pago', icon: <CreditCard className="w-3.5 h-3.5" /> },
            { id: 'banks', label: `Cuentas bancarias (${bankAccounts.length})`, icon: <Landmark className="w-3.5 h-3.5" /> },
            { id: 'wallets', label: `Billeteras digitales (${walletAccounts.length})`, icon: <Smartphone className="w-3.5 h-3.5" /> },
            { id: 'gateways', label: 'Pasarelas de pago', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
            { id: 'receipts', label: `Comprobantes (${state?.receipts.length || 0})`, icon: <Receipt className="w-3.5 h-3.5" /> },
            { id: 'history', label: 'Historial de transacciones', icon: <FileText className="w-3.5 h-3.5" /> },
          ] as Array<{ id: PaymentsTab; label: string; icon: React.ReactNode }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubtab(t.id)}
            className={`px-3.5 py-2 text-[12px] flex items-center gap-1.5 border cursor-pointer transition-colors ${
              subtab === t.id
                ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                : 'bg-[#FFFFFF] text-[#4F4438] border-[#D8C1A3] hover:border-[#0B4D5C]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 bg-[#FBF3ED] border border-[#C99B79] text-[13px] text-[#7A2D16]">
          {error}
        </div>
      )}

      {loading || !state ? (
        <p className="text-[13px] text-[#4F4438]">Cargando módulo de pagos...</p>
      ) : (
        <>
          {/* 1. Payment Methods */}
          {subtab === 'methods' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <p className="text-[12.5px] text-[#4F4438]">
                  Ordena, activa, edita y vincula tus cuentas o billeteras a cada medio visible en el checkout.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMethodLogoData(null);
                    setEditingMethod({
                      name: '',
                      code: '',
                      kind: 'custom',
                      provider: 'manual',
                      description: '',
                      instructions: '',
                      buyerMessage: '',
                      conditions: '',
                      requiresReceipt: true,
                      featured: false,
                      active: true,
                      accountIds: [],
                    });
                  }}
                  className="px-4 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo medio de pago
                </button>
              </div>

              <div className="space-y-2">
                {state.methods.map((m, idx) => (
                  <div
                    key={m.id}
                    className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {m.logoUrl && isSafeMediaUrl(m.logoUrl) ? (
                        <img src={m.logoUrl} alt={m.name} className="w-9 h-9 object-contain border border-[#D8C1A3] bg-white p-1" />
                      ) : (
                        <div className="w-9 h-9 bg-[#FAF8F5] border border-[#D8C1A3] flex items-center justify-center">
                          <CreditCard className="w-4 h-4 text-[#4F4438]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[#1A1A1A] flex items-center gap-2">
                          <span>{m.name}</span>
                          {m.featured && (
                            <span className="text-[9.5px] uppercase font-mono bg-[#0B4D5C] text-white px-1.5 py-0.5">
                              Destacado
                            </span>
                          )}
                          {!m.active && (
                            <span className="text-[9.5px] uppercase font-mono bg-[#F2ECE3] text-[#4F4438] px-1.5 py-0.5">
                              Inactivo
                            </span>
                          )}
                        </p>
                        <p className="text-[12px] text-[#4F4438] truncate">
                          {METHOD_KIND_LABELS[m.kind]} · {m.accountIds.length} cuenta(s) vinculada(s)
                          {m.requiresReceipt ? ' · Exige comprobante' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleMoveMethod(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 border border-[#D8C1A3] disabled:opacity-30 cursor-pointer"
                        title="Subir"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveMethod(idx, 1)}
                        disabled={idx === state.methods.length - 1}
                        className="p-1.5 border border-[#D8C1A3] disabled:opacity-30 cursor-pointer"
                        title="Bajar"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMethodLogoData(null);
                          setEditingMethod({ ...m });
                        }}
                        className="px-3 py-1.5 border border-[#0B4D5C] text-[11.5px] cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMethod(m.id, m.name)}
                        className="p-1.5 border border-[#D8C1A3] text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer"
                        title="Eliminar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2 & 3. Bank Accounts & Digital Wallets */}
          {(subtab === 'banks' || subtab === 'wallets') && (
            <div className="space-y-4">
              {(() => {
                const isWallet = subtab === 'wallets';
                const list = isWallet ? walletAccounts : bankAccounts;
                return (
                  <>
                    <div className="flex justify-between items-center gap-3">
                      <p className="text-[12.5px] text-[#4F4438]">
                        {isWallet
                          ? 'Registra billeteras digitales como Nequi o Daviplata con su número y código QR.'
                          : 'Registra cuentas de Bancolombia, Davivienda, Banco de Bogotá u otras entidades. Puedes tener varias por banco.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountLogoData(null);
                          setAccountQrData(null);
                          setEditingAccount({
                            kind: isWallet ? 'wallet' : 'bank',
                            entityName: '',
                            accountType: isWallet ? 'Billetera digital' : 'Ahorros',
                            accountNumber: '',
                            holderName: '',
                            holderDocType: 'CC',
                            holderDocNumber: '',
                            businessName: '',
                            instructions: '',
                            additionalInfo: '',
                            active: true,
                          });
                        }}
                        className="px-4 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isWallet ? 'Nueva billetera' : 'Nueva cuenta bancaria'}
                      </button>
                    </div>

                    {list.length === 0 ? (
                      <div className="p-8 border border-dashed border-[#D8C1A3] bg-[#FFFFFF] text-center space-y-2">
                        <p className="text-[13.5px] font-medium text-[#1A1A1A]">
                          Aún no hay {isWallet ? 'billeteras digitales' : 'cuentas bancarias'} registradas.
                        </p>
                        <p className="text-[12px] text-[#4F4438]">
                          Por seguridad no se precargan números inventados. Agrega tus datos reales y vincúlalos en "Medios de pago".
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {list.map((acc) => (
                          <div key={acc.id} className="p-5 bg-[#FFFFFF] border border-[#D8C1A3] space-y-2">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                {acc.logoUrl && isSafeMediaUrl(acc.logoUrl) && (
                                  <img src={acc.logoUrl} alt={acc.entityName} className="w-9 h-9 object-contain border border-[#D8C1A3] bg-white p-1" />
                                )}
                                <div>
                                  <p className="font-medium text-[#1A1A1A]">{acc.entityName}</p>
                                  <p className="text-[11.5px] text-[#4F4438]">
                                    {acc.accountType} {!acc.active ? '· Inactiva' : ''}
                                  </p>
                                </div>
                              </div>
                              {acc.qrImageUrl && isSafeMediaUrl(acc.qrImageUrl) && (
                                <img src={acc.qrImageUrl} alt="QR" className="w-12 h-12 object-contain border border-[#D8C1A3] bg-white" />
                              )}
                            </div>
                            <p className="font-mono text-[14px] text-[#1A1A1A] bg-[#FAF8F5] px-3 py-1.5">
                              {acc.accountNumber}
                            </p>
                            <p className="text-[12.5px] text-[#4F4438]">
                              Titular: {acc.holderName}
                              {acc.holderDocNumber ? ` (${acc.holderDocType} ${acc.holderDocNumber})` : ''}
                            </p>
                            {acc.businessName && (
                              <p className="text-[12px] text-[#4F4438]">Comercio: {acc.businessName}</p>
                            )}
                            <div className="pt-2 flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setAccountLogoData(null);
                                  setAccountQrData(null);
                                  setEditingAccount({ ...acc });
                                }}
                                className="px-3 py-1.5 border border-[#0B4D5C] text-[11.5px] cursor-pointer"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAccount(acc.id, `${acc.entityName} ${acc.accountNumber}`)}
                                className="px-3 py-1.5 border border-[#D8C1A3] text-[#C4512E] text-[11.5px] cursor-pointer"
                              >
                                Eliminar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* 4. Payment Gateways Status & Wompi Colombia Preparation (no secrets stored in browser/DB) */}
          {subtab === 'gateways' && (
            <div className="space-y-6">
              <div className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] text-[13px] text-[#4F4438] leading-relaxed">
                Las claves privadas de pasarelas nunca se almacenan ni se muestran en el navegador. Se configuran únicamente como variables seguras del servidor y YES nunca simula pagos aprobados ni muestra botones inactivos en el checkout.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    title: 'Wompi Colombia (PSE, Tarjetas, Nequi, Bancolombia)',
                    ready: state.gateways.wompiConfigured && Boolean(state.wompiPreparation?.enabled),
                    label: state.gateways.wompiConfigured
                      ? state.wompiPreparation?.enabled
                        ? 'Activa'
                        : 'Lista (desactivada)'
                      : 'En preparación',
                    vars: 'WOMPI_PUBLIC_KEY · WOMPI_INTEGRITY_SECRET',
                  },
                  {
                    title: 'Webhook de confirmación firmada',
                    ready: state.gateways.wompiWebhookConfigured,
                    label: state.gateways.wompiWebhookConfigured ? 'Configurada' : 'Pendiente',
                    vars: 'WOMPI_EVENTS_SECRET',
                  },
                  {
                    title: 'Mercado Pago',
                    ready: state.gateways.mercadopagoConfigured,
                    label: state.gateways.mercadopagoConfigured ? 'Configurada' : 'Pendiente',
                    vars: 'MERCADOPAGO_ACCESS_TOKEN',
                  },
                ].map((gw) => (
                  <div key={gw.title} className="p-5 bg-[#FFFFFF] border border-[#D8C1A3] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10.5px] font-mono uppercase px-2 py-0.5 ${
                          gw.ready ? 'bg-[#E8F3EC] text-[#1D5B37]' : 'bg-[#FBF3ED] text-[#C4512E]'
                        }`}
                      >
                        {gw.label}
                      </span>
                    </div>
                    <p className="font-medium text-[#1A1A1A] text-[14px]">{gw.title}</p>
                    <p className="text-[11px] font-mono text-[#4F4438]">{gw.vars}</p>
                  </div>
                ))}
              </div>

              {/* Prepared Wompi Colombia Integration Form */}
              <form
                onSubmit={handleSaveWompiPrep}
                className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8C1A3] pb-3">
                  <div>
                    <h3 className="font-serif text-2xl text-[#1A1A1A]">
                      Preparación de Wompi Colombia
                    </h3>
                    <p className="text-[12px] text-[#4F4438]">
                      Estructura lista para conectar tu cuenta cuando tengas tus credenciales oficiales.
                    </p>
                  </div>
                  <span
                    className={`text-[10.5px] font-mono uppercase px-2.5 py-1 ${
                      state.gateways.wompiConfigured && wompiEnabled
                        ? 'bg-[#E8F3EC] text-[#1D5B37]'
                        : 'bg-[#FAF8F5] text-[#4F4438] border border-[#D8C1A3]'
                    }`}
                  >
                    {state.gateways.wompiConfigured && wompiEnabled
                      ? 'Integración activa'
                      : 'Desactivada — En preparación'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12.5px]">
                  <label className="space-y-1">
                    <span className="text-[#4F4438]">Ambiente</span>
                    <select
                      value={wompiEnv}
                      onChange={(e) => setWompiEnv(e.target.value as 'sandbox' | 'production')}
                      className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
                    >
                      <option value="sandbox">Pruebas (Sandbox)</option>
                      <option value="production">Producción</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[#4F4438]">URL de retorno después del pago (opcional)</span>
                    <input
                      value={wompiRedirectUrl}
                      onChange={(e) => setWompiRedirectUrl(e.target.value)}
                      placeholder="https://tu-dominio.com/"
                      className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[12px]"
                    />
                  </label>

                  <label className="space-y-1 md:col-span-2">
                    <span className="text-[#4F4438]">
                      Referencia de llave pública Wompi (opcional, no ingreses claves privadas aquí)
                    </span>
                    <input
                      value={wompiPublicRef}
                      onChange={(e) => setWompiPublicRef(e.target.value)}
                      placeholder="pub_test_... o pub_prod_... (dejar vacío hasta tener tu cuenta)"
                      className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[12px]"
                    />
                  </label>

                  <div className="md:col-span-2 space-y-1">
                    <span className="text-[#4F4438] block">URL del Webhook de eventos (para configurar en Wompi)</span>
                    <div className="flex flex-wrap gap-2">
                      <input
                        readOnly
                        value={`${window.location.origin}/api/payments/webhook`}
                        className="flex-1 min-w-[240px] bg-white border border-[#D8C1A3] px-3 py-2 font-mono text-[11.5px] text-[#4F4438]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/api/payments/webhook`);
                          onNotify('URL de webhook copiada.');
                        }}
                        className="px-4 py-2 border border-[#0B4D5C] text-[11.5px] uppercase tracking-[0.08em] cursor-pointer"
                      >
                        Copiar URL
                      </button>
                    </div>
                  </div>
                </div>

                {/* Prepared Credential Slots Checklist (read-only server env status, zero plaintext secrets) */}
                <div className="border-t border-[#D8C1A3] pt-4 space-y-2.5">
                  <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                    Espacios preparados para credenciales seguras del servidor (Variables de entorno)
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                    {[
                      { name: 'WOMPI_PUBLIC_KEY', label: 'Llave pública', ok: state.gateways.wompiConfigured },
                      { name: 'WOMPI_PRIVATE_KEY', label: 'Llave privada (servidor)', ok: Boolean(state.gateways.wompiPrivateKeyConfigured) },
                      { name: 'WOMPI_INTEGRITY_SECRET', label: 'Secreto de integridad', ok: state.gateways.wompiConfigured },
                      { name: 'WOMPI_EVENTS_SECRET', label: 'Secreto de eventos (webhook)', ok: state.gateways.wompiWebhookConfigured },
                    ].map((cred) => (
                      <div key={cred.name} className="p-3 bg-white border border-[#D8C1A3] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] text-[#1A1A1A] truncate">{cred.name}</p>
                          <p className="text-[11px] text-[#4F4438]">{cred.label}</p>
                        </div>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 shrink-0 ${
                            cred.ok ? 'bg-[#E8F3EC] text-[#1D5B37]' : 'bg-[#FAF8F5] text-[#4F4438]'
                          }`}
                        >
                          {cred.ok ? 'Configurada' : 'Pendiente'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11.5px] text-[#4F4438]">
                    Cuando tengas tu cuenta de Wompi Colombia, agrega estas 4 variables en la configuración segura de secretos del servidor (Settings → Secrets o archivo <code className="font-mono">.env</code>) sin compartirlas ni guardarlas en el navegador.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#D8C1A3]">
                  <label className="flex items-center gap-2 text-[12.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wompiEnabled}
                      disabled={!state.gateways.wompiConfigured}
                      onChange={(e) => setWompiEnabled(e.target.checked)}
                    />
                    <span className={!state.gateways.wompiConfigured ? 'text-[#8C877E]' : 'text-[#1A1A1A]'}>
                      Activar Wompi en el checkout (habilitado solo cuando existan las claves en el servidor)
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingWompi}
                    className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11.5px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
                  >
                    {savingWompi ? 'Guardando...' : 'Guardar preparación'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 5. Private Receipt Verification */}
          {subtab === 'receipts' && (
            <div className="space-y-3">
              {state.receipts.length === 0 ? (
                <div className="p-8 border border-dashed border-[#D8C1A3] bg-[#FFFFFF] text-center text-[13px] text-[#4F4438]">
                  Aún no se han recibido comprobantes de pago de clientes.
                </div>
              ) : (
                state.receipts.map((r) => (
                  <div
                    key={r.id}
                    className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-0.5">
                      <p className="text-[13.5px] font-medium text-[#1A1A1A]">
                        {r.orderNumber} · {r.customerName}{' '}
                        <span className="font-mono text-[12px] text-[#4F4438]">
                          ({formatCop(r.amountCop)})
                        </span>
                      </p>
                      <p className="text-[12px] text-[#4F4438]">
                        {r.methodName} · Ref: {r.paymentReference} · {r.originalName} ({formatBytes(r.sizeBytes)})
                      </p>
                      {r.note && <p className="text-[12px] text-[#4F4438]">Nota cliente: {r.note}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono px-2 py-1 bg-[#FAF8F5] border border-[#D8C1A3]">
                        {PAYMENT_STATUS_LABELS[r.status] || r.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenReceipt(r)}
                        className="px-3.5 py-1.5 bg-[#0B4D5C] text-white text-[11.5px] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Revisar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 6. Transaction History & Order Payment Statuses */}
          {subtab === 'history' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <h3 className="text-[12px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                  Control de estados de pago por pedido
                </h3>
                {state.orders.length === 0 ? (
                  <p className="text-[13px] text-[#4F4438]">Sin pedidos registrados todavía.</p>
                ) : (
                  <div className="overflow-x-auto border border-[#D8C1A3] bg-[#FFFFFF]">
                    <table className="w-full text-[12.5px]">
                      <thead className="bg-[#FAF8F5] text-[#4F4438] text-[11px] uppercase tracking-[0.08em]">
                        <tr>
                          <th className="p-3 text-left">Orden</th>
                          <th className="p-3 text-left">Cliente</th>
                          <th className="p-3 text-left">Medio (copia histórica)</th>
                          <th className="p-3 text-right">Total</th>
                          <th className="p-3 text-left">Estado de pago</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8C1A3]">
                        {state.orders.map((o) => (
                          <tr key={o.id}>
                            <td className="p-3 font-mono">{o.orderNumber}</td>
                            <td className="p-3">{o.customerName}</td>
                            <td className="p-3 text-[#4F4438]">
                              {o.paymentSnapshot?.methodName || o.paymentMethod}
                              {o.paymentSnapshot?.account
                                ? ` · ${o.paymentSnapshot.account.entityName}`
                                : ''}
                            </td>
                            <td className="p-3 text-right font-mono">{formatCop(o.totalCop)}</td>
                            <td className="p-3 space-y-2">
                              <select
                                value={
                                  EIGHT_STATUSES.includes(o.paymentStatus)
                                    ? o.paymentStatus
                                    : 'pendiente_pago'
                                }
                                onChange={(e) =>
                                  handleChangeOrderPaymentStatus(
                                    o.id,
                                    e.target.value as OrderPaymentStatus
                                  )
                                }
                                className="bg-white border border-[#D8C1A3] px-2 py-1 text-[12px]"
                              >
                                {EIGHT_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {PAYMENT_STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                              <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                                <button
                                  type="button"
                                  onClick={() => handleChangeOrderPaymentStatus(o.id, 'pendiente_pago')}
                                  className="px-2 py-0.5 border border-[#D8C1A3] bg-white hover:border-[#0B4D5C] cursor-pointer"
                                >
                                  Pendiente
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleChangeOrderPaymentStatus(o.id, 'pago_confirmado')}
                                  className="px-2 py-0.5 border border-[#1D5B37] text-[#1D5B37] bg-[#E8F3EC] hover:opacity-85 cursor-pointer"
                                >
                                  Pagado
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleChangeOrderPaymentStatus(o.id, 'pago_rechazado')}
                                  className="px-2 py-0.5 border border-[#C4512E] text-[#C4512E] bg-[#FBF3ED] hover:opacity-85 cursor-pointer"
                                >
                                  Rechazado
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleChangeOrderPaymentStatus(o.id, 'pago_vencido', 'cancelado')}
                                  className="px-2 py-0.5 border border-[#6F6B64] text-[#4F4438] bg-[#FAF8F5] hover:opacity-85 cursor-pointer"
                                >
                                  Cancelado
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-[12px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                  Bitácora de transacciones ({state.transactions.length})
                </h3>
                {state.transactions.length === 0 ? (
                  <p className="text-[13px] text-[#4F4438]">Sin movimientos registrados aún.</p>
                ) : (
                  <div className="overflow-x-auto border border-[#D8C1A3] bg-[#FFFFFF]">
                    <table className="w-full text-[12px]">
                      <thead className="bg-[#FAF8F5] text-[#4F4438] text-[10.5px] uppercase">
                        <tr>
                          <th className="p-2.5 text-left">Fecha</th>
                          <th className="p-2.5 text-left">Orden / Ref</th>
                          <th className="p-2.5 text-left">Estado</th>
                          <th className="p-2.5 text-left">Origen</th>
                          <th className="p-2.5 text-left">Detalle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8C1A3]">
                        {state.transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="p-2.5 whitespace-nowrap text-[#4F4438]">
                              {new Date(tx.createdAt).toLocaleString('es-CO')}
                            </td>
                            <td className="p-2.5 font-mono">{tx.orderNumber}</td>
                            <td className="p-2.5">{PAYMENT_STATUS_LABELS[tx.status] || tx.status}</td>
                            <td className="p-2.5 uppercase font-mono text-[10.5px]">{tx.source}</td>
                            <td className="p-2.5 text-[#4F4438]">{tx.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Payment Method Edit/Create Modal */}
      {editingMethod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60">
          <form
            onSubmit={handleSaveMethod}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4"
          >
            <div className="flex justify-between items-center border-b border-[#D8C1A3] pb-3">
              <h3 className="font-serif text-2xl text-[#1A1A1A]">
                {editingMethod.id ? 'Editar medio de pago' : 'Nuevo medio de pago'}
              </h3>
              <button type="button" onClick={() => setEditingMethod(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <input
                required
                placeholder="Nombre visible *"
                value={editingMethod.name || ''}
                onChange={(e) => setEditingMethod({ ...editingMethod, name: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              />
              <select
                value={editingMethod.kind || 'custom'}
                onChange={(e) =>
                  setEditingMethod({ ...editingMethod, kind: e.target.value as PaymentMethodKind })
                }
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              >
                {(Object.keys(METHOD_KIND_LABELS) as PaymentMethodKind[]).map((k) => (
                  <option key={k} value={k}>
                    {METHOD_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <input
              placeholder="Descripción corta en checkout"
              value={editingMethod.description || ''}
              onChange={(e) => setEditingMethod({ ...editingMethod, description: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />
            <textarea
              rows={2}
              placeholder="Instrucciones para el comprador"
              value={editingMethod.instructions || ''}
              onChange={(e) => setEditingMethod({ ...editingMethod, instructions: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />
            <input
              placeholder="Condiciones o nota legal breve (opcional)"
              value={editingMethod.conditions || ''}
              onChange={(e) => setEditingMethod({ ...editingMethod, conditions: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />

            <div className="space-y-1 text-[12px]">
              <label className="text-[#4F4438]">Logo de la entidad (opcional)</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setMethodLogoData(await readFileAsDataUrl(f));
                }}
                className="w-full bg-white border border-[#D8C1A3] px-3 py-1.5"
              />
            </div>

            {state && state.accounts.length > 0 && (
              <div className="space-y-2 border-t border-[#D8C1A3] pt-3">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438]">
                  Vincular cuentas bancarias o billeteras
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {state.accounts.map((acc) => {
                    const checked = (editingMethod.accountIds || []).includes(acc.id);
                    return (
                      <label
                        key={acc.id}
                        className="flex items-center gap-2 p-2 border border-[#D8C1A3] bg-white text-[12px] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const curr = editingMethod.accountIds || [];
                            setEditingMethod({
                              ...editingMethod,
                              accountIds: checked
                                ? curr.filter((x) => x !== acc.id)
                                : [...curr, acc.id],
                            });
                          }}
                        />
                        <span>
                          {acc.entityName} · {acc.accountNumber}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-[12.5px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingMethod.active !== false}
                  onChange={(e) => setEditingMethod({ ...editingMethod, active: e.target.checked })}
                />
                Activo en tienda
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingMethod.featured)}
                  onChange={(e) => setEditingMethod({ ...editingMethod, featured: e.target.checked })}
                />
                Destacado
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingMethod.requiresReceipt)}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, requiresReceipt: e.target.checked })
                  }
                />
                Solicitar comprobante
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8C1A3]">
              <button
                type="button"
                onClick={() => setEditingMethod(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingMethod}
                className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer"
              >
                {savingMethod ? 'Guardando...' : 'Guardar medio'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bank / Wallet Account Edit/Create Modal */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60">
          <form
            onSubmit={handleSaveAccount}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4"
          >
            <div className="flex justify-between items-center border-b border-[#D8C1A3] pb-3">
              <h3 className="font-serif text-2xl text-[#1A1A1A]">
                {editingAccount.id ? 'Editar cuenta' : editingAccount.kind === 'wallet' ? 'Nueva billetera digital' : 'Nueva cuenta bancaria'}
              </h3>
              <button type="button" onClick={() => setEditingAccount(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <input
                required
                placeholder={editingAccount.kind === 'wallet' ? 'Entidad (ej. Nequi, Daviplata) *' : 'Banco (ej. Bancolombia, Davivienda) *'}
                value={editingAccount.entityName || ''}
                onChange={(e) => setEditingAccount({ ...editingAccount, entityName: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              />
              <input
                required
                placeholder="Tipo (Ahorros, Corriente, Billetera) *"
                value={editingAccount.accountType || ''}
                onChange={(e) => setEditingAccount({ ...editingAccount, accountType: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              />
              <input
                required
                placeholder="Número de cuenta o celular *"
                value={editingAccount.accountNumber || ''}
                onChange={(e) => setEditingAccount({ ...editingAccount, accountNumber: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="Nombre del titular *"
                value={editingAccount.holderName || ''}
                onChange={(e) => setEditingAccount({ ...editingAccount, holderName: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              />
              <select
                value={editingAccount.holderDocType || 'CC'}
                onChange={(e) => setEditingAccount({ ...editingAccount, holderDocType: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              >
                <option value="CC">Cédula de ciudadanía (CC)</option>
                <option value="NIT">NIT</option>
                <option value="CE">Cédula de extranjería (CE)</option>
              </select>
              <input
                placeholder="Número de identificación"
                value={editingAccount.holderDocNumber || ''}
                onChange={(e) =>
                  setEditingAccount({ ...editingAccount, holderDocNumber: e.target.value })
                }
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              />
            </div>

            <input
              placeholder="Nombre comercial (opcional)"
              value={editingAccount.businessName || ''}
              onChange={(e) => setEditingAccount({ ...editingAccount, businessName: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />
            <textarea
              rows={2}
              placeholder="Instrucciones específicas de pago (opcional)"
              value={editingAccount.instructions || ''}
              onChange={(e) => setEditingAccount({ ...editingAccount, instructions: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />
            <input
              placeholder="Información adicional (horario, convenio, etc.)"
              value={editingAccount.additionalInfo || ''}
              onChange={(e) => setEditingAccount({ ...editingAccount, additionalInfo: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
              <div>
                <label className="text-[#4F4438] block mb-1">Logo de la entidad</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setAccountLogoData(await readFileAsDataUrl(f));
                  }}
                  className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5"
                />
              </div>
              <div>
                <label className="text-[#4F4438] block mb-1">Imagen o código QR</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setAccountQrData(await readFileAsDataUrl(f));
                  }}
                  className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[12.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={editingAccount.active !== false}
                onChange={(e) => setEditingAccount({ ...editingAccount, active: e.target.checked })}
              />
              Cuenta activa y disponible para vincular
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8C1A3]">
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingAccount}
                className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer"
              >
                {savingAccount ? 'Guardando...' : 'Guardar cuenta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Private Receipt Review Modal */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/70">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#D8C1A3] pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#1A1A1A]">
                  Comprobante {previewReceipt.receipt.orderNumber}
                </h3>
                <p className="text-[12px] text-[#4F4438]">
                  {previewReceipt.receipt.customerName} · {formatCop(previewReceipt.receipt.amountCop)}
                </p>
              </div>
              <button type="button" onClick={() => setPreviewReceipt(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white border border-[#D8C1A3] p-2 flex justify-center">
              {previewReceipt.receipt.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewReceipt.blobUrl}
                  title="Comprobante PDF"
                  className="w-full h-96"
                />
              ) : (
                <img
                  src={previewReceipt.blobUrl}
                  alt="Comprobante de pago"
                  className="max-h-96 object-contain"
                />
              )}
            </div>

            <textarea
              rows={2}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Nota de revisión interna o motivo de rechazo..."
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => handleReviewReceipt(previewReceipt.receipt.id, 'en_verificacion')}
                className="px-4 py-2 border border-[#0B4D5C] text-[12px] cursor-pointer"
              >
                Marcar en verificación
              </button>
              <button
                type="button"
                onClick={() => handleReviewReceipt(previewReceipt.receipt.id, 'pago_rechazado')}
                className="px-4 py-2 border border-[#C4512E] text-[#C4512E] text-[12px] flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Rechazar comprobante
              </button>
              <button
                type="button"
                onClick={() => handleReviewReceipt(previewReceipt.receipt.id, 'pago_confirmado')}
                className="px-4 py-2 bg-[#1D5B37] text-white text-[12px] flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirmar pago
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
