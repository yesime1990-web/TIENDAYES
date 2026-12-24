import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { OrderStatus } from '../../types';
import { apiRequest, getAdminToken, resolveApiUrl } from '../../lib/api';
import { formatCop, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../lib/format';
import type { AdminOverviewData } from './adminTypes';

interface OpsProps {
  data: AdminOverviewData;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

export const VirtualFittingAdminTab: React.FC<OpsProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const [enabled, setEnabled] = useState(data.tryOnSettings.enabled);
  const [maxPerHour, setMaxPerHour] = useState(data.tryOnSettings.maxPerHour);
  const [retentionHours, setRetentionHours] = useState(data.tryOnSettings.retentionHours);
  const [policyNote, setPolicyNote] = useState(data.tryOnSettings.policyNote);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  const handleSave = async () => {
    await apiRequest('/api/admin/tryon/settings', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ enabled, maxPerHour, retentionHours, policyNote }),
    });
    await onReload();
    onStoreChanged();
    onNotify('Configuración de YES Virtual Fitting guardada.');
  };

  const handleTest = async () => {
    const res = await apiRequest<{ ok: boolean; message: string }>('/api/admin/tryon/test', {
      method: 'POST',
      useAdminToken: true,
    });
    setTestMsg(res.message);
  };

  const handlePurge = async (all: boolean) => {
    const res = await apiRequest<{ removed: number }>('/api/admin/tryon/purge', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ all }),
    });
    await onReload();
    onNotify(`Limpieza completada: ${res.removed} sesiones eliminadas de la bóveda.`);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Probador virtual (YES Virtual Fitting)</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">Controles generales</p>
          <label className="flex items-center gap-2.5 text-[13.5px] cursor-pointer">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Mantener YES Virtual Fitting visible y activo en la tienda
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="text-[12px] space-y-1">
              <span className="text-[#4F4438]">Límite generaciones / hora</span>
              <input type="number" min={1} max={200} value={maxPerHour} onChange={(e) => setMaxPerHour(Number(e.target.value))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px]" />
            </label>
            <label className="text-[12px] space-y-1">
              <span className="text-[#4F4438]">Retención fotos (horas)</span>
              <input type="number" min={1} max={720} value={retentionHours} onChange={(e) => setRetentionHours(Number(e.target.value))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px]" />
            </label>
          </div>
          <textarea value={policyNote} onChange={(e) => setPolicyNote(e.target.value)} rows={3} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[12.5px]" />
          <button type="button" onClick={handleSave} className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
            Guardar políticas
          </button>
        </div>

        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">Estado del motor IA y privacidad</p>
          <div className="space-y-2 text-[13px]">
            <div className="flex justify-between">
              <span>Proveedor activo</span>
              <span className="font-mono">{data.tryOnConfig.activeProvider ? data.tryOnConfig.activeProvider.toUpperCase() : 'No configurado'}</span>
            </div>
            <div className="flex justify-between">
              <span>Selector configured</span>
              <span className="font-mono">{data.tryOnConfig.selectedProviderSetting}</span>
            </div>
            <div className="flex justify-between">
              <span>Sesiones en bóveda privada</span>
              <span className="font-mono">{data.fittingSessions.length}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" onClick={handleTest} className="px-4 py-2 border border-[#0B4D5C] text-[12px] flex items-center gap-1.5 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Comprobar integración IA
            </button>
            <button type="button" onClick={() => handlePurge(false)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer">
              Purgar expiradas
            </button>
            <button type="button" onClick={() => handlePurge(true)} className="px-4 py-2 border border-[#C99B79] text-[#C4512E] text-[12px] cursor-pointer">
              Vaciar bóveda
            </button>
          </div>
          {testMsg && <p className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-[12.5px]">{testMsg}</p>}
        </div>
      </div>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6">
        <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438] mb-3">Registro reciente de pruebas y errores</p>
        {data.fittingSessions.length === 0 ? (
          <p className="text-[13px] text-[#4F4438]">Sin sesiones registradas actualmente.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#F2ECE3] text-left text-[10.5px] uppercase text-[#4F4438]">
                <tr>
                  <th className="p-2.5">Fecha</th>
                  <th className="p-2.5">Prenda</th>
                  <th className="p-2.5">Modalidad</th>
                  <th className="p-2.5">Estado</th>
                  <th className="p-2.5">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8C1A3]">
                {data.fittingSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="p-2.5 font-mono text-[11px]">{new Date(s.createdAt).toLocaleString('es-CO')}</td>
                    <td className="p-2.5">{s.productName}</td>
                    <td className="p-2.5">{s.mode === 'self' ? 'Foto cliente' : 'Modelo YES'}</td>
                    <td className="p-2.5 font-mono">{s.status}</td>
                    <td className="p-2.5 text-[#4F4438]">{s.errorMessage || (s.provider ? `${s.provider} (${s.latencyMs || 0}ms)` : 'Vista guardada')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const PromotionsTab: React.FC<OpsProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const [form, setForm] = useState({
    code: '',
    title: '',
    description: '',
    bannerLabel: '',
    type: 'percent' as 'percent' | 'fixed',
    value: 15,
    scope: 'all' as 'all' | 'collection' | 'product',
    targetId: '',
    minSubtotalCop: 0,
    minQuantity: 0,
    startDate: '',
    endDate: '',
    showBanner: false,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/promotions', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify(form),
      });
      setForm({ code: '', title: '', description: '', bannerLabel: '', type: 'percent', value: 15, scope: 'all', targetId: '', minSubtotalCop: 0, minQuantity: 0, startDate: '', endDate: '', showBanner: false });
      await onReload();
      onStoreChanged();
      onNotify('Promoción creada y sincronizada con carrito y checkout.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error creando promoción.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Promociones y descuentos ({data.promotions.length})</h1>
      </div>

      <form onSubmit={handleCreate} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="Código (ej: YES20) *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px]" />
        <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Título promocional *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={form.bannerLabel} onChange={(e) => setForm((f) => ({ ...f, bannerLabel: e.target.value }))} placeholder="Texto banner (ej: 20% OFF)" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as 'percent' | 'fixed' }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
          <option value="percent">Porcentaje (%)</option>
          <option value="fixed">Valor fijo (COP)</option>
        </select>
        <input type="number" min={1} value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: Number(e.target.value) }))} placeholder="Valor" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px]" />
        <select value={form.scope} onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value as 'all' | 'collection' | 'product', targetId: '' }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
          <option value="all">Toda la tienda</option>
          <option value="collection">Colección específica</option>
          <option value="product">Producto específico</option>
        </select>
        {form.scope === 'collection' && (
          <select value={form.targetId} onChange={(e) => setForm((f) => ({ ...f, targetId: e.target.value }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
            <option value="">Selecciona colección</option>
            {data.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        {form.scope === 'product' && (
          <select value={form.targetId} onChange={(e) => setForm((f) => ({ ...f, targetId: e.target.value }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
            <option value="">Selecciona producto</option>
            {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <input type="number" min={0} value={form.minSubtotalCop} onChange={(e) => setForm((f) => ({ ...f, minSubtotalCop: Number(e.target.value) }))} placeholder="Compra mínima COP" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px]" />
        <input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input type="date" value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#D8C1A3]">
          <label className="flex items-center gap-2 text-[12.5px] cursor-pointer">
            <input type="checkbox" checked={form.showBanner} onChange={(e) => setForm((f) => ({ ...f, showBanner: e.target.checked }))} />
            Mostrar como cintillo promocional superior en la tienda
          </label>
          <button type="submit" className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
            Crear promoción
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.promotions.map((p) => (
          <div key={p.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-[13px] font-semibold text-[#1A1A1A] bg-[#FAF8F5] px-2 py-0.5 border border-[#D8C1A3]">
                  {p.code}
                </span>
                <p className="font-medium text-[#1A1A1A] mt-1.5">{p.title}</p>
              </div>
              <span className="font-mono text-[14px] text-[#1A1A1A]">
                {p.type === 'percent' ? `${p.value}% OFF` : formatCop(p.value)}
              </span>
            </div>
            <p className="text-[12px] text-[#4F4438]">
              Alcance: {p.scope} · Usos: {p.usageCount} · {p.active ? 'Activa' : 'Pausada'}
              {p.endDate ? ` · Hasta ${p.endDate}` : ''}
            </p>
            <div className="flex items-center justify-between pt-2 border-t border-[#D8C1A3] text-[12px]">
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/admin/promotions/${p.id}`, {
                    method: 'PUT',
                    useAdminToken: true,
                    body: JSON.stringify({ active: !p.active }),
                  });
                  await onReload();
                  onStoreChanged();
                }}
                className="underline cursor-pointer"
              >
                {p.active ? 'Pausar' : 'Activar'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/admin/promotions/${p.id}`, { method: 'DELETE', useAdminToken: true });
                  await onReload();
                  onStoreChanged();
                }}
                className="text-[#C4512E] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const OrdersTab: React.FC<OpsProps> = ({ data, onReload, onNotify }) => {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [trackingDraft, setTrackingDraft] = useState<Record<string, string>>({});
  const [carrierDraft, setCarrierDraft] = useState<Record<string, string>>({});
  const [trackingUrlDraft, setTrackingUrlDraft] = useState<Record<string, string>>({});
  const [verifyCheck, setVerifyCheck] = useState<Record<string, boolean>>({});

  const filtered = data.orders.filter((o) => statusFilter === 'all' || o.status === statusFilter);

  const handleExportCsv = async () => {
    const token = getAdminToken();
    if (!token) return;
    const res = await fetch(resolveApiUrl('/api/admin/orders/export'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'yes_pedidos.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUpdate = async (orderId: string, status: OrderStatus) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        useAdminToken: true,
        body: JSON.stringify({
          status,
          trackingNumber: trackingDraft[orderId],
          paymentVerified: Boolean(verifyCheck[orderId]),
        }),
      });
      await onReload();
      onNotify('Estado del pedido actualizado.');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'No se pudo actualizar el pedido.');
    }
  };

  const handleSaveShipping = async (order: typeof data.orders[number]) => {
    try {
      await apiRequest(`/api/admin/orders/${order.id}/shipping`, {
        method: 'PATCH',
        useAdminToken: true,
        body: JSON.stringify({
          trackingNumber: trackingDraft[order.id] ?? order.trackingNumber ?? '',
          shippingCarrier: carrierDraft[order.id] ?? order.shippingCarrier ?? '',
          trackingUrl: trackingUrlDraft[order.id] ?? order.trackingUrl ?? '',
        }),
      });
      await onReload();
      onNotify(`Guía de seguimiento guardada para ${order.orderNumber}.`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'No se pudo guardar la guía.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Pedidos ({filtered.length})</h1>
        <div className="flex flex-wrap gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[12px]">
            <option value="all">Todos los estados</option>
            {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="button" onClick={handleExportCsv} className="px-4 py-2 border border-[#0B4D5C] text-[12px] flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Exportar CSV
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-12 text-center text-[14px] text-[#4F4438]">
          Sin pedidos en este filtro.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => (
            <div key={order.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
              <div className="flex flex-wrap justify-between gap-4 border-b border-[#D8C1A3] pb-4">
                <div>
                  <p className="font-mono text-[14px] font-medium text-[#1A1A1A]">
                    {order.orderNumber} · Ref: {order.paymentReference}
                  </p>
                  <p className="text-[13px] text-[#4F4438] mt-1">
                    {order.customerName} · {order.customerEmail} · {order.customerPhone}
                  </p>
                  <p className="text-[12px] text-[#4F4438]">
                    {order.address}, {order.city} ({order.department}) · CC/NIT: {order.customerDocument}
                  </p>
                </div>
                <div className="text-right space-y-1.5">
                  <p className="font-mono text-lg text-[#1A1A1A] tabular-nums">{formatCop(order.totalCop)}</p>
                  <p className="text-[11px] font-mono text-[#4F4438]">
                    {order.paymentMethod.toUpperCase()} · {PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus}
                  </p>
                  {order.promoCode && (
                    <p className="text-[11px] font-mono text-[#4F4438]">
                      Cupón {order.promoCode} (-{formatCop(order.discountCop || 0)})
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1 text-[12.5px]">
                {order.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>{it.quantity}× {it.name} · {it.colorName} · Talla {it.size}{it.customDesign ? ` [Personalizado: ${it.customDesign.placement}]` : ''}</span>
                    <span className="font-mono">{formatCop(it.unitPriceCop * it.quantity)}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#D8C1A3] text-[12px]">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={carrierDraft[order.id] ?? order.shippingCarrier ?? ''}
                    onChange={(e) => setCarrierDraft((p) => ({ ...p, [order.id]: e.target.value }))}
                    placeholder="Transportadora"
                    className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-1.5 text-[12px] w-36"
                  />
                  <input
                    value={trackingDraft[order.id] ?? order.trackingNumber ?? ''}
                    onChange={(e) => setTrackingDraft((p) => ({ ...p, [order.id]: e.target.value }))}
                    placeholder="Número de guía"
                    className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-1.5 text-[12px] w-40"
                  />
                  <input
                    value={trackingUrlDraft[order.id] ?? order.trackingUrl ?? ''}
                    onChange={(e) => setTrackingUrlDraft((p) => ({ ...p, [order.id]: e.target.value }))}
                    placeholder="Enlace rastreo (opcional)"
                    className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-1.5 text-[12px] w-48"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveShipping(order)}
                    className="px-3 py-1.5 border border-[#0B4D5C] text-[11px] font-mono uppercase cursor-pointer"
                  >
                    Guardar guía
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {order.paymentStatus !== 'confirmado' && (
                    <label className="flex items-center gap-1.5 text-[11.5px] cursor-pointer">
                      <input type="checkbox" checked={Boolean(verifyCheck[order.id])} onChange={(e) => setVerifyCheck((p) => ({ ...p, [order.id]: e.target.checked }))} />
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#4B5046]" /> Pago verificado
                    </label>
                  )}
                  <select
                    value={order.status}
                    onChange={(e) => handleUpdate(order.id, e.target.value as OrderStatus)}
                    className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-1.5 text-[12px]"
                  >
                    {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const CustomersTab: React.FC<OpsProps> = ({ data, onReload, onNotify }) => {
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Clientes ({data.customers.length})</h1>
      </div>
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-[#F2ECE3] text-left text-[11px] uppercase tracking-[0.1em] text-[#4F4438]">
            <tr>
              <th className="p-3.5">Cliente</th>
              <th className="p-3.5">Ciudad</th>
              <th className="p-3.5">Pedidos</th>
              <th className="p-3.5">Total gastado</th>
              <th className="p-3.5">Nota atención</th>
              <th className="p-3.5 text-right">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8C1A3]">
            {data.customers.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-[#4F4438]">Sin clientes registrados aún.</td></tr>
            ) : (
              data.customers.map((c) => (
                <tr key={c.id}>
                  <td className="p-3.5">
                    <p className="font-medium text-[#1A1A1A]">{c.name}</p>
                    <p className="text-[11.5px] text-[#4F4438]">{c.email}</p>
                  </td>
                  <td className="p-3.5">{c.city || '—'}</td>
                  <td className="p-3.5 font-mono">{c.ordersCount}</td>
                  <td className="p-3.5 font-mono">{formatCop(c.totalSpentCop)}</td>
                  <td className="p-3.5">
                    <input
                      value={notesDraft[c.id] ?? c.notes ?? ''}
                      onChange={(e) => setNotesDraft((p) => ({ ...p, [c.id]: e.target.value }))}
                      placeholder="Nota privada..."
                      className="bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-1 text-[12px] w-full min-w-[140px]"
                    />
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/customers/${c.id}`, {
                          method: 'PUT',
                          useAdminToken: true,
                          body: JSON.stringify({ notes: notesDraft[c.id] ?? c.notes }),
                        });
                        await onReload();
                        onNotify('Ficha de cliente actualizada.');
                      }}
                      className="text-[12px] underline cursor-pointer"
                    >
                      Guardar
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
