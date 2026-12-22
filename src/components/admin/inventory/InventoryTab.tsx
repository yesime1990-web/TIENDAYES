import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Package,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { InventoryMovementRecord, ProductColor } from '../../../types';
import { apiRequest } from '../../../lib/api';

interface InventoryTabProps {
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

interface InventoryProductRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  stock: number;
  available: boolean;
  sizes: string[];
  colors: ProductColor[];
  variantStock?: Record<string, number> | null;
  frontImageUrl?: string;
  lowStock: boolean;
  outOfStock: boolean;
}

interface InventoryState {
  threshold: number;
  summary: {
    productsCount: number;
    availableCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalUnits: number;
  };
  products: InventoryProductRow[];
  movements: InventoryMovementRecord[];
}

const MOVEMENT_LABELS: Record<InventoryMovementRecord['type'], string> = {
  entrada: 'Entrada',
  salida: 'Salida',
  ajuste: 'Ajuste directo',
  venta: 'Venta online',
  cancelacion: 'Cancelación',
};

export const InventoryTab: React.FC<InventoryTabProps> = ({ onNotify, onStoreChanged }) => {
  const [state, setState] = useState<InventoryState | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all');
  const [adjusting, setAdjusting] = useState<InventoryProductRow | null>(null);
  const [type, setType] = useState<'entrada' | 'salida' | 'ajuste'>('entrada');
  const [quantity, setQuantity] = useState(1);
  const [size, setSize] = useState('');
  const [colorName, setColorName] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [variantTarget, setVariantTarget] = useState<InventoryProductRow | null>(null);
  const [variantDraft, setVariantDraft] = useState<Record<string, number>>({});
  const [savingVariants, setSavingVariants] = useState(false);

  const openVariantModal = (p: InventoryProductRow) => {
    const next: Record<string, number> = {};
    const sizes = p.sizes.length > 0 ? p.sizes : ['UNICA'];
    const colors = p.colors.length > 0 ? p.colors : [{ name: 'Base', hex: '#F3EFE7', code: 'base' }];
    for (const sz of sizes) {
      for (const col of colors) {
        const key = `${sz}::${col.code}`;
        next[key] = p.variantStock && key in p.variantStock ? Math.max(0, Number(p.variantStock[key]) || 0) : 0;
      }
    }
    setVariantDraft(next);
    setVariantTarget(p);
  };

  const handleSaveVariants = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variantTarget) return;
    setSavingVariants(true);
    try {
      await apiRequest(`/api/admin/inventory/${variantTarget.id}/variants`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ variantStock: variantDraft }),
      });
      onNotify(`Stock por talla y color actualizado: ${variantTarget.name}`);
      setVariantTarget(null);
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la matriz de variantes.');
    } finally {
      setSavingVariants(false);
    }
  };

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<InventoryState>('/api/admin/inventory/state', {
        useAdminToken: true,
      });
      setState(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cargar el inventario.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjusting) return;
    setSaving(true);
    try {
      await apiRequest('/api/admin/inventory/adjust', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          productId: adjusting.id,
          type,
          quantity,
          size: size || undefined,
          colorName: colorName || undefined,
          reason: reason.trim() || `Movimiento ${type} desde administrador`,
        }),
      });
      onNotify(`Existencias actualizadas: ${adjusting.name}`);
      setAdjusting(null);
      setReason('');
      setSize('');
      setColorName('');
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !state) {
    return <p className="text-[13px] text-[#4F4438]">Cargando control de inventario...</p>;
  }

  const visibleProducts = state.products.filter((p) => {
    if (filter === 'low') return p.lowStock;
    if (filter === 'out') return p.outOfStock;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Control de existencias · Umbral bajo: ≤ {state.threshold} uds
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Inventario y movimientos</h1>
        </div>
        <button
          type="button"
          onClick={loadState}
          className="px-4 py-2 border border-[#D8C1A3] text-[12px] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Actualizar
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: 'Unidades totales', val: state.summary.totalUnits, tone: 'text-[#1A1A1A]' },
          { label: 'Referencias activas', val: state.summary.availableCount, tone: 'text-[#1A1A1A]' },
          { label: 'Existencias bajas', val: state.summary.lowStockCount, tone: 'text-[#8A5A1A]' },
          { label: 'Agotados', val: state.summary.outOfStockCount, tone: 'text-[#C4512E]' },
        ].map((k) => (
          <div key={k.label} className="bg-[#FFFFFF] border border-[#D8C1A3] p-4">
            <p className="text-[11px] uppercase tracking-[0.1em] text-[#4F4438]">{k.label}</p>
            <p className={`font-mono text-2xl tabular-nums mt-1.5 ${k.tone}`}>{k.val}</p>
          </div>
        ))}
      </div>

      {/* Filter buttons */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `Todos (${state.products.length})` },
            { id: 'low', label: `Stock bajo (${state.summary.lowStockCount})` },
            { id: 'out', label: `Agotados (${state.summary.outOfStockCount})` },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3.5 py-1.5 text-[12px] border cursor-pointer ${
              filter === f.id
                ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]'
                : 'bg-[#FFFFFF] border-[#D8C1A3] text-[#4F4438]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Products Stock Table */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-[#F2ECE3] text-left text-[11px] uppercase tracking-[0.08em] text-[#4F4438]">
            <tr>
              <th className="p-3">Producto</th>
              <th className="p-3">SKU</th>
              <th className="p-3">Tallas / Colores</th>
              <th className="p-3 text-right">Stock</th>
              <th className="p-3">Estado</th>
              <th className="p-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8C1A3]">
            {visibleProducts.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#4F4438]">
                  No hay productos en este filtro.
                </td>
              </tr>
            ) : (
              visibleProducts.map((p) => (
                <tr key={p.id}>
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <Package className="w-4 h-4 text-[#4F4438] shrink-0" />
                      <span className="font-medium text-[#1A1A1A]">{p.name}</span>
                    </div>
                  </td>
                  <td className="p-3 font-mono text-[12px] text-[#4F4438]">{p.sku}</td>
                  <td className="p-3 text-[11.5px] text-[#4F4438]">
                    {p.sizes.join(', ')} · {p.colors.length} color(es)
                  </td>
                  <td className="p-3 text-right font-mono font-semibold tabular-nums">{p.stock}</td>
                  <td className="p-3">
                    {p.outOfStock ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FBF3ED] text-[#C4512E] text-[10.5px] font-mono uppercase">
                        <AlertTriangle className="w-3 h-3" /> Agotado
                      </span>
                    ) : p.lowStock ? (
                      <span className="px-2 py-0.5 bg-[#FBF6EA] text-[#8A5A1A] text-[10.5px] font-mono uppercase">
                        Stock bajo
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-[#E8F3EC] text-[#1D5B37] text-[10.5px] font-mono uppercase">
                        Disponible
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => openVariantModal(p)}
                      className="px-2.5 py-1.5 border border-[#D8C1A3] hover:border-[#0B4D5C] text-[11.5px] cursor-pointer"
                    >
                      {p.variantStock ? 'Variantes ✓' : 'Variantes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjusting(p);
                        setType('entrada');
                        setQuantity(5);
                      }}
                      className="px-3 py-1.5 border border-[#0B4D5C] text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      Mover stock
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Movements Ledger */}
      <div className="space-y-2.5">
        <h2 className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Historial de movimientos ({state.movements.length})
        </h2>
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="bg-[#FAF8F5] text-left text-[10.5px] uppercase text-[#4F4438]">
              <tr>
                <th className="p-2.5">Fecha</th>
                <th className="p-2.5">Producto</th>
                <th className="p-2.5">Tipo</th>
                <th className="p-2.5 text-right">Cambio</th>
                <th className="p-2.5 text-right">Antes → Después</th>
                <th className="p-2.5">Motivo / Responsable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D8C1A3]">
              {state.movements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#4F4438]">
                    Aún no hay movimientos registrados. Las ventas y ajustes quedarán trazados aquí automáticamente.
                  </td>
                </tr>
              ) : (
                state.movements.map((m) => (
                  <tr key={m.id}>
                    <td className="p-2.5 font-mono text-[11px] whitespace-nowrap text-[#4F4438]">
                      {new Date(m.createdAt).toLocaleString('es-CO')}
                    </td>
                    <td className="p-2.5 font-medium text-[#1A1A1A]">
                      {m.productName}
                      {m.size || m.colorName ? (
                        <span className="text-[#4F4438] font-normal">
                          {' '}({[m.size, m.colorName].filter(Boolean).join(', ')})
                        </span>
                      ) : null}
                    </td>
                    <td className="p-2.5">{MOVEMENT_LABELS[m.type]}</td>
                    <td className="p-2.5 text-right font-mono">
                      <span className={m.quantityDelta >= 0 ? 'text-[#1D5B37]' : 'text-[#C4512E]'}>
                        {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </span>
                    </td>
                    <td className="p-2.5 text-right font-mono text-[#4F4438]">
                      {m.previousStock} → {m.nextStock}
                    </td>
                    <td className="p-2.5 text-[#4F4438]">
                      {m.reason} <span className="text-[10.5px] font-mono">({m.actor})</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60">
          <form
            onSubmit={handleAdjust}
            className="w-full max-w-lg bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-[#D8C1A3] pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#1A1A1A]">{adjusting.name}</h3>
                <p className="text-[12px] font-mono text-[#4F4438]">
                  SKU {adjusting.sku} · Stock actual: {adjusting.stock} uds
                </p>
              </div>
              <button type="button" onClick={() => setAdjusting(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[12px]">
              {(
                [
                  { id: 'entrada', label: 'Entrada', icon: <ArrowUpCircle className="w-3.5 h-3.5" /> },
                  { id: 'salida', label: 'Salida', icon: <ArrowDownCircle className="w-3.5 h-3.5" /> },
                  { id: 'ajuste', label: 'Fijar exacto', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setType(opt.id)}
                  className={`py-2 px-2 border flex items-center justify-center gap-1.5 cursor-pointer ${
                    type === opt.id ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]' : 'bg-white border-[#D8C1A3]'
                  }`}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px]">
              <label className="space-y-1">
                <span className="text-[#4F4438]">{type === 'ajuste' ? 'Nuevo stock' : 'Unidades'}</span>
                <input
                  type="number"
                  required
                  min={type === 'ajuste' ? 0 : 1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full bg-white border border-[#D8C1A3] px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Talla (opcional)</span>
                <select
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  className="w-full bg-white border border-[#D8C1A3] px-2 py-2"
                >
                  <option value="">General</option>
                  {adjusting.sizes.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Color (opcional)</span>
                <select
                  value={colorName}
                  onChange={(e) => setColorName(e.target.value)}
                  className="w-full bg-white border border-[#D8C1A3] px-2 py-2"
                >
                  <option value="">General</option>
                  {adjusting.colors.map((c) => (
                    <option key={c.code} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Motivo (ej. reposición taller, merma, conteo físico)"
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-[#D8C1A3]">
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer"
              >
                {saving ? 'Guardando...' : 'Registrar movimiento'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Variant Stock Matrix Modal */}
      {variantTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60">
          <form
            onSubmit={handleSaveVariants}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4"
          >
            <div className="flex items-start justify-between border-b border-[#D8C1A3] pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#1A1A1A]">Stock por talla y color</h3>
                <p className="text-[12px] font-mono text-[#4F4438]">
                  {variantTarget.name} · Total calculado:{' '}
                  {Object.values(variantDraft).reduce((s, n) => s + (Number(n) || 0), 0)} uds
                </p>
              </div>
              <button type="button" onClick={() => setVariantTarget(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[12px] text-[#4F4438]">
              Al guardar, el stock total del producto se sincronizará con la suma de estas variantes y cada pedido descontará exactamente la talla y el color comprados.
            </p>
            <div className="overflow-x-auto border border-[#D8C1A3]">
              <table className="w-full text-[12px]">
                <thead className="bg-[#F2ECE3] text-[10.5px] uppercase text-[#4F4438]">
                  <tr>
                    <th className="p-2.5 text-left">Talla</th>
                    {(variantTarget.colors.length > 0 ? variantTarget.colors : [{ name: 'Base', hex: '#F3EFE7', code: 'base' }]).map((col) => (
                      <th key={col.code} className="p-2.5 text-center">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 border border-[#D8C1A3]" style={{ backgroundColor: col.hex }} />
                          {col.name}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8C1A3]">
                  {(variantTarget.sizes.length > 0 ? variantTarget.sizes : ['UNICA']).map((sz) => (
                    <tr key={sz}>
                      <td className="p-2.5 font-mono font-semibold text-[#1A1A1A]">{sz}</td>
                      {(variantTarget.colors.length > 0 ? variantTarget.colors : [{ name: 'Base', hex: '#F3EFE7', code: 'base' }]).map((col) => {
                        const key = `${sz}::${col.code}`;
                        return (
                          <td key={key} className="p-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={100000}
                              value={variantDraft[key] ?? 0}
                              onChange={(e) =>
                                setVariantDraft((prev) => ({
                                  ...prev,
                                  [key]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                }))
                              }
                              className="w-20 bg-white border border-[#D8C1A3] px-2 py-1 text-center font-mono"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#D8C1A3]">
              <button
                type="button"
                onClick={() => setVariantTarget(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingVariants}
                className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer"
              >
                {savingVariants ? 'Guardando...' : 'Guardar matriz de stock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
