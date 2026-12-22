import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Truck } from 'lucide-react';
import type { ShippingZone } from '../../../types';
import { apiRequest } from '../../../lib/api';
import { formatCop } from '../../../lib/format';

interface ShippingTabProps {
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

const EMPTY = {
  name: '',
  regions: '',
  rateCop: 16000,
  freeThresholdCop: 0,
  estimatedDays: '2 a 5 días hábiles',
  carrierHint: '',
  active: true,
};

export const ShippingTab: React.FC<ShippingTabProps> = ({ onNotify, onStoreChanged }) => {
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [fallbackStandard, setFallbackStandard] = useState(16000);
  const [fallbackFree, setFallbackFree] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        zones: ShippingZone[];
        fallbackStandardCop: number;
        fallbackFreeThresholdCop: number;
      }>('/api/admin/shipping/zones', { useAdminToken: true });
      setZones(res.zones || []);
      setFallbackStandard(res.fallbackStandardCop || 0);
      setFallbackFree(res.fallbackFreeThresholdCop || 0);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron cargar las zonas de envío.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const reset = () => {
    setEditingId(null);
    setForm({ ...EMPTY });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiRequest(`/api/admin/shipping/zones/${editingId}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(form),
        });
        onNotify('Zona de envío actualizada.');
      } else {
        await apiRequest('/api/admin/shipping/zones', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(form),
        });
        onNotify('Zona de envío agregada.');
      }
      reset();
      await load();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la zona.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Eliminar esta zona de envío?')) return;
    await apiRequest(`/api/admin/shipping/zones/${id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    await load();
    onStoreChanged();
    onNotify('Zona eliminada.');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D8C1A3] pb-5">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Tarifas reales por cobertura · Sin tarifas inventadas
        </p>
        <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Envíos y zonas de cobertura</h1>
        <p className="text-[13px] text-[#4F4438] mt-1">
          Mientras no crees zonas específicas, se aplica la tarifa general configurada ({formatCop(fallbackStandard)}
          {fallbackFree > 0 ? `, envío gratis desde ${formatCop(fallbackFree)}` : ''}).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
        <input
          required
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="Nombre de la zona (ej. Costa Caribe)"
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <input
          value={form.regions}
          onChange={(e) => setForm((f) => ({ ...f, regions: e.target.value }))}
          placeholder="Ciudades / departamentos cubiertos"
          className="md:col-span-2 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Tarifa COP</span>
          <input type="number" min={0} value={form.rateCop} onChange={(e) => setForm((f) => ({ ...f, rateCop: Number(e.target.value) }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[#1A1A1A]" />
        </label>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Envío gratis desde COP (0 = no aplica)</span>
          <input type="number" min={0} value={form.freeThresholdCop} onChange={(e) => setForm((f) => ({ ...f, freeThresholdCop: Number(e.target.value) }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[#1A1A1A]" />
        </label>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Tiempo estimado</span>
          <input value={form.estimatedDays} onChange={(e) => setForm((f) => ({ ...f, estimatedDays: e.target.value }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[#1A1A1A]" />
        </label>
        <input
          value={form.carrierHint}
          onChange={(e) => setForm((f) => ({ ...f, carrierHint: e.target.value }))}
          placeholder="Transportadora sugerida (ej. Coordinadora, Servientrega)"
          className="md:col-span-2 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[12px] cursor-pointer">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Activa
          </label>
          <div className="flex gap-2">
            {editingId && (
              <button type="button" onClick={reset} className="px-3 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer">
                Cancelar
              </button>
            )}
            <button type="submit" className="px-4 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              {editingId ? 'Guardar' : 'Agregar zona'}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <p className="text-[13px] text-[#4F4438]">Cargando zonas de envío...</p>
      ) : zones.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-8 text-center text-[13px] text-[#4F4438]">
          <Truck className="w-6 h-6 mx-auto mb-2 opacity-40" />
          Sin zonas personalizadas aún. Configura aquí las tarifas reales de tu tienda cuando lo necesites.
        </div>
      ) : (
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] divide-y divide-[#D8C1A3]">
          {zones.map((z) => (
            <div key={z.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-medium text-[#1A1A1A]">
                  {z.name} <span className="font-mono text-[12px] text-[#4F4438]">· {formatCop(z.rateCop)}</span>
                </p>
                <p className="text-[12px] text-[#4F4438]">
                  {z.regions || 'Cobertura general'} · {z.estimatedDays}
                  {z.carrierHint ? ` · ${z.carrierHint}` : ''}
                </p>
                {z.freeThresholdCop > 0 && (
                  <p className="text-[11px] font-mono text-[#1D5B37]">
                    Gratis desde {formatCop(z.freeThresholdCop)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 text-[12px]">
                <span className={`font-mono text-[10.5px] uppercase px-2 py-0.5 ${z.active ? 'bg-[#E8F3EC] text-[#1D5B37]' : 'bg-[#F2ECE3] text-[#4F4438]'}`}>
                  {z.active ? 'Activa' : 'Inactiva'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(z.id);
                    setForm({
                      name: z.name,
                      regions: z.regions,
                      rateCop: z.rateCop,
                      freeThresholdCop: z.freeThresholdCop,
                      estimatedDays: z.estimatedDays,
                      carrierHint: z.carrierHint,
                      active: z.active,
                    });
                  }}
                  className="underline cursor-pointer"
                >
                  Editar
                </button>
                <button type="button" onClick={() => handleDelete(z.id)} className="text-[#C4512E] cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
