import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import type { StoreAnnouncement } from '../../../types';
import { apiRequest } from '../../../lib/api';

interface AnnouncementsTabProps {
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

const EMPTY_FORM = {
  title: '',
  message: '',
  type: 'top_bar' as StoreAnnouncement['type'],
  fontFamily: 'Manrope',
  fontSizePx: 12,
  textColor: '#F6E8D4',
  bgColor: '#0B4D5C',
  position: 'top' as StoreAnnouncement['position'],
  ctaLabel: '',
  ctaUrl: '',
  startDate: '',
  endDate: '',
  devices: 'all' as StoreAnnouncement['devices'],
  placement: 'all' as StoreAnnouncement['placement'],
  active: true,
};

export const AnnouncementsTab: React.FC<AnnouncementsTabProps> = ({ onNotify, onStoreChanged }) => {
  const [items, setItems] = useState<StoreAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ announcements: StoreAnnouncement[] }>('/api/admin/announcements', {
        useAdminToken: true,
      });
      setItems(res.announcements || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron cargar los avisos.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/admin/announcements/${editingId}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(form),
        });
        onNotify('Aviso actualizado.');
      } else {
        await apiRequest('/api/admin/announcements', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(form),
        });
        onNotify('Aviso creado.');
      }
      resetForm();
      await load();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando el aviso.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    await apiRequest(`/api/admin/announcements/${id}/duplicate`, {
      method: 'POST',
      useAdminToken: true,
    });
    await load();
    onNotify('Aviso duplicado en estado inactivo.');
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Eliminar este aviso definitivamente?')) return;
    await apiRequest(`/api/admin/announcements/${id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    await load();
    onStoreChanged();
    onNotify('Aviso eliminado.');
  };

  const toggleActive = async (a: StoreAnnouncement) => {
    await apiRequest(`/api/admin/announcements/${a.id}`, {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ active: !a.active }),
    });
    await load();
    onStoreChanged();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D8C1A3] pb-5">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Barra superior, ventanas emergentes y campañas programadas
        </p>
        <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Avisos y anuncios</h1>
      </div>

      {/* Live Preview */}
      {(form.title || form.message) && (
        <div className="space-y-1.5">
          <p className="text-[10.5px] font-mono uppercase text-[#4F4438]">Vista previa del aviso</p>
          <div
            className="px-4 py-3 flex flex-wrap items-center justify-center gap-3 text-center border border-[#D8C1A3]"
            style={{
              backgroundColor: form.bgColor,
              color: form.textColor,
              fontFamily: form.fontFamily,
              fontSize: `${form.fontSizePx}px`,
            }}
          >
            <span className="font-medium">{form.title}</span>
            {form.message && <span>{form.message}</span>}
            {form.ctaLabel && (
              <span className="underline underline-offset-4 font-semibold">{form.ctaLabel}</span>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
        <input
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          placeholder="Título breve (ej. Envío gratis)"
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <select
          value={form.type}
          onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as StoreAnnouncement['type'] }))}
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        >
          <option value="top_bar">Barra superior de anuncios</option>
          <option value="popup">Ventana emergente</option>
          <option value="banner">Banner promocional</option>
          <option value="inline">Aviso integrado</option>
        </select>
        <select
          value={form.devices}
          onChange={(e) => setForm((f) => ({ ...f, devices: e.target.value as StoreAnnouncement['devices'] }))}
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        >
          <option value="all">Escritorio y celular</option>
          <option value="desktop">Solo escritorio</option>
          <option value="mobile">Solo celular</option>
        </select>
        <input
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
          placeholder="Mensaje completo del aviso"
          className="md:col-span-3 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <input
          value={form.ctaLabel}
          onChange={(e) => setForm((f) => ({ ...f, ctaLabel: e.target.value }))}
          placeholder="Texto del botón/enlace (opcional)"
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <input
          value={form.ctaUrl}
          onChange={(e) => setForm((f) => ({ ...f, ctaUrl: e.target.value }))}
          placeholder="Enlace o #seccion (opcional)"
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        />
        <select
          value={form.placement}
          onChange={(e) => setForm((f) => ({ ...f, placement: e.target.value as StoreAnnouncement['placement'] }))}
          className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
        >
          <option value="all">Toda la tienda</option>
          <option value="home">Solo portada</option>
          <option value="catalog">Solo catálogo</option>
          <option value="checkout">Solo checkout</option>
        </select>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Color fondo</span>
          <input type="color" value={form.bgColor} onChange={(e) => setForm((f) => ({ ...f, bgColor: e.target.value }))} className="w-full h-9 border border-[#D8C1A3]" />
        </label>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Color texto</span>
          <input type="color" value={form.textColor} onChange={(e) => setForm((f) => ({ ...f, textColor: e.target.value }))} className="w-full h-9 border border-[#D8C1A3]" />
        </label>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Tamaño (px)</span>
          <input type="number" min={10} max={32} value={form.fontSizePx} onChange={(e) => setForm((f) => ({ ...f, fontSizePx: Number(e.target.value) }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[#1A1A1A]" />
        </label>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Fecha inicio (opcional)</span>
          <input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[#1A1A1A]" />
        </label>
        <label className="text-[11px] text-[#4F4438] space-y-1">
          <span>Fecha fin (opcional)</span>
          <input type="date" value={form.endDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[#1A1A1A]" />
        </label>
        <div className="flex items-end justify-between gap-2">
          <label className="flex items-center gap-2 text-[12px] cursor-pointer pb-2">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Activo
          </label>
          <div className="flex gap-2">
            {editingId && (
              <button type="button" onClick={resetForm} className="px-3 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer">
                Cancelar
              </button>
            )}
            <button type="submit" disabled={saving} className="px-4 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-3.5 h-3.5" />
              {editingId ? 'Actualizar' : 'Crear aviso'}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <p className="text-[13px] text-[#4F4438]">Cargando avisos...</p>
      ) : items.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-8 text-center text-[13px] text-[#4F4438]">
          Aún no hay avisos publicados. La tienda conserva su encabezado limpio original hasta que actives uno.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((a) => (
            <div key={a.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 border border-[#D8C1A3]" style={{ backgroundColor: a.bgColor }} />
                  <p className="font-medium text-[#1A1A1A]">{a.title}</p>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 bg-[#F2ECE3] text-[#4F4438]">
                    {a.type}
                  </span>
                </div>
                <p className="text-[12.5px] text-[#4F4438]">{a.message}</p>
                <p className="text-[11px] font-mono text-[#4F4438]">
                  {a.devices} · {a.placement}
                  {a.startDate || a.endDate ? ` · ${a.startDate || 'inicio'} → ${a.endDate || 'sin fin'}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleActive(a)}
                  className={`px-3 py-1.5 text-[11px] font-mono uppercase cursor-pointer border ${
                    a.active ? 'bg-[#E8F3EC] text-[#1D5B37] border-[#B6DEC3]' : 'bg-white text-[#4F4438] border-[#D8C1A3]'
                  }`}
                >
                  {a.active ? 'Activo' : 'Pausado'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(a.id);
                    setForm({ ...a });
                  }}
                  className="text-[12px] underline cursor-pointer"
                >
                  Editar
                </button>
                <button type="button" onClick={() => handleDuplicate(a.id)} className="p-1.5 cursor-pointer" title="Duplicar">
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleDelete(a.id)} className="p-1.5 text-[#C4512E] cursor-pointer" title="Eliminar">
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
