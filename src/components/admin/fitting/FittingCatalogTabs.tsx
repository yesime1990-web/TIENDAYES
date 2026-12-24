import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DesignAsset,
  FittingColorItem,
  FittingGarmentItem,
  FittingPrintAlign,
  GarmentSilhouette,
  ModelBodyType,
  ModelLine,
  ModelReference,
  ModelSkinTone,
} from '../../../types';
import { apiRequest, getAdminToken, resolveApiUrl } from '../../../lib/api';
import { formatCop } from '../../../lib/format';
import { readFileAsDataUrl } from '../adminTypes';
import { AuthorArtworkSvg } from '../../AuthorArtworks';
import {
  BODY_TYPE_OPTIONS,
  parseCommaList,
  PRINT_LOCATION_OPTIONS,
  SILHOUETTE_OPTIONS,
  SKIN_TONE_OPTIONS,
  type FittingManagerState,
} from './fittingTypes';

interface SubTabProps {
  state: FittingManagerState;
  isOwner?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

// --- SUBMENU 2: MIS MODELOS ---
export const FittingModelsTab: React.FC<SubTabProps> = ({ state, isOwner = false, onRefresh, onNotify }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [gender, setGender] = useState<'femenino' | 'masculino' | 'unisex'>('femenino');
  const [category, setCategory] = useState(state.draft.modelCategories[0] || 'Editorial');
  const [newCategory, setNewCategory] = useState('');
  const [line, setLine] = useState<ModelLine>('editorial');
  const [bodyType, setBodyType] = useState<ModelBodyType>('media');
  const [skinTone, setSkinTone] = useState<ModelSkinTone>('medio');
  const [hairStyle, setHairStyle] = useState('');
  const [heightLabel, setHeightLabel] = useState('1.70 m');
  const [location, setLocation] = useState('Colombia');
  const [featured, setFeatured] = useState(false);
  const [active, setActive] = useState(true);
  const [frontDataUrl, setFrontDataUrl] = useState('');
  const [backDataUrl, setBackDataUrl] = useState('');
  const [profileDataUrl, setProfileDataUrl] = useState('');
  const [shirtMaskDataUrl, setShirtMaskDataUrl] = useState('');
  const [backShirtMaskDataUrl, setBackShirtMaskDataUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const orderedModels = [...state.models].sort((a, b) => {
    const oa = state.draft.appearance.modelOrderIds.indexOf(a.id);
    const ob = state.draft.appearance.modelOrderIds.indexOf(b.id);
    return (oa === -1 ? 999 : oa) - (ob === -1 ? 999 : ob);
  });

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setGender('femenino');
    setCategory(state.draft.modelCategories[0] || 'Editorial');
    setLine('editorial');
    setBodyType('media');
    setSkinTone('medio');
    setHairStyle('');
    setHeightLabel('1.70 m');
    setLocation('Colombia');
    setFeatured(false);
    setActive(true);
    setFrontDataUrl('');
    setBackDataUrl('');
    setProfileDataUrl('');
    setShirtMaskDataUrl('');
    setBackShirtMaskDataUrl('');
  };

  const loadModelForEdit = (m: ModelReference) => {
    setEditingId(m.id);
    setName(m.name);
    setCode(m.code || '');
    setGender(m.gender);
    setCategory(m.category || (m.line === 'editorial' ? 'Editorial' : 'Natural y diverso'));
    setLine(m.line);
    setBodyType(m.bodyType);
    setSkinTone(m.skinTone);
    setHairStyle(m.hairStyle);
    setHeightLabel(m.heightLabel);
    setLocation(m.location);
    setFeatured(Boolean(m.featured));
    setActive(state.draft.enabledModelIds.includes(m.id) && m.active);
    setFrontDataUrl('');
    setBackDataUrl('');
    setProfileDataUrl('');
    setShirtMaskDataUrl('');
    setBackShirtMaskDataUrl('');
  };

  const handleAddCategory = async () => {
    const clean = newCategory.trim();
    if (!clean) return;
    if (state.draft.modelCategories.includes(clean)) {
      setCategory(clean);
      setNewCategory('');
      return;
    }
    await apiRequest('/api/admin/fitting/draft/save', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ modelCategories: [...state.draft.modelCategories, clean] }),
    });
    setCategory(clean);
    setNewCategory('');
    await onRefresh();
    onNotify(`Categoría de modelo "${clean}" añadida.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name,
        code,
        gender,
        category,
        line,
        bodyType,
        skinTone,
        hairStyle: hairStyle || 'Natural',
        heightLabel,
        location,
        featured,
        active,
      };
      if (frontDataUrl) payload.frontImageDataUrl = frontDataUrl;
      if (backDataUrl) payload.backImageDataUrl = backDataUrl;
      if (profileDataUrl) payload.profileImageDataUrl = profileDataUrl;
      if (shirtMaskDataUrl) payload.shirtMaskDataUrl = shirtMaskDataUrl;
      if (backShirtMaskDataUrl) payload.backShirtMaskDataUrl = backShirtMaskDataUrl;

      if (editingId) {
        await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Modelo actualizado en borrador.');
      } else {
        await apiRequest('/api/admin/fitting/models', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Modelo creado en borrador. Asócialo manualmente a sus prendas en "Asociaciones".');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el modelo.');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= orderedModels.length) return;
    const ids = orderedModels.map((m) => m.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await apiRequest('/api/admin/fitting/models/reorder', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ orderedIds: ids }),
    });
    await onRefresh();
  };

  const handleToggleActive = async (m: ModelReference) => {
    const isEnabled = state.draft.enabledModelIds.includes(m.id) && m.active;
    await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(m.id)}`, {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ active: !isEnabled }),
    });
    await onRefresh();
    onNotify(!isEnabled ? `${m.name} activado en borrador.` : `${m.name} desactivado en borrador.`);
  };

  const handleDelete = async (m: ModelReference) => {
    if (!window.confirm(`¿Eliminar el modelo "${m.name}"? Esta acción no se puede deshacer.`)) return;
    await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(m.id)}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    if (editingId === m.id) resetForm();
    await onRefresh();
    onNotify(`Modelo "${m.name}" eliminado.`);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-2xl text-[#1A1A1A]">
              {editingId ? 'Editar modelo' : 'Agregar nuevo modelo'}
            </h2>
            <p className="text-[12px] text-[#4F4438]">
              Los modelos nuevos no se asocian automáticamente a ninguna prenda.
            </p>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-[12px] underline cursor-pointer">
              Cancelar edición
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[#4F4438]">
              Nombre *{editingId && !isOwner ? ' (solo rol Administrador)' : ''}
            </span>
            <input
              required
              disabled={Boolean(editingId && !isOwner)}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Código / Identificador</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ej: MOD-04" className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Categoría</span>
            <div className="flex gap-1.5">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="flex-1 bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
                {state.draft.modelCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Nueva..." className="w-24 bg-[#FAF8F5] border border-[#D8C1A3] px-2 py-2 text-[11.5px]" />
              <button type="button" onClick={handleAddCategory} className="px-2.5 border border-[#0B4D5C] cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Género</span>
            <select value={gender} onChange={(e) => setGender(e.target.value as 'femenino' | 'masculino' | 'unisex')} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
              <option value="femenino">Femenino</option>
              <option value="masculino">Masculino</option>
              <option value="unisex">Unisex</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Línea</span>
            <select value={line} onChange={(e) => setLine(e.target.value as ModelLine)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
              <option value="editorial">Editorial</option>
              <option value="natural">Natural y diverso</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Complexión</span>
            <select value={bodyType} onChange={(e) => setBodyType(e.target.value as ModelBodyType)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
              {BODY_TYPE_OPTIONS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Tono de piel</span>
            <select value={skinTone} onChange={(e) => setSkinTone(e.target.value as ModelSkinTone)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
              {SKIN_TONE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Estilo de cabello</span>
            <input value={hairStyle} onChange={(e) => setHairStyle(e.target.value)} placeholder="Ej: Rizos cortos, liso castaño" className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Altura / proporciones</span>
            <input value={heightLabel} onChange={(e) => setHeightLabel(e.target.value)} placeholder="Ej: 1.72 m" className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Foto frontal {editingId ? '(opcional reemplazar)' : '*'}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFrontDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Foto posterior (espalda)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setBackDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Foto de perfil (lateral)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setProfileDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Máscara camiseta frontal (opcional)</span>
            <input type="file" accept="image/png,image/webp,image/svg+xml" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setShirtMaskDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-[#4F4438]">Máscara camiseta espalda (opcional)</span>
            <input type="file" accept="image/png,image/webp,image/svg+xml" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setBackShirtMaskDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>

          <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#D8C1A3]">
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Activo en el probador
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
                Mostrar primero (destacado)
              </label>
            </div>
            <button type="submit" disabled={saving} className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50">
              {saving ? 'Guardando...' : editingId ? 'Actualizar modelo' : 'Crear modelo'}
            </button>
          </div>
        </form>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {orderedModels.length === 0 ? (
          <p className="text-[13px] text-[#4F4438] col-span-full">Aún no hay modelos registrados.</p>
        ) : (
          orderedModels.map((m, idx) => {
            const isEnabled = state.draft.enabledModelIds.includes(m.id) && m.active;
            return (
              <div key={m.id} className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col">
                <div className="grid grid-cols-3 gap-0.5 bg-[#F2ECE3] aspect-[4/3]">
                  <div className="col-span-2 overflow-hidden bg-[#FAF8F5] relative">
                    <img src={m.imageUrl} alt={m.name} className="w-full h-full object-cover object-top" />
                    <span className="absolute bottom-1 left-1 bg-[#1A1A1A]/75 text-[#F6E8D4] text-[9px] font-mono px-1.5 py-0.5 uppercase">Frente</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <div className="flex-1 overflow-hidden bg-[#FAF8F5] relative flex items-center justify-center text-[10px] text-[#8C877E]">
                      {m.backImageUrl ? <img src={m.backImageUrl} alt="Espalda" className="w-full h-full object-cover object-top" /> : 'Sin espalda'}
                    </div>
                    <div className="flex-1 overflow-hidden bg-[#FAF8F5] relative flex items-center justify-center text-[10px] text-[#8C877E]">
                      {m.profileImageUrl ? <img src={m.profileImageUrl} alt="Perfil" className="w-full h-full object-cover object-top" /> : 'Sin perfil'}
                    </div>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-[#1A1A1A] truncate">{m.name}</p>
                      <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 border ${isEnabled ? 'border-[#4B5046] text-[#4B5046]' : 'border-[#C99B79] text-[#C4512E]'}`}>
                        {isEnabled ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#4F4438] mt-0.5">
                      {m.code || m.id} · {m.category || m.line}
                    </p>
                    <p className="text-[11.5px] text-[#4F4438] capitalize mt-1">
                      {m.gender} · {m.bodyType} · Piel {m.skinTone} · {m.heightLabel}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {m.shirtMaskUrl && (
                        <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 bg-[#FAF8F5] border border-[#D8C1A3] text-[#4B5046]">
                          Máscara frente
                        </span>
                      )}
                      {m.backShirtMaskUrl && (
                        <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 bg-[#FAF8F5] border border-[#D8C1A3] text-[#4B5046]">
                          Máscara espalda
                        </span>
                      )}
                      {m.printZones && Object.keys(m.printZones).length > 0 && (
                        <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 bg-[#FAF8F5] border border-[#D8C1A3] text-[#4F4438]">
                          {Object.keys(m.printZones).length} zona(s)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#D8C1A3] text-[12px]">
                    <div className="flex items-center gap-1">
                      <button type="button" title="Subir orden" onClick={() => handleMove(idx, -1)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button type="button" title="Bajar orden" onClick={() => handleMove(idx, 1)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                      <button type="button" title="Editar" onClick={() => loadModelForEdit(m)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        title="Destacar"
                        onClick={async () => {
                          await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(m.id)}`, {
                            method: 'PUT',
                            useAdminToken: true,
                            body: JSON.stringify({ featured: !m.featured }),
                          });
                          await onRefresh();
                        }}
                        className={`p-1.5 cursor-pointer ${m.featured ? 'text-[#C4512E]' : 'text-[#A09A90]'}`}
                      >
                        <Star className="w-3.5 h-3.5" fill={m.featured ? 'currentColor' : 'none'} />
                      </button>
                      <button type="button" title={isEnabled ? 'Desactivar' : 'Activar'} onClick={() => handleToggleActive(m)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer">
                        {isEnabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#C4512E]" />}
                      </button>
                      <button type="button" title="Eliminar" onClick={() => handleDelete(m)} className="p-1.5 text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// --- SUBMENU 3: MIS PRENDAS ---
export const FittingGarmentsTab: React.FC<SubTabProps> = ({ state, isOwner = false, onRefresh, onNotify }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [description, setDescription] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [defaultColorId, setDefaultColorId] = useState('');
  const [productId, setProductId] = useState('');
  const [category, setCategory] = useState(state.draft.garmentCategories[0] || 'Camisetas');
  const [newCategory, setNewCategory] = useState('');
  const [silhouette, setSilhouette] = useState<GarmentSilhouette>('camiseta_oversize');
  const [fitType, setFitType] = useState('Oversize');
  const [neckType, setNeckType] = useState('Cuello redondo rib');
  const [sleeveType, setSleeveType] = useState('Manga corta');
  const [material, setMaterial] = useState('Algodón pesado 240g');
  const [composition, setComposition] = useState('100% Algodón orgánico');
  const [sizesText, setSizesText] = useState('XS, S, M, L, XL');
  const [priceCop, setPriceCop] = useState(145000);
  const [active, setActive] = useState(false);
  const [featured, setFeatured] = useState(false);
  const [frontDataUrl, setFrontDataUrl] = useState('');
  const [backDataUrl, setBackDataUrl] = useState('');
  const [detailDataUrl, setDetailDataUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const orderedGarments = [...state.draft.garments].sort((a, b) => {
    const oa = state.draft.appearance.garmentOrderIds.indexOf(a.id);
    const ob = state.draft.appearance.garmentOrderIds.indexOf(b.id);
    return (oa === -1 ? 999 : oa) - (ob === -1 ? 999 : ob);
  });

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setSku('');
    setDescription('');
    setCollectionId('');
    setDefaultColorId('');
    setProductId('');
    setCategory(state.draft.garmentCategories[0] || 'Camisetas');
    setSilhouette('camiseta_oversize');
    setFitType('Oversize');
    setNeckType('Cuello redondo rib');
    setSleeveType('Manga corta');
    setMaterial('Algodón pesado 240g');
    setComposition('100% Algodón orgánico');
    setSizesText('XS, S, M, L, XL');
    setPriceCop(145000);
    setActive(false);
    setFeatured(false);
    setFrontDataUrl('');
    setBackDataUrl('');
    setDetailDataUrl('');
  };

  const loadForEdit = (g: FittingGarmentItem) => {
    setEditingId(g.id);
    setName(g.name);
    setSku(g.sku || '');
    setDescription(g.description || '');
    setCollectionId(g.collectionId || '');
    setDefaultColorId(g.defaultColorId || '');
    setProductId(g.productId || '');
    setCategory(g.category);
    setSilhouette(g.silhouette);
    setFitType(g.fitType);
    setNeckType(g.neckType);
    setSleeveType(g.sleeveType);
    setMaterial(g.material);
    setComposition(g.composition);
    setSizesText(g.sizes.join(', '));
    setPriceCop(g.priceCop);
    setActive(g.active);
    setFeatured(Boolean(g.featured));
    setFrontDataUrl('');
    setBackDataUrl('');
    setDetailDataUrl('');
  };

  const handleAddCategory = async () => {
    const clean = newCategory.trim();
    if (!clean) return;
    if (!state.draft.garmentCategories.includes(clean)) {
      await apiRequest('/api/admin/fitting/draft/save', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ garmentCategories: [...state.draft.garmentCategories, clean] }),
      });
      await onRefresh();
    }
    setCategory(clean);
    setNewCategory('');
    onNotify(`Categoría de prenda "${clean}" lista.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name,
        sku,
        description,
        collectionId,
        defaultColorId,
        productId,
        category,
        silhouette,
        fitType,
        neckType,
        sleeveType,
        material,
        composition,
        sizes: parseCommaList(sizesText),
        priceCop: Number(priceCop) || 0,
        active,
        featured,
      };
      if (frontDataUrl) payload.frontImageDataUrl = frontDataUrl;
      if (backDataUrl) payload.backImageDataUrl = backDataUrl;
      if (editingId) {
        if (detailDataUrl) payload.addDetailImageDataUrl = detailDataUrl;
        await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Prenda actualizada en borrador.');
      } else {
        if (detailDataUrl) payload.detailImageDataUrls = [detailDataUrl];
        await apiRequest('/api/admin/fitting/garments', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Prenda creada en borrador. Asocia sus colores, modelos y diseños en "Asociaciones".');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la prenda.');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= orderedGarments.length) return;
    const ids = orderedGarments.map((g) => g.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await apiRequest('/api/admin/fitting/garments/reorder', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ orderedIds: ids }),
    });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-2xl text-[#1A1A1A]">
              {editingId ? 'Editar prenda del probador' : 'Agregar nueva prenda al probador'}
            </h2>
            <p className="text-[12px] text-[#4F4438]">
              Las prendas nuevas inician sin colores, modelos ni diseños asociados para que los configures manualmente.
            </p>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-[12px] underline cursor-pointer">
              Cancelar edición
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[#4F4438]">
              Nombre *{editingId && !isOwner ? ' (solo rol Administrador)' : ''}
            </span>
            <input
              required
              disabled={Boolean(editingId && !isOwner)}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Categoría</span>
            <div className="flex gap-1.5">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="flex-1 bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
                {state.draft.garmentCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Nueva..." className="w-24 bg-[#FAF8F5] border border-[#D8C1A3] px-2 py-2 text-[11.5px]" />
              <button type="button" onClick={handleAddCategory} className="px-2.5 border border-[#0B4D5C] cursor-pointer"><Plus className="w-3.5 h-3.5" /></button>
            </div>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Vincular con producto tienda (opcional)</span>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              <option value="">Independiente (solo probador)</option>
              {state.products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">SKU</span>
            <input value={sku} onChange={(e) => setSku(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Silueta base</span>
            <select value={silhouette} onChange={(e) => setSilhouette(e.target.value as GarmentSilhouette)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              {SILHOUETTE_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Precio (COP)</span>
            <input type="number" min={0} value={priceCop} onChange={(e) => setPriceCop(Number(e.target.value))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono" />
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Tipo de corte</span>
            <input value={fitType} onChange={(e) => setFitType(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Cuello</span>
            <input value={neckType} onChange={(e) => setNeckType(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Mangas</span>
            <input value={sleeveType} onChange={(e) => setSleeveType(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Material</span>
            <input value={material} onChange={(e) => setMaterial(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Composición</span>
            <input value={composition} onChange={(e) => setComposition(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Tallas (separadas por coma)</span>
            <input value={sizesText} onChange={(e) => setSizesText(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono" />
          </label>

          <label className="md:col-span-2 space-y-1">
            <span className="text-[#4F4438]">Descripción{editingId && !isOwner ? ' (solo rol Administrador)' : ''}</span>
            <input
              disabled={Boolean(editingId && !isOwner)}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: Camiseta de algodón pesado con caída estructurada..."
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Colección</span>
            <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              <option value="">Sin colección</option>
              {state.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Color predeterminado</span>
            <select value={defaultColorId} onChange={(e) => setDefaultColorId(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              <option value="">Automático (primero activo)</option>
              {state.draft.colors.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.hex})</option>)}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Foto frontal real</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFrontDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Foto posterior real</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setBackDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Agregar foto de detalle</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setDetailDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>

          <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#D8C1A3]">
            <div className="flex gap-5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Activa en el probador (requiere foto frontal si no está vinculada)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
                Destacada
              </label>
            </div>
            <button type="submit" disabled={saving} className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50">
              {saving ? 'Guardando...' : editingId ? 'Actualizar prenda' : 'Crear prenda'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead className="bg-[#F2ECE3] text-left text-[10.5px] uppercase tracking-[0.1em] text-[#4F4438]">
            <tr>
              <th className="p-3">Prenda</th>
              <th className="p-3">Categoría</th>
              <th className="p-3">Asociaciones</th>
              <th className="p-3">Precio</th>
              <th className="p-3">Estado</th>
              <th className="p-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8C1A3]">
            {orderedGarments.map((g, idx) => (
              <tr key={g.id}>
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-14 bg-[#FAF8F5] border border-[#D8C1A3] flex items-center justify-center overflow-hidden shrink-0">
                      {g.frontImageUrl ? (
                        <img src={g.frontImageUrl} alt={g.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[9px] text-[#8C877E] text-center px-1">Sin foto</span>
                      )}
                    </div>
                    <div>
                      <p className="font-medium text-[#1A1A1A]">{g.name}</p>
                      <p className="text-[11px] text-[#4F4438] font-mono">{g.sku} · {g.sizes.join(', ')}</p>
                      {g.detailImageUrls.length > 0 && (
                        <div className="flex gap-1 mt-1">
                          {g.detailImageUrls.map((u, dIdx) => (
                            <div key={dIdx} className="relative group w-6 h-6 border border-[#D8C1A3]">
                              <img src={u} alt="Detalle" className="w-full h-full object-cover" />
                              <button
                                type="button"
                                title="Quitar detalle"
                                onClick={async () => {
                                  await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(g.id)}`, {
                                    method: 'PUT',
                                    useAdminToken: true,
                                    body: JSON.stringify({ removeDetailIndex: dIdx }),
                                  });
                                  await onRefresh();
                                }}
                                className="hidden group-hover:flex absolute inset-0 bg-[#1A1A1A]/70 text-white items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="p-3">{g.category}</td>
                <td className="p-3 text-[11.5px] font-mono text-[#4F4438]">
                  {g.allowedModelIds.length} modelos · {g.colorConfigs.filter((c) => c.active).length} colores · {g.allowedDesignIds.length} diseños
                </td>
                <td className="p-3 font-mono">{formatCop(g.priceCop)}</td>
                <td className="p-3">
                  <span className={`text-[10.5px] font-mono uppercase px-2 py-0.5 border ${g.active ? 'border-[#4B5046] text-[#4B5046]' : 'border-[#C99B79] text-[#C4512E]'}`}>
                    {g.active ? 'Activa' : 'Inactiva'}
                  </span>
                </td>
                <td className="p-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" title="Subir" onClick={() => handleMove(idx, -1)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button type="button" title="Bajar" onClick={() => handleMove(idx, 1)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                    <button type="button" title="Editar" onClick={() => loadForEdit(g)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                    <button
                      type="button"
                      title={g.active ? 'Desactivar' : 'Activar'}
                      onClick={async () => {
                        try {
                          await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(g.id)}`, {
                            method: 'PUT',
                            useAdminToken: true,
                            body: JSON.stringify({ active: !g.active }),
                          });
                          await onRefresh();
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
                        }
                      }}
                      className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"
                    >
                      {g.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#C4512E]" />}
                    </button>
                    <button
                      type="button"
                      title="Eliminar"
                      onClick={async () => {
                        if (!window.confirm(`¿Eliminar la prenda "${g.name}" del probador?`)) return;
                        await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(g.id)}`, {
                          method: 'DELETE',
                          useAdminToken: true,
                        });
                        await onRefresh();
                        onNotify(`Prenda "${g.name}" eliminada.`);
                      }}
                      className="p-1.5 text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- SUBMENU 4: MIS COLORES ---
export const FittingColorsTab: React.FC<SubTabProps> = ({ state, isOwner = false, onRefresh, onNotify }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#0E0E0D');
  const [featured, setFeatured] = useState(false);
  const [active, setActive] = useState(true);
  const [fabricDataUrl, setFabricDataUrl] = useState('');
  const [conflictModal, setConflictModal] = useState<{ color: FittingColorItem; usedBy: string[] } | null>(null);
  const [assocColorId, setAssocColorId] = useState<string | null>(null);
  const [assocGarmentIds, setAssocGarmentIds] = useState<string[]>([]);
  const [assocDefaultGarmentIds, setAssocDefaultGarmentIds] = useState<string[]>([]);
  const [savingAssoc, setSavingAssoc] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setHex('#0E0E0D');
    setFeatured(false);
    setActive(true);
    setFabricDataUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: Record<string, unknown> = { name, hex, featured, active };
      if (fabricDataUrl) payload.fabricImageDataUrl = fabricDataUrl;
      if (editingId) {
        await apiRequest(`/api/admin/fitting/colors/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Color actualizado en borrador.');
      } else {
        await apiRequest('/api/admin/fitting/colors', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Color agregado a la paleta global.');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando color.');
    }
  };

  const handleDelete = async (color: FittingColorItem, force = false) => {
    if (!force && !window.confirm(`¿Eliminar el color "${color.name}"?`)) return;
    const token = getAdminToken();
    const res = await fetch(
      resolveApiUrl(`/api/admin/fitting/colors/${encodeURIComponent(color.id)}${force ? '?force=true' : ''}`),
      {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }
    );
    const json = await res.json().catch(() => ({}));
    if (res.status === 409) {
      setConflictModal({ color, usedBy: json.usedBy || [] });
      return;
    }
    if (!res.ok) {
      onNotify(json.error || 'No se pudo eliminar el color.');
      return;
    }
    setConflictModal(null);
    await onRefresh();
    onNotify(`Color "${color.name}" eliminado.`);
  };

  const handleMoveColor = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= state.draft.colors.length) return;
    const ids = state.draft.colors.map((c) => c.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await apiRequest('/api/admin/fitting/colors/reorder', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ orderedIds: ids }),
    });
    await onRefresh();
  };

  const openColorAssociations = (c: FittingColorItem) => {
    if (assocColorId === c.id) {
      setAssocColorId(null);
      return;
    }
    setAssocColorId(c.id);
    setAssocGarmentIds(
      state.draft.garments
        .filter((g) => g.colorConfigs.some((cc) => cc.colorId === c.id))
        .map((g) => g.id)
    );
    setAssocDefaultGarmentIds(
      state.draft.garments.filter((g) => g.defaultColorId === c.id).map((g) => g.id)
    );
  };

  const handleSaveColorAssociations = async () => {
    if (!assocColorId) return;
    setSavingAssoc(true);
    try {
      await apiRequest(`/api/admin/fitting/colors/${encodeURIComponent(assocColorId)}/associations`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          garmentIds: assocGarmentIds,
          defaultForGarmentIds: assocDefaultGarmentIds,
        }),
      });
      await onRefresh();
      setAssocColorId(null);
      onNotify('Asociaciones del color actualizadas en borrador.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron actualizar las asociaciones.');
    } finally {
      setSavingAssoc(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-2xl text-[#1A1A1A]">
              {editingId ? 'Editar color global' : 'Agregar color a la paleta global'}
            </h2>
            <p className="text-[12px] text-[#4F4438]">
              Los colores se gestionan de forma independiente y luego se asignan manualmente por prenda.
            </p>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-[12px] underline cursor-pointer">
              Cancelar
            </button>
          )}
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[#4F4438]">
              Nombre *{editingId && !isOwner ? ' (solo rol Administrador)' : ''}
            </span>
            <input
              required
              disabled={Boolean(editingId && !isOwner)}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Verde Oliva"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Código HEX</span>
            <div className="flex items-center gap-2">
              <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} className="w-10 h-9 border border-[#D8C1A3] cursor-pointer" />
              <input value={hex} onChange={(e) => setHex(e.target.value)} className="flex-1 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono uppercase" />
            </div>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Muestra real de tela (opcional)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFabricDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <button type="submit" className="py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
            {editingId ? 'Guardar cambios' : 'Crear color'}
          </button>
          <div className="md:col-span-4 flex gap-5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Activo en el probador
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
              Destacado
            </label>
          </div>
        </form>
      </div>

      {conflictModal && (
        <div className="p-5 bg-[#FBF3ED] border border-[#C99B79] space-y-3 text-[13px]">
          <p className="font-medium text-[#7A2D16]">
            El color "{conflictModal.color.name}" está asignado actualmente a: {conflictModal.usedBy.join(', ')}.
          </p>
          <p className="text-[#5C3016] text-[12px]">
            Si confirmas la eliminación forzada, se quitará de esas prendas en el borrador.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => handleDelete(conflictModal.color, true)} className="px-4 py-2 bg-[#C4512E] text-white text-[11.5px] uppercase cursor-pointer">
              Eliminar de todas formas
            </button>
            <button type="button" onClick={() => setConflictModal(null)} className="px-4 py-2 border border-[#7A2D16] text-[11.5px] uppercase cursor-pointer">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {assocColorId && (() => {
        const targetColor = state.draft.colors.find((c) => c.id === assocColorId);
        if (!targetColor) return null;
        return (
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 space-y-4 text-[12.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full border border-[#D8C1A3]" style={{ backgroundColor: targetColor.hex }} />
                <p className="font-serif text-xl text-[#1A1A1A]">
                  Asociar &quot;{targetColor.name}&quot; a prendas
                </p>
              </div>
              <button type="button" onClick={() => setAssocColorId(null)} className="text-[11.5px] underline cursor-pointer">
                Cerrar
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {state.draft.garments.map((g) => {
                const assigned = assocGarmentIds.includes(g.id);
                const isDefault = assocDefaultGarmentIds.includes(g.id);
                return (
                  <div key={g.id} className={`p-3 border space-y-1.5 ${assigned ? 'bg-[#FAF8F5] border-[#0B4D5C]' : 'bg-[#FFFFFF] border-[#D8C1A3]'}`}>
                    <label className="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={assigned}
                        onChange={() => {
                          if (assigned) {
                            setAssocGarmentIds((prev) => prev.filter((id) => id !== g.id));
                            setAssocDefaultGarmentIds((prev) => prev.filter((id) => id !== g.id));
                          } else {
                            setAssocGarmentIds((prev) => [...prev, g.id]);
                          }
                        }}
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                    {assigned && (
                      <label className="flex items-center gap-1.5 text-[11px] text-[#4F4438] cursor-pointer pl-5">
                        <input
                          type="checkbox"
                          checked={isDefault}
                          onChange={() =>
                            setAssocDefaultGarmentIds((prev) =>
                              isDefault ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                            )
                          }
                        />
                        Color predeterminado
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              disabled={savingAssoc}
              onClick={handleSaveColorAssociations}
              className="px-5 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[11.5px] uppercase tracking-[0.1em] cursor-pointer disabled:opacity-50"
            >
              {savingAssoc ? 'Guardando...' : 'Guardar asociaciones del color'}
            </button>
          </div>
        );
      })()}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {state.draft.colors.map((c, idx) => {
          const usedCount = state.draft.garments.filter((g) => g.colorConfigs.some((cc) => cc.colorId === c.id)).length;
          return (
            <div key={c.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full border border-[#D8C1A3] overflow-hidden shrink-0" style={{ backgroundColor: c.hex }}>
                  {c.fabricImageUrl && <img src={c.fabricImageUrl} alt={c.name} className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-[#1A1A1A] truncate">{c.name}</p>
                  <p className="text-[11px] font-mono text-[#4F4438]">{c.hex}</p>
                </div>
              </div>
              <p className="text-[11px] text-[#4F4438]">
                Usado en {usedCount} prenda(s) · {c.active ? 'Activo' : 'Inactivo'}
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-[#D8C1A3]">
                <div className="flex gap-0.5">
                  <button type="button" title="Subir orden" onClick={() => handleMoveColor(idx, -1)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="Bajar orden" onClick={() => handleMoveColor(idx, 1)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="Asociar a prendas" onClick={() => openColorAssociations(c)} className={`p-1.5 hover:bg-[#FAF8F5] cursor-pointer ${assocColorId === c.id ? 'bg-[#F2ECE3]' : ''}`}>
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.id);
                      setName(c.name);
                      setHex(c.hex);
                      setFeatured(Boolean(c.featured));
                      setActive(c.active);
                    }}
                    className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/fitting/colors/${encodeURIComponent(c.id)}`, {
                        method: 'PUT',
                        useAdminToken: true,
                        body: JSON.stringify({ active: !c.active }),
                      });
                      await onRefresh();
                    }}
                    className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    {c.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#C4512E]" />}
                  </button>
                </div>
                <button type="button" onClick={() => handleDelete(c, false)} className="p-1.5 text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- SUBMENU 5: MIS DISEÑOS ---
export const FittingDesignsTab: React.FC<SubTabProps> = ({ state, isOwner = false, onRefresh, onNotify }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(state.draft.designCategories[0] || 'Ilustración de Autor');
  const [collectionId, setCollectionId] = useState('');
  const [printLocation, setPrintLocation] = useState<NonNullable<DesignAsset['printLocation']>>('pecho');
  const [maxSizePercent, setMaxSizePercent] = useState(72);
  const [defaultPosX, setDefaultPosX] = useState(0);
  const [defaultPosY, setDefaultPosY] = useState(0);
  const [defaultRotation, setDefaultRotation] = useState(0);
  const [defaultAlign, setDefaultAlign] = useState<FittingPrintAlign>('center');
  const [preserveOriginalColors, setPreserveOriginalColors] = useState(true);
  const [activeInTryOn, setActiveInTryOn] = useState(true);
  const [featuredInTryOn, setFeaturedInTryOn] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [assocDesignId, setAssocDesignId] = useState<string | null>(null);
  const [assocGarmentIds, setAssocGarmentIds] = useState<string[]>([]);
  const [savingDesignAssoc, setSavingDesignAssoc] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory(state.draft.designCategories[0] || 'Ilustración de Autor');
    setCollectionId('');
    setPrintLocation('pecho');
    setMaxSizePercent(72);
    setDefaultPosX(0);
    setDefaultPosY(0);
    setDefaultRotation(0);
    setDefaultAlign('center');
    setPreserveOriginalColors(true);
    setActiveInTryOn(true);
    setFeaturedInTryOn(false);
    setImageDataUrl('');
  };

  const loadForEdit = (d: DesignAsset) => {
    setEditingId(d.id);
    setTitle(d.title);
    setDescription(d.description || '');
    setCategory(d.category);
    setCollectionId(d.collectionId || '');
    setPrintLocation(d.printLocation || 'pecho');
    setMaxSizePercent(d.maxSizePercent || 72);
    setDefaultPosX(d.defaultPosX || 0);
    setDefaultPosY(d.defaultPosY || 0);
    setDefaultRotation(d.defaultRotation || 0);
    setDefaultAlign(d.defaultAlign || 'center');
    setPreserveOriginalColors(d.preserveOriginalColors !== false);
    setActiveInTryOn(state.draft.enabledDesignIds.includes(d.id) && d.activeInTryOn !== false);
    setFeaturedInTryOn(Boolean(d.featuredInTryOn));
    setImageDataUrl('');
  };

  const handleDuplicate = async (d: DesignAsset) => {
    try {
      await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(d.id)}/duplicate`, {
        method: 'POST',
        useAdminToken: true,
      });
      await onRefresh();
      onNotify(`Diseño "${d.title}" duplicado en borrador (el archivo original permanece intacto).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo duplicar el diseño.');
    }
  };

  const openDesignGarments = (d: DesignAsset) => {
    if (assocDesignId === d.id) {
      setAssocDesignId(null);
      return;
    }
    setAssocDesignId(d.id);
    setAssocGarmentIds(
      state.draft.garments.filter((g) => g.allowedDesignIds.includes(d.id)).map((g) => g.id)
    );
  };

  const handleSaveDesignGarments = async () => {
    if (!assocDesignId) return;
    setSavingDesignAssoc(true);
    try {
      await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(assocDesignId)}/garments`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ garmentIds: assocGarmentIds }),
      });
      await onRefresh();
      setAssocDesignId(null);
      onNotify('Prendas habilitadas para el diseño actualizadas en borrador.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando prendas compatibles.');
    } finally {
      setSavingDesignAssoc(false);
    }
  };

  const handleDownloadMaster = async (d: DesignAsset) => {
    const token = getAdminToken();
    if (!token) return;
    const res = await fetch(resolveApiUrl(`/api/admin/designs/${encodeURIComponent(d.id)}/master`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      onNotify('Este diseño no tiene un archivo maestro descargable en la bóveda.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${d.title.replace(/\s+/g, '_')}_MASTER`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title,
        description,
        category,
        collectionId,
        printLocation,
        maxSizePercent: Number(maxSizePercent),
        defaultPosX: Number(defaultPosX),
        defaultPosY: Number(defaultPosY),
        defaultRotation: Number(defaultRotation),
        defaultAlign,
        preserveOriginalColors,
        activeInTryOn,
        featuredInTryOn,
      };
      if (imageDataUrl) payload.imageDataUrl = imageDataUrl;

      if (editingId) {
        await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Diseño actualizado en borrador.');
      } else {
        await apiRequest('/api/admin/fitting/designs', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify('Diseño protegido cargado. Asócialo manualmente a tus prendas en "Asociaciones".');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando diseño.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif text-2xl text-[#1A1A1A]">
              {editingId ? 'Editar diseño de autor' : 'Subir nuevo diseño YES'}
            </h2>
            <p className="text-[12px] text-[#4F4438]">
              El archivo original se guarda en bóveda privada protegida. Los clientes solo ven la vista previa con marca de agua.
            </p>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-[12px] underline cursor-pointer">
              Cancelar
            </button>
          )}
        </div>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[#4F4438]">
              Nombre del diseño *{editingId && !isOwner ? ' (solo rol Administrador)' : ''}
            </span>
            <input
              required
              disabled={Boolean(editingId && !isOwner)}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Categoría</span>
            <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Colección (opcional)</span>
            <select value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              <option value="">Sin colección</option>
              {state.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="md:col-span-3 space-y-1">
            <span className="text-[#4F4438]">
              Descripción{editingId && !isOwner ? ' (solo rol Administrador)' : ''}
            </span>
            <input
              disabled={Boolean(editingId && !isOwner)}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Ubicación sugerida</span>
            <select value={printLocation} onChange={(e) => setPrintLocation(e.target.value as NonNullable<DesignAsset['printLocation']>)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              {PRINT_LOCATION_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Tamaño máx. ({maxSizePercent}%)</span>
            <input type="range" min={15} max={95} value={maxSizePercent} onChange={(e) => setMaxSizePercent(Number(e.target.value))} className="w-full accent-[#0B4D5C] mt-2" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[#4F4438]">Pos. X (%)</span>
              <input type="number" min={-30} max={30} value={defaultPosX} onChange={(e) => setDefaultPosX(Number(e.target.value))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-[#4F4438]">Pos. Y (%)</span>
              <input type="number" min={-30} max={30} value={defaultPosY} onChange={(e) => setDefaultPosY(Number(e.target.value))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2 font-mono" />
            </label>
          </div>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Rotación predeterminada (°)</span>
            <input type="number" min={-45} max={45} value={defaultRotation} onChange={(e) => setDefaultRotation(Number(e.target.value))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2 font-mono" />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Alineación predeterminada</span>
            <select value={defaultAlign} onChange={(e) => setDefaultAlign(e.target.value as FittingPrintAlign)} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2">
              <option value="left">Izquierda</option>
              <option value="center">Centro</option>
              <option value="right">Derecha</option>
            </select>
          </label>
          <div className="hidden md:block" />
          <label className="md:col-span-2 space-y-1">
            <span className="text-[#4F4438] flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Archivo PNG, JPG, SVG o WEBP {editingId ? '(opcional reemplazar)' : '*'}
            </span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImageDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
          </label>
          <div className="flex items-end justify-end">
            <button type="submit" disabled={saving} className="w-full py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
              {saving ? 'Subiendo...' : editingId ? 'Guardar cambios' : 'Subir diseño protegido'}
            </button>
          </div>
          <div className="md:col-span-3 flex flex-wrap gap-5 pt-2 border-t border-[#D8C1A3]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={activeInTryOn} onChange={(e) => setActiveInTryOn(e.target.checked)} />
              Habilitado en probador virtual
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={featuredInTryOn} onChange={(e) => setFeaturedInTryOn(e.target.checked)} />
              Destacar en probador
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={preserveOriginalColors} onChange={(e) => setPreserveOriginalColors(e.target.checked)} />
              Conservar colores y proporciones originales exactos
            </label>
          </div>
        </form>
      </div>

      {assocDesignId && (() => {
        const targetDesign = state.designs.find((d) => d.id === assocDesignId);
        if (!targetDesign) return null;
        return (
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 space-y-4 text-[12.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-serif text-xl text-[#1A1A1A]">
                Prendas compatibles con &quot;{targetDesign.title}&quot;
              </p>
              <button type="button" onClick={() => setAssocDesignId(null)} className="text-[11.5px] underline cursor-pointer">
                Cerrar
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {state.draft.garments.map((g) => {
                const checked = assocGarmentIds.includes(g.id);
                return (
                  <label key={g.id} className={`p-3 border flex items-center gap-2 cursor-pointer ${checked ? 'bg-[#FAF8F5] border-[#0B4D5C] font-medium' : 'bg-[#FFFFFF] border-[#D8C1A3]'}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssocGarmentIds((prev) =>
                          checked ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                        )
                      }
                    />
                    <span className="truncate">{g.name}</span>
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              disabled={savingDesignAssoc}
              onClick={handleSaveDesignGarments}
              className="px-5 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[11.5px] uppercase tracking-[0.1em] cursor-pointer disabled:opacity-50"
            >
              {savingDesignAssoc ? 'Guardando...' : 'Guardar prendas compatibles'}
            </button>
          </div>
        );
      })()}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {state.designs.map((d) => {
          const enabled = state.draft.enabledDesignIds.includes(d.id) && d.activeInTryOn !== false;
          return (
            <div key={d.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-4 space-y-3">
              <div className="aspect-square bg-[#FAF8F5] border border-[#D8C1A3] p-3 flex items-center justify-center">
                <AuthorArtworkSvg artworkKey={d.artworkKey} previewImageUrl={d.previewImageUrl} watermarked className="w-full h-full" />
              </div>
              <div>
                <p className="font-medium text-[#1A1A1A] truncate">{d.title}</p>
                <p className="text-[11px] font-mono text-[#4F4438]">
                  {d.category} · {d.printLocation || 'pecho'} · máx {d.maxSizePercent || 72}%
                </p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#D8C1A3]">
                <div className="flex gap-0.5">
                  <button type="button" title="Editar" onClick={() => loadForEdit(d)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button type="button" title="Duplicar diseño" onClick={() => handleDuplicate(d)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"><Copy className="w-3.5 h-3.5" /></button>
                  <button type="button" title="Prendas compatibles" onClick={() => openDesignGarments(d)} className={`p-1.5 hover:bg-[#FAF8F5] cursor-pointer ${assocDesignId === d.id ? 'bg-[#F2ECE3]' : ''}`}><Link2 className="w-3.5 h-3.5" /></button>
                  {d.hasPrivateMaster && (
                    <button type="button" title="Descargar maestro privado" onClick={() => handleDownloadMaster(d)} className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer">
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={enabled ? 'Desactivar en probador' : 'Activar en probador'}
                    onClick={async () => {
                      await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(d.id)}`, {
                        method: 'PUT',
                        useAdminToken: true,
                        body: JSON.stringify({ activeInTryOn: !enabled }),
                      });
                      await onRefresh();
                    }}
                    className="p-1.5 hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    {enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#C4512E]" />}
                  </button>
                </div>
                <button
                  type="button"
                  title="Eliminar"
                  onClick={async () => {
                    if (!window.confirm(`¿Eliminar el diseño "${d.title}"?`)) return;
                    await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(d.id)}`, {
                      method: 'DELETE',
                      useAdminToken: true,
                    });
                    await onRefresh();
                    onNotify(`Diseño "${d.title}" eliminado.`);
                  }}
                  className="p-1.5 text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
