import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { FittingAccessoryCategory, FittingAccessoryItem } from '../../../types';
import { apiRequest } from '../../../lib/api';
import { formatCop, isSafeMediaUrl } from '../../../lib/format';
import { readFileAsDataUrl } from '../adminTypes';
import type { FittingManagerState } from './fittingTypes';

interface FittingAccessoriesTabProps {
  state: FittingManagerState;
  isOwner?: boolean;
  onNotify: (msg: string) => void;
}

const ACCESSORY_CATEGORIES: Array<{ id: FittingAccessoryCategory; label: string }> = [
  { id: 'gorras', label: 'Gorras' },
  { id: 'sombreros', label: 'Sombreros' },
  { id: 'gafas', label: 'Gafas' },
  { id: 'bolsos', label: 'Bolsos' },
  { id: 'carteras', label: 'Carteras' },
  { id: 'collares', label: 'Collares' },
  { id: 'pulseras', label: 'Pulseras' },
  { id: 'aretes', label: 'Aretes' },
  { id: 'otros', label: 'Otros accesorios' },
];

export const FittingAccessoriesTab: React.FC<FittingAccessoriesTabProps> = ({
  state,
  isOwner = false,
  onNotify,
}) => {
  const [accessories, setAccessories] = useState<FittingAccessoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<FittingAccessoryItem> | null>(null);
  const [colorsInput, setColorsInput] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAccessories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ accessories: FittingAccessoryItem[] }>(
        '/api/admin/fitting/accessories',
        { useAdminToken: true }
      );
      setAccessories(res.accessories || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron cargar los accesorios.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadAccessories();
  }, [loadAccessories]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = {
        ...editing,
        colors: colorsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        imageDataUrl: imageDataUrl || undefined,
      };
      if (editing.id) {
        await apiRequest(`/api/admin/fitting/accessories/${editing.id}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Accesorio actualizado.');
      } else {
        await apiRequest('/api/admin/fitting/accessories', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Accesorio agregado al probador virtual.');
      }
      setEditing(null);
      setImageDataUrl(null);
      await loadAccessories();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando accesorio.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (acc: FittingAccessoryItem) => {
    if (!window.confirm(`¿Eliminar el accesorio "${acc.name}"?`)) return;
    await apiRequest(`/api/admin/fitting/accessories/${acc.id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    onNotify(`Accesorio eliminado: ${acc.name}`);
    await loadAccessories();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="font-serif text-2xl text-[#1A1A1A]">Accesorios del probador virtual</h2>
          <p className="text-[12.5px] text-[#4F4438]">
            Administra gorras, sombreros, gafas, bolsos, carteras, collares, pulseras, aretes y vinculación opcional con el catálogo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setImageDataUrl(null);
            setColorsInput('Negro, Marfil');
            setEditing({
              name: '',
              category: 'gorras',
              description: '',
              priceCop: 0,
              productId: '',
              active: true,
            });
          }}
          className="px-4 py-2 bg-[#0B4D5C] text-white text-[12px] flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Nuevo accesorio
        </button>
      </div>

      {loading ? (
        <p className="text-[13px] text-[#4F4438]">Cargando accesorios...</p>
      ) : accessories.length === 0 ? (
        <div className="p-8 bg-[#F6E8D4] border border-dashed border-[#D8C1A3] text-center text-[13px] text-[#4F4438]">
          Aún no hay accesorios registrados. Agrega gorras, gafas, bolsos o joyería para organizarlos en el probador.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accessories.map((acc) => (
            <div key={acc.id} className="bg-[#F6E8D4] border border-[#D8C1A3] p-4 space-y-2.5">
              {acc.imageUrl && isSafeMediaUrl(acc.imageUrl) && (
                <img
                  src={acc.imageUrl}
                  alt={acc.name}
                  className="w-full h-40 object-cover border border-[#D8C1A3] bg-white"
                />
              )}
              <div>
                <p className="text-[10.5px] font-mono uppercase text-[#4F4438]">
                  {ACCESSORY_CATEGORIES.find((c) => c.id === acc.category)?.label || acc.category}
                  {!acc.active ? ' · Inactivo' : ''}
                </p>
                <p className="font-medium text-[#1A1A1A] text-[14px]">{acc.name}</p>
                {acc.priceCop > 0 && (
                  <p className="font-mono text-[12.5px] text-[#4F4438]">{formatCop(acc.priceCop)}</p>
                )}
              </div>
              {acc.colors.length > 0 && (
                <p className="text-[11.5px] text-[#4F4438]">Colores: {acc.colors.join(', ')}</p>
              )}
              <div className="flex justify-between items-center pt-2 border-t border-[#D8C1A3]">
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl(null);
                    setColorsInput((acc.colors || []).join(', '));
                    setEditing({ ...acc });
                  }}
                  className="text-[12px] underline cursor-pointer"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(acc)}
                  className="text-[#C4512E] cursor-pointer"
                  title="Eliminar"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl bg-[#F6E8D4] border border-[#D8C1A3] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex justify-between items-center border-b border-[#D8C1A3] pb-3">
              <h3 className="font-serif text-2xl text-[#1A1A1A]">
                {editing.id ? 'Editar accesorio' : 'Nuevo accesorio'}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <input
                required
                disabled={Boolean(editing.id && !isOwner)}
                title={editing.id && !isOwner ? 'Solo el rol de administrador principal puede editar el nombre.' : undefined}
                placeholder={editing.id && !isOwner ? 'Nombre (solo rol Administrador)' : 'Nombre del accesorio *'}
                value={editing.name || ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="bg-white border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <select
                value={editing.category || 'gorras'}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    category: e.target.value as FittingAccessoryCategory,
                  })
                }
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              >
                {ACCESSORY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                placeholder="Precio COP (opcional)"
                value={editing.priceCop ?? 0}
                onChange={(e) => setEditing({ ...editing, priceCop: Number(e.target.value) })}
                className="bg-white border border-[#D8C1A3] px-3 py-2 font-mono"
              />
              <select
                value={editing.productId || ''}
                onChange={(e) => {
                  const prodId = e.target.value;
                  const prod = state.products.find((p) => p.id === prodId);
                  setEditing({
                    ...editing,
                    productId: prodId,
                    name: editing.name || prod?.name || '',
                    priceCop: editing.priceCop || prod?.priceCop || 0,
                  });
                }}
                className="bg-white border border-[#D8C1A3] px-3 py-2"
              >
                <option value="">Sin vincular al catálogo</option>
                {state.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    Vincular: {p.name}
                  </option>
                ))}
              </select>
            </div>

            <input
              placeholder="Colores separados por coma (ej. Negro, Marfil, Arena)"
              value={colorsInput}
              onChange={(e) => setColorsInput(e.target.value)}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
            />
            <textarea
              rows={2}
              disabled={Boolean(editing.id && !isOwner)}
              title={editing.id && !isOwner ? 'Solo el rol de administrador principal puede editar la descripción.' : undefined}
              placeholder={editing.id && !isOwner ? 'Descripción (solo rol Administrador)' : 'Descripción breve u opciones de configuración'}
              value={editing.description || ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px] disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <div className="space-y-1 text-[12px]">
              <label className="text-[#4F4438] block">Fotografía (JPG, PNG, WEBP)</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setImageDataUrl(await readFileAsDataUrl(f));
                }}
                className="w-full bg-white border border-[#D8C1A3] px-3 py-1.5"
              />
            </div>

            <label className="flex items-center gap-2 text-[12.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active !== false}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
              />
              Accesorio activo en el probador
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8C1A3]">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer"
              >
                {saving ? 'Guardando...' : 'Guardar accesorio'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
