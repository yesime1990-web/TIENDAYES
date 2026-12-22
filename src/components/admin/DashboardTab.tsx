import React, { useState } from 'react';
import {
  FolderPlus,
  Image as ImageIcon,
  Palette,
  Plus,
  Sparkles,
  Tag,
  UserPlus,
} from 'lucide-react';
import type { AdminPermission } from '../../types';
import type { AdminOverviewData } from './adminTypes';
import { formatCop } from '../../lib/format';

interface DashboardTabProps {
  data: AdminOverviewData;
  onJump: (tab: AdminPermission) => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({ data, onJump }) => {
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const series = data.salesSeries[range];
  const maxVal = Math.max(1, ...series.map((p) => p.totalCop));

  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const monthKey = now.toISOString().slice(0, 7);
  const validOrders = data.orders.filter((o) => o.status !== 'cancelado');
  const salesTodayCop = validOrders
    .filter((o) => o.createdAt.slice(0, 10) === todayKey)
    .reduce((s, o) => s + o.totalCop, 0);
  const salesMonthCop = validOrders
    .filter((o) => o.createdAt.slice(0, 7) === monthKey)
    .reduce((s, o) => s + o.totalCop, 0);
  const paidOrdersCount = data.orders.filter(
    (o) =>
      o.paymentStatus === 'pago_confirmado' ||
      o.paymentStatus === 'confirmado' ||
      o.status === 'confirmado' ||
      o.status === 'en_preparacion' ||
      o.status === 'enviado' ||
      o.status === 'entregado'
  ).length;
  const shippedOrdersCount = data.orders.filter(
    (o) => o.status === 'enviado' || o.status === 'entregado'
  ).length;
  const canceledOrdersCount = data.orders.filter((o) => o.status === 'cancelado').length;

  const kpis = [
    { label: 'Ventas del día', val: formatCop(salesTodayCop), mono: true },
    { label: 'Ventas del mes', val: formatCop(salesMonthCop), mono: true },
    { label: 'Ventas totales', val: formatCop(data.stats.totalSalesCop), mono: true },
    { label: 'Total de pedidos', val: String(data.stats.ordersCount), mono: true },
    { label: 'Pedidos pendientes', val: String(data.stats.pendingOrdersCount), mono: true },
    { label: 'Pedidos pagados', val: String(paidOrdersCount), mono: true },
    { label: 'Pedidos enviados', val: String(shippedOrdersCount), mono: true },
    { label: 'Pedidos cancelados', val: String(canceledOrdersCount), mono: true },
    { label: 'Productos disponibles', val: `${data.stats.publishedProductsCount}/${data.stats.productsCount}`, mono: true },
    { label: 'Productos agotados', val: String(data.stats.outOfStockCount), mono: true },
    { label: 'Pocas unidades', val: String(data.stats.lowStockCount ?? 0), mono: true },
    { label: 'Clientes registrados', val: String(data.stats.customersCount), mono: true },
    { label: 'Colecciones activas', val: String(data.stats.activeCollectionsCount), mono: true },
  ];

  const quickActions: Array<{ label: string; tab: AdminPermission; icon: React.ReactNode }> = [
    { label: 'Crear producto', tab: 'products', icon: <Plus className="w-3.5 h-3.5" /> },
    { label: 'Inventario', tab: 'inventory', icon: <Plus className="w-3.5 h-3.5" /> },
    { label: 'Notificaciones', tab: 'notifications', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { label: 'Subir diseño', tab: 'designs', icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { label: 'Crear colección', tab: 'collections', icon: <FolderPlus className="w-3.5 h-3.5" /> },
    { label: 'Cambiar portada', tab: 'hero', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { label: 'Crear promoción', tab: 'promotions', icon: <Tag className="w-3.5 h-3.5" /> },
    { label: 'Subir modelo', tab: 'models', icon: <UserPlus className="w-3.5 h-3.5" /> },
    { label: 'Editar apariencia', tab: 'appearance', icon: <Palette className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Centro de control integral
          </p>
          <h1 className="font-serif text-3xl md:text-4xl text-[#1A1A1A] mt-1">
            Dashboard YES
          </h1>
        </div>
        <p className="text-[12px] text-[#4F4438] font-mono">
          Última publicación: {new Date(data.publishedAt).toLocaleString('es-CO')}
        </p>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {kpis.map((k) => (
          <div key={k.label} className="bg-[#FFFFFF] border border-[#D8C1A3] p-4 md:p-5">
            <p className="text-[11px] uppercase tracking-[0.1em] text-[#4F4438]">{k.label}</p>
            <p className="font-mono text-xl md:text-2xl text-[#1A1A1A] tabular-nums mt-2 truncate">
              {k.val}
            </p>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
        <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438] mb-3.5">
          Accesos rápidos
        </p>
        <div className="flex flex-wrap gap-2">
          {quickActions.map((qa) => (
            <button
              key={qa.label}
              type="button"
              onClick={() => onJump(qa.tab)}
              className="px-4 py-2.5 bg-[#FAF8F5] border border-[#D8C1A3] hover:bg-[#0B4D5C] hover:text-[#F6E8D4] hover:border-[#0B4D5C] text-[12px] text-[#1A1A1A] transition-colors flex items-center gap-2 cursor-pointer"
            >
              {qa.icon}
              {qa.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sales Chart + Integration Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#D8C1A3] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">
                Evolución de ventas (COP)
              </p>
              <p className="text-[12.5px] text-[#4F4438] mt-0.5">
                Basado en pedidos reales registrados (excluyendo cancelados).
              </p>
            </div>
            <div className="flex bg-[#FAF8F5] p-1 gap-1">
              {([
                { id: 'daily', label: 'Día' },
                { id: 'weekly', label: 'Semana' },
                { id: 'monthly', label: 'Mes' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`px-3 py-1 text-[11px] uppercase tracking-[0.08em] cursor-pointer ${
                    range === r.id ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'text-[#4F4438]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-52 flex items-end gap-1.5 md:gap-2.5 border-b border-[#D8C1A3] pb-2">
            {series.map((pt, i) => {
              const pct = Math.max(pt.totalCop > 0 ? 6 : 2, Math.round((pt.totalCop / maxVal) * 100));
              return (
                <div key={i} className="flex-1 flex flex-col items-center justify-end h-full group relative">
                  <div
                    title={`${pt.label}: ${formatCop(pt.totalCop)} (${pt.count} pedidos)`}
                    className={`w-full transition-all ${pt.totalCop > 0 ? 'bg-[#0B4D5C] group-hover:bg-[#C4512E]' : 'bg-[#F2ECE3]'}`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex gap-1.5 md:gap-2.5 pt-2">
            {series.map((pt, i) => (
              <span key={i} className="flex-1 text-center text-[9.5px] font-mono text-[#4F4438] truncate">
                {pt.label}
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 space-y-2.5 text-[12.5px]">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438] mb-2">
              Estado de integraciones
            </p>
            <div className="flex justify-between">
              <span>Wompi</span>
              <span className="font-mono text-[#1A1A1A]">
                {data.integrations.wompiConfigured ? 'Conectado' : 'Pendiente Secret'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Mercado Pago</span>
              <span className="font-mono text-[#1A1A1A]">
                {data.integrations.mercadopagoConfigured ? 'Conectado' : 'Pendiente Secret'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Probador Virtual IA</span>
              <span className="font-mono text-[#1A1A1A]">
                {data.integrations.tryOnAiConfigured
                  ? (data.integrations.activeTryOnProvider || 'Activo').toUpperCase()
                  : 'Pendiente Secret'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Transferencia bancaria</span>
              <span className="font-mono text-[#1A1A1A]">
                {data.integrations.bankTransferConfigured ? 'Configurada' : 'Pendiente Secret'}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#D8C1A3]">
              <span>Confirmado / Entregado</span>
              <span className="font-mono tabular-nums">{formatCop(data.stats.confirmedRevenueCop)}</span>
            </div>
            <div className="flex justify-between text-[#4F4438]">
              <span>Pendiente cobro</span>
              <span className="font-mono tabular-nums">{formatCop(data.stats.pendingRevenueCop)}</span>
            </div>
          </div>

          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438] mb-3">
              Productos más vendidos
            </p>
            {data.topProducts.length === 0 ? (
              <p className="text-[12.5px] text-[#4F4438]">
                Aún sin ventas registradas.
              </p>
            ) : (
              <div className="space-y-2.5 text-[12.5px]">
                {data.topProducts.map((tp) => (
                  <div key={tp.sku} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[#1A1A1A]">{tp.name}</span>
                    <span className="font-mono text-[#4F4438] shrink-0">
                      {tp.qty} uds
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438] mb-3">
              Colecciones más consultadas
            </p>
            {!data.topCollections || data.topCollections.every((c) => c.viewCount === 0) ? (
              <p className="text-[12.5px] text-[#4F4438]">
                Aún sin consultas registradas en la tienda pública.
              </p>
            ) : (
              <div className="space-y-2.5 text-[12.5px]">
                {data.topCollections
                  .filter((c) => c.viewCount > 0)
                  .map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[#1A1A1A]">{c.name}</span>
                      <span className="font-mono text-[#4F4438] shrink-0">
                        {c.viewCount} {c.viewCount === 1 ? 'consulta' : 'consultas'}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6">
        <div className="flex items-center justify-between mb-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">
            Actividad administrativa reciente
          </p>
          <button
            type="button"
            onClick={() => onJump('audit')}
            className="text-[12px] underline underline-offset-4 text-[#1A1A1A] cursor-pointer"
          >
            Ver historial completo
          </button>
        </div>
        {data.auditLogs.length === 0 ? (
          <p className="text-[13px] text-[#4F4438]">Sin movimientos recientes registrados.</p>
        ) : (
          <div className="divide-y divide-[#D8C1A3] text-[12.5px]">
            {data.auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[10.5px] uppercase text-[#4F4438] mr-2">
                    [{log.module}]
                  </span>
                  <span className="text-[#1A1A1A]">{log.summary}</span>
                </div>
                <span className="text-[11px] font-mono text-[#4F4438]">
                  {log.actor} · {new Date(log.createdAt).toLocaleString('es-CO')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
