import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Collection,
  DesignAsset,
  GarmentCategory,
  GarmentSilhouette,
  ModelBodyType,
  ModelLine,
  ModelReference,
  ModelSkinTone,
  Product,
  ProductColor,
} from '../../types';
import { apiRequest, getAdminToken, resolveApiUrl } from '../../lib/api';
import { formatCop, isSafeMediaUrl } from '../../lib/format';
import { AuthorArtworkSvg } from '../AuthorArtworks';
import { GarmentVisual } from '../GarmentVisual';
import { readFileAsDataUrl, type AdminOverviewData } from './adminTypes';

const ALLOWED_CATALOG_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_CATALOG_IMAGE_BYTES = 8 * 1024 * 1024;
const ALL_GARMENT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const DEFAULT_PRODUCT_COLORS: ProductColor[] = [
  { code: 'marfil', name: 'Marfil', hex: '#F3EFE7' },
  { code: 'negro', name: 'Negro', hex: '#141413' },
];

function validateCatalogImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const extOk =
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp');
  if (!ALLOWED_CATALOG_IMAGE_TYPES.includes(file.type.toLowerCase()) && !extOk) {
    return 'Formato no permitido. Usa JPG, JPEG, PNG o WEBP.';
  }
  if (file.size > MAX_CATALOG_IMAGE_BYTES) {
    return 'La imagen supera el límite máximo permitido de 8 MB.';
  }
  return null;
}

async function uploadAdminImageFile(
  file: File,
  folder: string
): Promise<{ url: string; filename: string; mimeType: string; sizeBytes: number }> {
  const validationErr = validateCatalogImageFile(file);
  if (validationErr) throw new Error(validationErr);
  const dataUrl = await readFileAsDataUrl(file);
  return apiRequest<{ url: string; filename: string; mimeType: string; sizeBytes: number }>(
    '/api/admin/upload-image',
    {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ dataUrl, folder, originalName: file.name }),
    }
  );
}

function slugifyColorCode(name: string): string {
  const clean = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return clean || `color-${Math.floor(Math.random() * 900 + 100)}`;
}

interface CatalogTabProps {
  data: AdminOverviewData;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

export const CollectionsTab: React.FC<CatalogTabProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const isOwner = data.admin.role === 'owner';
  const [form, setForm] = useState({
    name: '',
    subtitle: '',
    description: '',
    category: 'Editorial',
    launchDate: '',
    isLimited: false,
    coverImage: '',
    bannerUrl: '',
  });
  const [createUploading, setCreateUploading] = useState<'cover' | 'banner' | null>(null);
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const [editing, setEditing] = useState<{
    original: Collection;
    name: string;
    subtitle: string;
    description: string;
    category: string;
    launchDate: string;
    isLimited: boolean;
    active: boolean;
    sortOrder: number;
    coverImage: string;
    bannerUrl: string;
    removeCoverImage: boolean;
    removeBannerImage: boolean;
    dirty: boolean;
    uploading: 'cover' | 'banner' | null;
    saving: boolean;
    error: string | null;
  } | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<Collection | null>(null);
  const [deleting, setDeleting] = useState(false);

  const hasUploadedCover = (col: Collection) =>
    isSafeMediaUrl(col.coverImage) &&
    (col.coverFocal === 'photo' ||
      Boolean(col.coverImage?.startsWith('/api/media/')) ||
      !(col.coverFocal === 'artwork' && col.artworkKey));

  const handleCreateUpload = async (field: 'coverImage' | 'bannerUrl', file: File | undefined) => {
    if (!file) return;
    setCreateError(null);
    setCreateUploading(field === 'coverImage' ? 'cover' : 'banner');
    try {
      const saved = await uploadAdminImageFile(file, 'Colecciones');
      setForm((p) => ({ ...p, [field]: saved.url }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo subir la imagen.';
      setCreateError(msg);
      onNotify(msg);
    } finally {
      setCreateUploading(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setCreateError('El nombre de la colección es obligatorio.');
      return;
    }
    setCreateSaving(true);
    setCreateError(null);
    try {
      await apiRequest('/api/admin/collections', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          ...form,
          name: form.name.trim(),
          subtitle: form.subtitle.trim(),
          description: form.description.trim(),
          coverFocal: form.coverImage ? 'photo' : undefined,
        }),
      });
      setForm({ name: '', subtitle: '', description: '', category: 'Editorial', launchDate: '', isLimited: false, coverImage: '', bannerUrl: '' });
      await onReload();
      onStoreChanged();
      onNotify('Colección creada y publicada en la tienda.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al crear colección.';
      setCreateError(msg);
      onNotify(msg);
    } finally {
      setCreateSaving(false);
    }
  };

  const openEdit = (col: Collection) => {
    setEditing({
      original: col,
      name: col.name,
      subtitle: col.subtitle || '',
      description: col.description || '',
      category: col.category || 'Editorial',
      launchDate: col.launchDate || '',
      isLimited: Boolean(col.isLimited),
      active: col.active,
      sortOrder: col.sortOrder || 1,
      coverImage: col.coverImage || '',
      bannerUrl: col.bannerUrl || '',
      removeCoverImage: false,
      removeBannerImage: false,
      dirty: false,
      uploading: null,
      saving: false,
      error: null,
    });
  };

  const closeEdit = () => {
    if (editing?.dirty && !window.confirm('Tienes cambios sin guardar en esta colección. ¿Deseas salir sin guardar?')) {
      return;
    }
    setEditing(null);
  };

  const handleEditUpload = async (field: 'coverImage' | 'bannerUrl', file: File | undefined) => {
    if (!file || !editing) return;
    setEditing((prev) => (prev ? { ...prev, uploading: field === 'coverImage' ? 'cover' : 'banner', error: null } : null));
    try {
      const saved = await uploadAdminImageFile(file, 'Colecciones');
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              [field]: saved.url,
              removeCoverImage: field === 'coverImage' ? false : prev.removeCoverImage,
              removeBannerImage: field === 'bannerUrl' ? false : prev.removeBannerImage,
              dirty: true,
              uploading: null,
            }
          : null
      );
      onNotify('Fotografía subida. Pulsa "GUARDAR CAMBIOS" para confirmar.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo subir la imagen.';
      setEditing((prev) => (prev ? { ...prev, uploading: null, error: msg } : null));
      onNotify(msg);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.name.trim()) {
      setEditing((prev) => (prev ? { ...prev, error: 'El nombre de la colección es obligatorio.' } : null));
      return;
    }
    setEditing((prev) => (prev ? { ...prev, saving: true, error: null } : null));
    try {
      const payload: Record<string, unknown> = {
        subtitle: editing.subtitle.trim(),
        category: editing.category.trim() || 'Editorial',
        launchDate: editing.launchDate || '',
        isLimited: editing.isLimited,
        active: editing.active,
        sortOrder: Math.max(1, Math.floor(Number(editing.sortOrder) || 1)),
      };
      if (isOwner) {
        payload.name = editing.name.trim();
        payload.description = editing.description.trim();
      }
      if (editing.removeCoverImage) {
        payload.removeCoverImage = true;
      } else if (editing.coverImage && editing.coverImage !== editing.original.coverImage) {
        payload.coverImage = editing.coverImage;
        payload.coverFocal = 'photo';
      }
      if (editing.removeBannerImage) {
        payload.removeBannerImage = true;
      } else if (editing.bannerUrl !== (editing.original.bannerUrl || '')) {
        payload.bannerUrl = editing.bannerUrl;
      }
      await apiRequest(`/api/admin/collections/${editing.original.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify(payload),
      });
      const updatedName = editing.name.trim();
      setEditing(null);
      await onReload();
      onStoreChanged();
      onNotify(`Colección "${updatedName}" guardada correctamente.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudieron guardar los cambios.';
      setEditing((prev) => (prev ? { ...prev, saving: false, error: msg } : null));
    }
  };

  const handleDropReorder = async (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const list = [...data.collections];
    const fromIdx = list.findIndex((c) => c.id === dragId);
    const toIdx = list.findIndex((c) => c.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDragId(null);
    try {
      await apiRequest('/api/admin/collections/reorder', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ orderedIds: list.map((c) => c.id) }),
      });
      await onReload();
      onStoreChanged();
      onNotify('Orden de colecciones actualizado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al reordenar colecciones.');
    }
  };

  const handleToggle = async (col: Collection) => {
    try {
      await apiRequest(`/api/admin/collections/${col.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ active: !col.active }),
      });
      await onReload();
      onStoreChanged();
      onNotify(col.active ? `"${col.name}" ahora está oculta.` : `"${col.name}" ahora está activa.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/collections/${confirmDelete.id}`, {
        method: 'DELETE',
        useAdminToken: true,
      });
      const label = confirmDelete.name;
      setConfirmDelete(null);
      await onReload();
      onStoreChanged();
      onNotify(`Colección eliminada: ${label}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar la colección.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Arrastra las tarjetas para reorganizar el orden en tienda · Pulsa Editar para modificar cualquier colección
        </p>
        <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Colecciones ({data.collections.length})</h1>
      </div>

      <form onSubmit={handleCreate} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">Nueva colección</p>
        {createError && (
          <div className="px-4 py-2.5 bg-[#F8ECE8] border border-[#E2C2B8] text-[#C4512E] text-[12.5px]">
            {createError}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <input
            required
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Nombre de colección *"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
          />
          <input
            value={form.subtitle}
            onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
            placeholder="Subtítulo editorial"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
          />
          <input
            value={form.category}
            onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            placeholder="Categoría (ej: Cápsula / Temporal)"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
          />
          <input
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Descripción editorial"
            className="md:col-span-2 bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
          />
          <input
            type="date"
            value={form.launchDate}
            onChange={(e) => setForm((f) => ({ ...f, launchDate: e.target.value }))}
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#D8C1A3] text-[12px]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              {form.coverImage && (
                <div className="relative w-11 h-14 border border-[#D8C1A3] overflow-hidden bg-[#FAF8F5]">
                  <img src={form.coverImage} alt="Vista previa portada" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, coverImage: '' }))}
                    className="absolute top-0 right-0 bg-[#1A1A1A]/80 text-white p-0.5 cursor-pointer"
                    aria-label="Quitar portada"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <label className="px-3.5 py-2 border border-[#D8C1A3] bg-[#FAF8F5] hover:border-[#0B4D5C] cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                {createUploading === 'cover' ? 'Subiendo...' : form.coverImage ? 'Cambiar portada' : 'Subir portada'}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleCreateUpload('coverImage', f);
                  }}
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              {form.bannerUrl && (
                <div className="relative w-16 h-10 border border-[#D8C1A3] overflow-hidden bg-[#FAF8F5]">
                  <img src={form.bannerUrl} alt="Vista previa banner" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, bannerUrl: '' }))}
                    className="absolute top-0 right-0 bg-[#1A1A1A]/80 text-white p-0.5 cursor-pointer"
                    aria-label="Quitar banner"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <label className="px-3.5 py-2 border border-[#D8C1A3] bg-[#FAF8F5] hover:border-[#0B4D5C] cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                {createUploading === 'banner' ? 'Subiendo...' : form.bannerUrl ? 'Cambiar banner' : 'Banner opcional'}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleCreateUpload('bannerUrl', f);
                  }}
                />
              </label>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isLimited}
                onChange={(e) => setForm((p) => ({ ...p, isLimited: e.target.checked }))}
              />
              Edición limitada
            </label>
          </div>
          <button
            type="submit"
            disabled={createSaving || Boolean(createUploading)}
            className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.12em] uppercase flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {createSaving ? 'Guardando...' : 'Crear colección'}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {data.collections.map((col) => {
          const showPhoto = hasUploadedCover(col);
          const count = data.products.filter((p) => p.collectionId === col.id).length;
          return (
            <div
              key={col.id}
              draggable
              onDragStart={() => setDragId(col.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => void handleDropReorder(col.id)}
              className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col justify-between overflow-hidden cursor-grab active:cursor-grabbing"
            >
              <div className="relative aspect-[16/10] bg-[#FAF8F5] border-b border-[#D8C1A3] overflow-hidden flex items-center justify-center">
                {showPhoto ? (
                  <img
                    src={col.coverImage}
                    alt={col.name}
                    className={
                      col.coverFocal === 'artwork' && !col.artworkKey
                        ? 'w-full h-full object-contain p-3'
                        : 'w-full h-full object-cover object-top'
                    }
                  />
                ) : col.artworkKey ? (
                  <div className="w-32 h-32 p-2">
                    <AuthorArtworkSvg artworkKey={col.artworkKey} title={col.name} watermarked={false} />
                  </div>
                ) : (
                  <span className="text-[11px] font-mono text-[#4F4438]">Sin portada</span>
                )}
                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[#FFFFFF]/95 border border-[#D8C1A3] text-[10px] font-mono text-[#1A1A1A] flex items-center gap-1">
                  <GripVertical className="w-3 h-3" />#{col.sortOrder} · {col.active ? 'Activa' : 'Oculta'}
                </span>
                {col.isLimited && (
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 bg-[#0B4D5C] text-[#F6E8D4] text-[9.5px] font-mono tracking-[0.1em]">
                    LIMITADA
                  </span>
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between text-[10.5px] font-mono text-[#4F4438] uppercase">
                    <span>{col.category || 'Editorial'}</span>
                    <span>{count} {count === 1 ? 'prenda' : 'prendas'}</span>
                  </div>
                  <h3 className="font-serif text-2xl text-[#1A1A1A] mt-1 leading-tight">{col.name}</h3>
                  <p className="text-[12px] text-[#4F4438]">{col.subtitle}</p>
                  <p className="text-[12.5px] text-[#4F4438] mt-2 line-clamp-2">{col.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#D8C1A3]">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openEdit(col)}
                      className="px-3 py-1.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11px] uppercase tracking-[0.08em] inline-flex items-center gap-1.5 cursor-pointer hover:opacity-85"
                    >
                      <Pencil className="w-3 h-3" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggle(col)}
                      className="text-[12px] underline underline-offset-4 text-[#1A1A1A] cursor-pointer"
                    >
                      {col.active ? 'Ocultar' : 'Activar'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(col)}
                    className="text-[#C4512E] hover:opacity-70 cursor-pointer p-1"
                    aria-label="Eliminar colección"
                    title="Eliminar colección"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Editar colección */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveEdit} className="bg-[#FFFFFF] border border-[#0B4D5C] w-full max-w-2xl p-6 space-y-5 shadow-xl my-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#D8C1A3] pb-3">
              <div>
                <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#C4512E]">Editar colección existente</p>
                <h3 className="font-serif text-2xl text-[#1A1A1A]">{editing.original.name}</h3>
              </div>
              <button type="button" onClick={closeEdit} className="p-1 text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer" aria-label="Cerrar">
                <X className="w-5 h-5" />
              </button>
            </div>

            {editing.error && (
              <div className="px-4 py-2.5 bg-[#F8ECE8] border border-[#E2C2B8] text-[#C4512E] text-[12.5px]">
                {editing.error}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] space-y-1">
                <span>Nombre *</span>
                <input
                  required
                  disabled={!isOwner}
                  title={!isOwner ? 'Solo el administrador principal puede cambiar el nombre.' : undefined}
                  value={editing.name}
                  onChange={(e) => setEditing((p) => (p ? { ...p, name: e.target.value, dirty: true } : null))}
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13.5px] font-sans normal-case text-[#1A1A1A] disabled:opacity-60"
                />
              </label>
              <label className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] space-y-1">
                <span>Subtítulo</span>
                <input
                  value={editing.subtitle}
                  onChange={(e) => setEditing((p) => (p ? { ...p, subtitle: e.target.value, dirty: true } : null))}
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13.5px] font-sans normal-case text-[#1A1A1A]"
                />
              </label>
              <label className="md:col-span-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] space-y-1">
                <span>Descripción editorial</span>
                <textarea
                  rows={3}
                  disabled={!isOwner}
                  title={!isOwner ? 'Solo el administrador principal puede cambiar la descripción.' : undefined}
                  value={editing.description}
                  onChange={(e) => setEditing((p) => (p ? { ...p, description: e.target.value, dirty: true } : null))}
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13.5px] font-sans normal-case text-[#1A1A1A] disabled:opacity-60"
                />
              </label>
              <label className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] space-y-1">
                <span>Categoría</span>
                <input
                  value={editing.category}
                  onChange={(e) => setEditing((p) => (p ? { ...p, category: e.target.value, dirty: true } : null))}
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13.5px] font-sans normal-case text-[#1A1A1A]"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] space-y-1">
                  <span>Orden</span>
                  <input
                    type="number"
                    min={1}
                    value={editing.sortOrder}
                    onChange={(e) => setEditing((p) => (p ? { ...p, sortOrder: Number(e.target.value), dirty: true } : null))}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13.5px] font-mono text-[#1A1A1A]"
                  />
                </label>
                <label className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] space-y-1">
                  <span>Lanzamiento</span>
                  <input
                    type="date"
                    value={editing.launchDate}
                    onChange={(e) => setEditing((p) => (p ? { ...p, launchDate: e.target.value, dirty: true } : null))}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2 text-[12.5px] font-sans text-[#1A1A1A]"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#D8C1A3]">
              <div className="space-y-2">
                <p className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438]">Fotografía de portada</p>
                <div className="aspect-[4/3] bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden flex items-center justify-center">
                  {!editing.removeCoverImage && editing.coverImage && isSafeMediaUrl(editing.coverImage) ? (
                    <img
                      src={editing.coverImage}
                      alt="Portada"
                      className={
                        editing.original.coverFocal === 'artwork' && !editing.original.artworkKey && editing.coverImage === editing.original.coverImage
                          ? 'w-full h-full object-contain p-3'
                          : 'w-full h-full object-cover object-top'
                      }
                    />
                  ) : editing.original.artworkKey && (editing.removeCoverImage || !editing.coverImage) ? (
                    <div className="w-28 h-28">
                      <AuthorArtworkSvg artworkKey={editing.original.artworkKey} title={editing.name} watermarked={false} />
                    </div>
                  ) : (
                    <span className="text-[11.5px] text-[#4F4438]">Sin fotografía</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <label className="px-3 py-1.5 border border-[#0B4D5C] bg-[#0B4D5C] text-[#F6E8D4] uppercase tracking-[0.08em] cursor-pointer">
                    {editing.uploading === 'cover' ? 'Subiendo...' : editing.coverImage && !editing.removeCoverImage ? 'Reemplazar' : 'Subir foto'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleEditUpload('coverImage', f);
                      }}
                    />
                  </label>
                  {editing.coverImage && !editing.removeCoverImage && (
                    <button
                      type="button"
                      onClick={() => setEditing((p) => (p ? { ...p, coverImage: '', removeCoverImage: true, dirty: true } : null))}
                      className="px-3 py-1.5 border border-[#D8C1A3] text-[#C4512E] uppercase tracking-[0.08em] cursor-pointer hover:border-[#C4512E]"
                    >
                      Eliminar foto
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438]">Banner opcional</p>
                <div className="aspect-[4/3] bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden flex items-center justify-center">
                  {!editing.removeBannerImage && editing.bannerUrl && isSafeMediaUrl(editing.bannerUrl) ? (
                    <img src={editing.bannerUrl} alt="Banner" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[11.5px] text-[#4F4438]">Sin banner adicional</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <label className="px-3 py-1.5 border border-[#D8C1A3] bg-[#FAF8F5] uppercase tracking-[0.08em] cursor-pointer hover:border-[#0B4D5C]">
                    {editing.uploading === 'banner' ? 'Subiendo...' : editing.bannerUrl && !editing.removeBannerImage ? 'Reemplazar' : 'Subir banner'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleEditUpload('bannerUrl', f);
                      }}
                    />
                  </label>
                  {editing.bannerUrl && !editing.removeBannerImage && (
                    <button
                      type="button"
                      onClick={() => setEditing((p) => (p ? { ...p, bannerUrl: '', removeBannerImage: true, dirty: true } : null))}
                      className="px-3 py-1.5 border border-[#D8C1A3] text-[#C4512E] uppercase tracking-[0.08em] cursor-pointer hover:border-[#C4512E]"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-[#D8C1A3] text-[13px]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.active}
                  onChange={(e) => setEditing((p) => (p ? { ...p, active: e.target.checked, dirty: true } : null))}
                />
                Colección activa (visible en la tienda)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.isLimited}
                  onChange={(e) => setEditing((p) => (p ? { ...p, isLimited: e.target.checked, dirty: true } : null))}
                />
                Edición limitada
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8C1A3]">
              <button type="button" onClick={closeEdit} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={editing.saving || Boolean(editing.uploading)}
                className="px-6 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer"
              >
                {editing.saving ? 'Guardando...' : 'GUARDAR CAMBIOS'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirmar eliminación */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h3 className="font-serif text-xl text-[#1A1A1A]">¿Eliminar "{confirmDelete.name}"?</h3>
            <p className="text-[13px] text-[#5F5B54]">
              La colección dejará de aparecer en el menú público y el administrador.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
                Cancelar
              </button>
              <button type="button" disabled={deleting} onClick={() => void handleConfirmDelete()} className="px-4 py-2 bg-[#C4512E] text-[#F6E8D4] text-[12px] uppercase tracking-[0.08em] disabled:opacity-50 cursor-pointer">
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ProductsTab: React.FC<CatalogTabProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const isOwner = data.admin.role === 'owner';
  const makeInitialForm = () => ({
    name: '',
    sku: '',
    collectionId: data.collections[0]?.id || '',
    category: 'camisetas' as GarmentCategory,
    subcategory: 'Oversize',
    silhouette: 'camiseta_oversize' as GarmentSilhouette,
    gender: 'unisex' as '' | 'hombre' | 'mujer' | 'unisex',
    shortDescription: '',
    description: '',
    composition: '100% Algodón orgánico peinado — 240 gsm',
    priceCop: 145000,
    promoPriceCop: 0,
    stock: 20,
    sizes: ['XS', 'S', 'M', 'L', 'XL'] as string[],
    colors: DEFAULT_PRODUCT_COLORS.map((c) => ({ ...c })),
    variantStock: {} as Record<string, number>,
    sizeGuideText: '',
    customizable: true,
    isLimited: false,
    featured: false,
    available: true,
    frontImageUrl: '',
    backImageUrl: '',
    galleryUrls: [] as string[],
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(makeInitialForm);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [newColor, setNewColor] = useState({ name: '', hex: '#C8BFB2' });
  const [showVariantStock, setShowVariantStock] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const patchForm = (updater: (prev: ReturnType<typeof makeInitialForm>) => ReturnType<typeof makeInitialForm>) => {
    setDirty(true);
    setForm(updater);
  };

  const resetForm = (force = false) => {
    if (!force && dirty && !window.confirm('Tienes cambios sin guardar en el formulario. ¿Deseas descartarlos?')) {
      return;
    }
    setEditingId(null);
    setDirty(false);
    setFormError(null);
    setShowVariantStock(false);
    setForm(makeInitialForm());
  };

  const handleUploadSingle = async (
    target: 'frontImageUrl' | 'backImageUrl',
    file: File | undefined
  ) => {
    if (!file) return;
    setFormError(null);
    setUploadingSlot(target);
    try {
      const saved = await uploadAdminImageFile(file, 'Productos');
      patchForm((p) => {
        const nextGallery =
          target === 'frontImageUrl' && !p.galleryUrls.includes(saved.url)
            ? [saved.url, ...p.galleryUrls].slice(0, 20)
            : p.galleryUrls;
        return { ...p, [target]: saved.url, galleryUrls: nextGallery };
      });
      onNotify(target === 'frontImageUrl' ? 'Fotografía frontal subida.' : 'Fotografía posterior subida.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo subir la imagen.';
      setFormError(msg);
      onNotify(msg);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleUploadGalleryFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setFormError(null);
    setUploadingSlot('gallery');
    const uploaded: string[] = [];
    const errors: string[] = [];
    for (const file of files.slice(0, 20 - form.galleryUrls.length)) {
      try {
        const saved = await uploadAdminImageFile(file, 'Productos');
        uploaded.push(saved.url);
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof Error ? err.message : 'Error al subir'}`);
      }
    }
    if (uploaded.length > 0) {
      patchForm((p) => {
        const combined = [...p.galleryUrls, ...uploaded].slice(0, 20);
        return {
          ...p,
          galleryUrls: combined,
          frontImageUrl: p.frontImageUrl || uploaded[0],
        };
      });
    }
    setUploadingSlot(null);
    if (errors.length > 0) {
      const msg = `Algunas fotos no se pudieron subir: ${errors.join(' | ')}`;
      setFormError(msg);
      onNotify(msg);
    } else if (uploaded.length > 0) {
      onNotify(`${uploaded.length} fotografía${uploaded.length === 1 ? '' : 's'} subida${uploaded.length === 1 ? '' : 's'} correctamente.`);
    }
  };

  const handleReplaceGalleryPhoto = async (idx: number, file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setUploadingSlot(`gallery-${idx}`);
    try {
      const saved = await uploadAdminImageFile(file, 'Productos');
      patchForm((p) => {
        const oldUrl = p.galleryUrls[idx];
        const next = [...p.galleryUrls];
        next[idx] = saved.url;
        return {
          ...p,
          galleryUrls: next,
          frontImageUrl: p.frontImageUrl === oldUrl ? saved.url : p.frontImageUrl,
          backImageUrl: p.backImageUrl === oldUrl ? saved.url : p.backImageUrl,
        };
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo reemplazar la imagen.';
      setFormError(msg);
      onNotify(msg);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleUploadColorPhoto = async (colorCode: string, file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setUploadingSlot(`color-${colorCode}`);
    try {
      const saved = await uploadAdminImageFile(file, 'Productos');
      patchForm((p) => ({
        ...p,
        colors: p.colors.map((c) => (c.code === colorCode ? { ...c, imageUrl: saved.url } : c)),
      }));
      onNotify('Foto de variante de color subida.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo subir la imagen de color.';
      setFormError(msg);
      onNotify(msg);
    } finally {
      setUploadingSlot(null);
    }
  };

  const toggleSize = (sz: string) => {
    patchForm((p) => {
      const exists = p.sizes.includes(sz);
      const next = exists ? p.sizes.filter((s) => s !== sz) : [...p.sizes, sz];
      return {
        ...p,
        sizes: ALL_GARMENT_SIZES.filter((s) => next.includes(s)),
      };
    });
  };

  const handleAddColor = () => {
    const cleanName = newColor.name.trim();
    if (!cleanName) {
      setFormError('Escribe el nombre del color antes de agregarlo.');
      return;
    }
    const baseCode = slugifyColorCode(cleanName);
    const code = form.colors.some((c) => c.code === baseCode)
      ? `${baseCode}-${form.colors.length + 1}`
      : baseCode;
    patchForm((p) => ({
      ...p,
      colors: [...p.colors, { code, name: cleanName, hex: newColor.hex }],
    }));
    setNewColor({ name: '', hex: '#C8BFB2' });
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('El nombre del producto es obligatorio.');
      return;
    }
    if (!form.priceCop || form.priceCop < 1000) {
      setFormError('El precio regular debe ser mayor o igual a $1.000 COP.');
      return;
    }
    if (form.promoPriceCop > 0 && form.promoPriceCop >= form.priceCop) {
      setFormError('El precio promocional debe ser menor al precio regular.');
      return;
    }
    if (form.colors.length === 0) {
      setFormError('Agrega al menos un color para el producto.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const cleanGallery = form.galleryUrls.filter(Boolean);
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim(),
        collectionId: form.collectionId,
        category: form.category,
        subcategory: form.subcategory.trim() || 'Clásica',
        silhouette: form.silhouette,
        gender: form.gender || undefined,
        shortDescription: form.shortDescription.trim(),
        description: form.description.trim(),
        composition: form.composition.trim(),
        sizeGuideText: form.sizeGuideText.trim(),
        priceCop: Number(form.priceCop),
        promoPriceCop: form.promoPriceCop > 0 ? Number(form.promoPriceCop) : undefined,
        stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
        sizes: form.category === 'accesorios' ? form.sizes : form.sizes,
        colors: form.colors,
        defaultColorCode: form.colors[0].code,
        variantStock: form.variantStock,
        customizable: form.customizable,
        isLimited: form.isLimited,
        featured: form.featured,
        available: form.available,
        frontImageUrl: form.frontImageUrl || cleanGallery[0] || '',
        backImageUrl: form.backImageUrl || '',
        galleryUrls: cleanGallery,
      };
      if (editingId) {
        await apiRequest(`/api/admin/products/${editingId}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Producto "${payload.name}" actualizado correctamente.`);
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Producto "${payload.name}" creado en el catálogo y sincronizado con el probador.`);
      }
      resetForm(true);
      await onReload();
      onStoreChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error guardando producto.';
      setFormError(msg);
      onNotify(msg);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (p: Product) => {
    if (dirty && editingId !== p.id && !window.confirm('Tienes cambios sin guardar. ¿Cargar otro producto igualmente?')) {
      return;
    }
    setEditingId(p.id);
    setDirty(false);
    setFormError(null);
    setShowVariantStock(Object.keys(p.variantStock || {}).length > 0);
    setForm({
      name: p.name,
      sku: p.sku,
      collectionId: p.collectionId,
      category: p.category,
      subcategory: p.subcategory,
      silhouette: p.silhouette,
      gender: p.gender || '',
      shortDescription: p.shortDescription || '',
      description: p.description,
      composition: p.composition,
      priceCop: p.priceCop,
      promoPriceCop: p.promoPriceCop || 0,
      stock: p.stock,
      sizes: Array.isArray(p.sizes) ? [...p.sizes] : [],
      colors: Array.isArray(p.colors) && p.colors.length > 0 ? p.colors.map((c) => ({ ...c })) : DEFAULT_PRODUCT_COLORS.map((c) => ({ ...c })),
      variantStock: p.variantStock ? { ...p.variantStock } : {},
      sizeGuideText: p.sizeGuideText || '',
      customizable: p.customizable,
      isLimited: Boolean(p.isLimited),
      featured: Boolean(p.featured),
      available: p.available,
      frontImageUrl: p.frontImageUrl || '',
      backImageUrl: p.backImageUrl || '',
      galleryUrls: Array.isArray(p.galleryUrls) ? [...p.galleryUrls] : [],
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicate = async (id: string) => {
    try {
      await apiRequest(`/api/admin/products/${id}/duplicate`, {
        method: 'POST',
        useAdminToken: true,
      });
      await onReload();
      onStoreChanged();
      onNotify('Producto duplicado en estado oculto para edición.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error duplicando producto.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/products/${confirmDelete.id}`, {
        method: 'DELETE',
        useAdminToken: true,
      });
      const label = confirmDelete.name;
      if (editingId === confirmDelete.id) resetForm(true);
      setConfirmDelete(null);
      await onReload();
      onStoreChanged();
      onNotify(`Producto eliminado: ${label}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error eliminando producto.');
    } finally {
      setDeleting(false);
    }
  };

  const isAccessory = form.category === 'accesorios';

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl text-[#1A1A1A]">Productos ({data.products.length})</h1>
          <p className="text-[12px] text-[#4F4438] mt-1">
            Los cambios se sincronizan automáticamente con el catálogo público y el probador virtual.
          </p>
        </div>
        {editingId && (
          <span className="px-3 py-1 bg-[#FBF3E2] border border-[#E7D3A6] text-[#7A5416] text-[11px] font-mono uppercase">
            Editando producto existente
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#D8C1A3] pb-3">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
            {editingId ? 'Editar ficha de producto' : 'Crear nuevo producto / prenda'}
          </p>
          {dirty && <span className="text-[11px] text-[#C4512E] font-mono">Cambios sin guardar</span>}
        </div>

        {formError && (
          <div className="px-4 py-2.5 bg-[#F8ECE8] border border-[#E2C2B8] text-[#C4512E] text-[12.5px]">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Nombre del producto *</span>
            <input
              required
              disabled={Boolean(editingId && !isOwner)}
              title={editingId && !isOwner ? 'Solo el administrador principal puede editar el nombre.' : undefined}
              value={form.name}
              onChange={(e) => patchForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ej. Camiseta Oversize Cartagena"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A] disabled:opacity-60"
            />
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>SKU / Código único</span>
            <input
              value={form.sku}
              onChange={(e) => patchForm((p) => ({ ...p, sku: e.target.value }))}
              placeholder="Auto si lo dejas vacío"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] font-mono text-[#1A1A1A]"
            />
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Colección</span>
            <select
              value={form.collectionId}
              onChange={(e) => patchForm((p) => ({ ...p, collectionId: e.target.value }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            >
              {data.collections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>

          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Categoría</span>
            <select
              value={form.category}
              onChange={(e) => {
                const nextCat = e.target.value as GarmentCategory;
                patchForm((p) => ({
                  ...p,
                  category: nextCat,
                  sizes: nextCat === 'accesorios' ? [] : p.sizes.length > 0 ? p.sizes : ['XS', 'S', 'M', 'L', 'XL'],
                }));
              }}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            >
              <option value="camisetas">Camisetas</option>
              <option value="tops">Tops</option>
              <option value="accesorios">Accesorios</option>
            </select>
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Tipo de prenda</span>
            <select
              value={form.silhouette}
              onChange={(e) => patchForm((p) => ({ ...p, silhouette: e.target.value as GarmentSilhouette }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            >
              <option value="camiseta_clasica">Camiseta Clásica</option>
              <option value="camiseta_oversize">Camiseta Oversize</option>
              <option value="camiseta_mujer">Camiseta Femenina</option>
              <option value="camiseta_masculina">Camiseta Masculina</option>
              <option value="camiseta_unisex">Prenda Unisex</option>
              <option value="crop_top">Crop Top</option>
              <option value="top_femenino">Top</option>
              <option value="tote_bag">Tote Bag</option>
              <option value="gorra">Gorra</option>
              <option value="bolso">Bolso</option>
              <option value="panuelo">Pañuelo</option>
              <option value="otra_prenda">Otra prenda</option>
            </select>
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Género</span>
            <select
              value={form.gender}
              onChange={(e) => patchForm((p) => ({ ...p, gender: e.target.value as '' | 'hombre' | 'mujer' | 'unisex' }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            >
              <option value="">Sin especificar</option>
              <option value="mujer">Mujer</option>
              <option value="hombre">Hombre</option>
              <option value="unisex">Unisex</option>
            </select>
          </label>

          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Subcategoría / Estilo</span>
            <input
              value={form.subcategory}
              onChange={(e) => patchForm((p) => ({ ...p, subcategory: e.target.value }))}
              placeholder="Ej. Oversize, Clásica, Editorial"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            />
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Precio regular COP *</span>
            <input
              type="number"
              min={1000}
              required
              value={form.priceCop}
              onChange={(e) => patchForm((p) => ({ ...p, priceCop: Number(e.target.value) }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2 text-[13px] font-mono text-[#1A1A1A]"
            />
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Precio promocional (0 = sin promo)</span>
            <input
              type="number"
              min={0}
              value={form.promoPriceCop}
              onChange={(e) => patchForm((p) => ({ ...p, promoPriceCop: Number(e.target.value) }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2 text-[13px] font-mono text-[#1A1A1A]"
            />
          </label>

          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Inventario disponible *</span>
            <input
              type="number"
              min={0}
              value={form.stock}
              onChange={(e) => patchForm((p) => ({ ...p, stock: Number(e.target.value) }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2 text-[13px] font-mono text-[#1A1A1A]"
            />
          </label>
          <label className="md:col-span-2 text-[11px] text-[#4F4438] space-y-1">
            <span>Material y composición</span>
            <input
              value={form.composition}
              onChange={(e) => patchForm((p) => ({ ...p, composition: e.target.value }))}
              placeholder="Ej. 100% Algodón orgánico peinado — 240 gsm"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            />
          </label>

          <label className="md:col-span-2 text-[11px] text-[#4F4438] space-y-1">
            <span>Descripción corta</span>
            <input
              value={form.shortDescription}
              onChange={(e) => patchForm((p) => ({ ...p, shortDescription: e.target.value }))}
              placeholder="Resumen breve de una línea para fichas y tarjetas"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            />
          </label>
          <label className="text-[11px] text-[#4F4438] space-y-1">
            <span>Guía de tallas</span>
            <input
              value={form.sizeGuideText}
              onChange={(e) => patchForm((p) => ({ ...p, sizeGuideText: e.target.value }))}
              placeholder="Ej. Corte relajado, elige tu talla habitual"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
            />
          </label>

          <label className="md:col-span-3 text-[11px] text-[#4F4438] space-y-1">
            <span>Descripción completa</span>
            <textarea
              rows={2}
              disabled={Boolean(editingId && !isOwner)}
              title={editingId && !isOwner ? 'Solo el administrador principal puede editar la descripción.' : undefined}
              value={form.description}
              onChange={(e) => patchForm((p) => ({ ...p, description: e.target.value }))}
              placeholder={editingId && !isOwner ? 'Descripción (solo rol Administrador)' : 'Detalles editoriales, corte, acabados y cuidados de la prenda'}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A] disabled:opacity-60"
            />
          </label>
        </div>

        {/* Tallas */}
        <div className="pt-3 border-t border-[#D8C1A3] space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
              Tallas disponibles {isAccessory ? '(opcional para accesorios)' : ''}
            </p>
            {isAccessory && form.sizes.length === 0 && (
              <span className="text-[11px] text-[#4F4438]">Sin talla (Talla única)</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {ALL_GARMENT_SIZES.map((sz) => {
              const active = form.sizes.includes(sz);
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => toggleSize(sz)}
                  className={`px-3.5 py-1.5 text-[12px] font-mono border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                      : 'bg-[#FAF8F5] text-[#4F4438] border-[#D8C1A3] hover:border-[#0B4D5C]'
                  }`}
                >
                  {sz}
                </button>
              );
            })}
          </div>
        </div>

        {/* Colores y foto de variante */}
        <div className="pt-3 border-t border-[#D8C1A3] space-y-3">
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
            Colores y variantes ({form.colors.length})
          </p>
          <div className="flex flex-wrap gap-2.5">
            {form.colors.map((c) => (
              <div key={c.code} className="flex items-center gap-2 bg-white border border-[#D8C1A3] px-2.5 py-1.5 text-[12px]">
                <span className="w-4 h-4 rounded-full border border-[#B8B1A6] shrink-0" style={{ backgroundColor: c.hex }} />
                <span className="font-medium text-[#1A1A1A]">{c.name}</span>
                {c.imageUrl && (
                  <img src={c.imageUrl} alt={c.name} className="w-6 h-6 object-cover border border-[#D8C1A3]" />
                )}
                <label className="text-[10.5px] underline text-[#4F4438] cursor-pointer">
                  {uploadingSlot === `color-${c.code}` ? '...' : c.imageUrl ? 'Cambiar foto' : 'Foto'}
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleUploadColorPhoto(c.code, f);
                    }}
                  />
                </label>
                {form.colors.length > 1 && (
                  <button
                    type="button"
                    onClick={() => patchForm((p) => ({ ...p, colors: p.colors.filter((x) => x.code !== c.code) }))}
                    className="text-[#C4512E] cursor-pointer"
                    aria-label={`Quitar color ${c.name}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newColor.name}
              onChange={(e) => setNewColor((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ej. Arena, Grafito, Terracota..."
              className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-1.5 text-[12.5px] w-52"
            />
            <input
              type="color"
              value={newColor.hex}
              onChange={(e) => setNewColor((p) => ({ ...p, hex: e.target.value }))}
              className="w-9 h-8 border border-[#D8C1A3] cursor-pointer bg-white p-0.5"
              title="Seleccionar tono"
            />
            <button
              type="button"
              onClick={handleAddColor}
              className="px-3.5 py-1.5 border border-[#0B4D5C] text-[11px] uppercase tracking-[0.08em] cursor-pointer hover:bg-[#0B4D5C] hover:text-white transition-colors"
            >
              + Agregar color
            </button>
          </div>
        </div>

        {/* Inventario por talla y color (opcional) */}
        {!isAccessory && form.sizes.length > 0 && form.colors.length > 0 && (
          <div className="pt-3 border-t border-[#D8C1A3] space-y-2">
            <button
              type="button"
              onClick={() => setShowVariantStock((v) => !v)}
              className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#1A1A1A] underline underline-offset-4 cursor-pointer"
            >
              {showVariantStock ? 'Ocultar existencias por talla y color' : 'Gestionar existencias por talla y color (opcional)'}
            </button>
            {showVariantStock && (
              <div className="overflow-x-auto border border-[#D8C1A3] bg-white">
                <table className="w-full text-[11.5px]">
                  <thead className="bg-[#FAF8F5] text-[#4F4438]">
                    <tr>
                      <th className="p-2 text-left">Color</th>
                      {form.sizes.map((sz) => (
                        <th key={sz} className="p-2 font-mono">{sz}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8C1A3]">
                    {form.colors.map((c) => (
                      <tr key={c.code}>
                        <td className="p-2 font-medium flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-3 h-3 rounded-full border border-[#D8C1A3]" style={{ backgroundColor: c.hex }} />
                          {c.name}
                        </td>
                        {form.sizes.map((sz) => {
                          const key = `${c.code}:${sz}`;
                          return (
                            <td key={key} className="p-1.5">
                              <input
                                type="number"
                                min={0}
                                value={form.variantStock[key] ?? ''}
                                placeholder="—"
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  patchForm((p) => {
                                    const next = { ...p.variantStock };
                                    if (raw === '') delete next[key];
                                    else next[key] = Math.max(0, Math.floor(Number(raw) || 0));
                                    return { ...p, variantStock: next };
                                  });
                                }}
                                className="w-14 bg-[#FAF8F5] border border-[#D8C1A3] px-1.5 py-1 text-center font-mono"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Opciones de publicación */}
        <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-[#D8C1A3] text-[12.5px]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={form.available} onChange={(e) => patchForm((p) => ({ ...p, available: e.target.checked }))} />
            Publicado
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={form.customizable} onChange={(e) => patchForm((p) => ({ ...p, customizable: e.target.checked }))} />
            Personalizable
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={form.isLimited} onChange={(e) => patchForm((p) => ({ ...p, isLimited: e.target.checked }))} />
            Edición limitada
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={form.featured} onChange={(e) => patchForm((p) => ({ ...p, featured: e.target.checked }))} />
            Destacado
          </label>
        </div>

        {/* Fotografías: Frontal, Posterior y Galería */}
        <div className="pt-3 border-t border-[#D8C1A3] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-[#D8C1A3] bg-white p-3 flex items-center gap-3">
              <div className="w-16 h-20 bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden flex items-center justify-center shrink-0">
                {form.frontImageUrl ? (
                  <img src={form.frontImageUrl} alt="Frente" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[10px] text-[#4F4438] text-center px-1">Sin frente</span>
                )}
              </div>
              <div className="space-y-1.5 text-[11.5px]">
                <p className="font-mono uppercase text-[10.5px] text-[#4F4438]">Foto frontal (principal)</p>
                <div className="flex flex-wrap gap-2">
                  <label className="px-2.5 py-1 border border-[#0B4D5C] cursor-pointer hover:bg-[#0B4D5C] hover:text-white transition-colors">
                    {uploadingSlot === 'frontImageUrl' ? 'Subiendo...' : form.frontImageUrl ? 'Reemplazar' : 'Subir frente'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleUploadSingle('frontImageUrl', f);
                      }}
                    />
                  </label>
                  {form.frontImageUrl && (
                    <button
                      type="button"
                      onClick={() => patchForm((p) => ({ ...p, frontImageUrl: '' }))}
                      className="text-[#C4512E] underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="border border-[#D8C1A3] bg-white p-3 flex items-center gap-3">
              <div className="w-16 h-20 bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden flex items-center justify-center shrink-0">
                {form.backImageUrl ? (
                  <img src={form.backImageUrl} alt="Espalda" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[10px] text-[#4F4438] text-center px-1">Sin espalda</span>
                )}
              </div>
              <div className="space-y-1.5 text-[11.5px]">
                <p className="font-mono uppercase text-[10.5px] text-[#4F4438]">Foto posterior (opcional)</p>
                <div className="flex flex-wrap gap-2">
                  <label className="px-2.5 py-1 border border-[#D8C1A3] cursor-pointer hover:border-[#0B4D5C]">
                    {uploadingSlot === 'backImageUrl' ? 'Subiendo...' : form.backImageUrl ? 'Reemplazar' : 'Subir espalda'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleUploadSingle('backImageUrl', f);
                      }}
                    />
                  </label>
                  {form.backImageUrl && (
                    <button
                      type="button"
                      onClick={() => patchForm((p) => ({ ...p, backImageUrl: '' }))}
                      className="text-[#C4512E] underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                Galería de fotografías ({form.galleryUrls.length}/20)
              </p>
              <p className="text-[11.5px] text-[#4F4438]">
                Cada imagen (JPG, PNG, WEBP) se guarda inmediatamente en el servidor. Elige la principal, reemplaza o reordena.
              </p>
            </div>
            <label className="px-3.5 py-2 border border-[#0B4D5C] text-[11.5px] uppercase tracking-[0.08em] cursor-pointer hover:bg-[#0B4D5C] hover:text-white transition-colors">
              {uploadingSlot === 'gallery' ? 'Subiendo fotos...' : '+ Subir varias fotos'}
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  void handleUploadGalleryFiles(files);
                }}
              />
            </label>
          </div>
          {form.galleryUrls.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
              {form.galleryUrls.map((url, idx) => {
                const isMain = url === form.frontImageUrl;
                return (
                  <div key={`${url}-${idx}`} className={`border p-1.5 bg-white space-y-1.5 ${isMain ? 'border-[#0B4D5C] ring-1 ring-[#0B4D5C]' : 'border-[#D8C1A3]'}`}>
                    <div className="aspect-square bg-[#FAF8F5] overflow-hidden relative">
                      <img src={url} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                      {isMain && (
                        <span className="absolute top-1 left-1 bg-[#0B4D5C] text-white text-[9px] font-mono px-1.5 py-0.5 uppercase">
                          Principal
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1 justify-between text-[10px]">
                      <button
                        type="button"
                        onClick={() => patchForm((p) => ({ ...p, frontImageUrl: url }))}
                        className="underline cursor-pointer"
                      >
                        Principal
                      </button>
                      <span className="flex gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => patchForm((p) => {
                            const next = [...p.galleryUrls];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return { ...p, galleryUrls: next };
                          })}
                          className="disabled:opacity-30 cursor-pointer px-1 border border-[#D8C1A3]"
                          title="Mover izquierda"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          disabled={idx === form.galleryUrls.length - 1}
                          onClick={() => patchForm((p) => {
                            const next = [...p.galleryUrls];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return { ...p, galleryUrls: next };
                          })}
                          className="disabled:opacity-30 cursor-pointer px-1 border border-[#D8C1A3]"
                          title="Mover derecha"
                        >
                          →
                        </button>
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] pt-1 border-t border-[#D8C1A3]">
                      <label className="underline cursor-pointer text-[#4F4438]">
                        {uploadingSlot === `gallery-${idx}` ? '...' : 'Cambiar'}
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleReplaceGalleryPhoto(idx, f);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm('¿Eliminar esta fotografía de la galería?')) return;
                          patchForm((p) => {
                            const next = p.galleryUrls.filter((_, i) => i !== idx);
                            return {
                              ...p,
                              galleryUrls: next,
                              frontImageUrl: p.frontImageUrl === url ? next[0] || '' : p.frontImageUrl,
                            };
                          });
                        }}
                        className="text-[#C4512E] underline cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-[#D8C1A3]">
          {editingId && (
            <button type="button" onClick={() => resetForm(false)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
              Cancelar edición
            </button>
          )}
          <button
            type="submit"
            disabled={saving || Boolean(uploadingSlot)}
            className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.12em] uppercase cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Guardando...' : editingId ? 'GUARDAR CAMBIOS' : 'Publicar producto'}
          </button>
        </div>
      </form>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-[#F2ECE3] text-left text-[11px] uppercase tracking-[0.1em] text-[#4F4438]">
            <tr>
              <th className="p-3.5">Prenda</th>
              <th className="p-3.5">SKU</th>
              <th className="p-3.5">Variantes</th>
              <th className="p-3.5">Precio</th>
              <th className="p-3.5">Stock</th>
              <th className="p-3.5">Estado</th>
              <th className="p-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8C1A3]">
            {data.products.map((p) => (
              <tr key={p.id}>
                <td className="p-3.5 flex items-center gap-3">
                  <div className="w-10 h-12 bg-[#FAF8F5] border border-[#D8C1A3] shrink-0 overflow-hidden">
                    <GarmentVisual silhouette={p.silhouette} colorHex={p.colors[0]?.hex || '#F3EFE7'} externalPhotoUrl={p.frontImageUrl} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-[#1A1A1A] truncate">{p.name}</p>
                    <p className="text-[11px] text-[#4F4438] capitalize">
                      {p.category} · {p.subcategory}{p.gender ? ` · ${p.gender}` : ''}
                    </p>
                  </div>
                </td>
                <td className="p-3.5 font-mono text-[12px] text-[#4F4438]">{p.sku}</td>
                <td className="p-3.5">
                  <div className="flex items-center gap-1">
                    {p.colors.slice(0, 4).map((c) => (
                      <span key={c.code} title={c.name} className="w-3.5 h-3.5 rounded-full border border-[#D8C1A3]" style={{ backgroundColor: c.hex }} />
                    ))}
                    {p.colors.length > 4 && <span className="text-[10px] text-[#4F4438]">+{p.colors.length - 4}</span>}
                  </div>
                  <p className="text-[10.5px] font-mono text-[#4F4438] mt-0.5">
                    {p.sizes.length > 0 ? p.sizes.join(' ') : 'Única'}
                  </p>
                </td>
                <td className="p-3.5 font-mono tabular-nums">
                  {p.promoPriceCop ? (
                    <span>
                      <span className="text-[#C4512E]">{formatCop(p.promoPriceCop)}</span>
                      <span className="block text-[10.5px] line-through text-[#4F4438]">{formatCop(p.priceCop)}</span>
                    </span>
                  ) : (
                    formatCop(p.priceCop)
                  )}
                </td>
                <td className="p-3.5 font-mono tabular-nums">{p.stock}</td>
                <td className="p-3.5 text-[11.5px]">{p.available ? 'Publicado' : 'Oculto'}</td>
                <td className="p-3.5 text-right whitespace-nowrap space-x-3">
                  <button type="button" onClick={() => startEdit(p)} className="text-[12px] underline underline-offset-4 cursor-pointer">
                    Editar
                  </button>
                  <button type="button" onClick={() => void handleDuplicate(p.id)} className="text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer" title="Duplicar">
                    <Copy className="w-3.5 h-3.5 inline" />
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(p)} className="text-[#C4512E] hover:opacity-70 cursor-pointer" title="Eliminar">
                    <Trash2 className="w-4 h-4 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h3 className="font-serif text-xl text-[#1A1A1A]">¿Eliminar "{confirmDelete.name}"?</h3>
            <p className="text-[13px] text-[#5F5B54]">
              Se quitará del catálogo público y del probador virtual de forma permanente.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
                Cancelar
              </button>
              <button type="button" disabled={deleting} onClick={() => void handleConfirmDelete()} className="px-4 py-2 bg-[#C4512E] text-[#F6E8D4] text-[12px] uppercase tracking-[0.08em] disabled:opacity-50 cursor-pointer">
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ALLOWED_DESIGN_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_DESIGN_IMAGE_BYTES = 8 * 1024 * 1024;

function validateDesignImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const extOk =
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp');
  if (!ALLOWED_DESIGN_IMAGE_TYPES.includes(file.type.toLowerCase()) && !extOk) {
    return 'Formato no permitido. Usa PNG, JPG, JPEG o WEBP.';
  }
  if (file.size > MAX_DESIGN_IMAGE_BYTES) {
    return 'La imagen supera el límite máximo permitido de 8 MB.';
  }
  return null;
}

function getFileTitleSuggestion(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

const CHECKER_BG_CLASS =
  'bg-[image:linear-gradient(45deg,#e9e5dd_25%,transparent_25%),linear-gradient(-45deg,#e9e5dd_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e9e5dd_75%),linear-gradient(-45deg,transparent_75%,#e9e5dd_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-[#f9f8f6]';

export const DesignsTab: React.FC<CatalogTabProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  // Existing full author artwork form (kept intact)
  const [form, setForm] = useState({
    title: '',
    category: 'Ilustración de Autor',
    collectionId: '',
    description: '',
    authorNote: '',
    featured: false,
    isNew: true,
    imageDataUrl: '',
  });
  const [showFullForm, setShowFullForm] = useState(false);

  // Simple quick image uploader state
  const [quickUpload, setQuickUpload] = useState<{
    name: string;
    fileName: string;
    mimeType: string;
    dataUrl: string;
    collectionId: string;
    description: string;
    publishToTryOn: boolean;
    showInCollections: boolean;
  } | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);

  // Edit modal state (name, replace image with preview, publish status)
  const [editing, setEditing] = useState<{
    design: DesignAsset;
    title: string;
    collectionId: string;
    description: string;
    newImageDataUrl: string;
    newImageName: string;
    publishToTryOn: boolean;
    showInCollections: boolean;
    error: string | null;
    saving: boolean;
  } | null>(null);

  // Quick image replacement preview modal
  const [pendingReplace, setPendingReplace] = useState<{
    design: DesignAsset;
    dataUrl: string;
    fileName: string;
    saving: boolean;
    error: string | null;
  } | null>(null);

  // Delete confirmation modal state
  const [confirmDelete, setConfirmDelete] = useState<DesignAsset | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Drag-and-drop gallery reorder state
  const [dragDesignId, setDragDesignId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'published' | 'hidden'>('all');

  const publishedIds = new Set(data.fittingDesignPublishState?.publishedEnabledIds || []);
  const isDesignPublishedInTryOn = (d: DesignAsset) =>
    d.active && d.activeInTryOn !== false && publishedIds.has(d.id);

  const orderedDesigns = [...data.designs].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  const publishedCount = orderedDesigns.filter(isDesignPublishedInTryOn).length;
  const hiddenCount = orderedDesigns.length - publishedCount;
  const filteredDesigns = orderedDesigns.filter((d) => {
    if (filterMode === 'published') return isDesignPublishedInTryOn(d);
    if (filterMode === 'hidden') return !isDesignPublishedInTryOn(d);
    return true;
  });

  const handleQuickFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const validationError = validateDesignImageFile(file);
    if (validationError) {
      setQuickError(validationError);
      onNotify(validationError);
      return;
    }
    try {
      setQuickError(null);
      const dataUrl = await readFileAsDataUrl(file);
      setQuickUpload((prev) => ({
        name: prev?.name || getFileTitleSuggestion(file.name) || 'Nuevo diseño',
        fileName: file.name,
        mimeType: file.type || (file.name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'),
        dataUrl,
        collectionId: prev?.collectionId || '',
        description: prev?.description || '',
        publishToTryOn: prev ? prev.publishToTryOn : true,
        showInCollections: prev ? prev.showInCollections : true,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer la imagen.';
      setQuickError(msg);
      onNotify(msg);
    }
  };

  const handleQuickSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUpload?.dataUrl) {
      setQuickError('Primero selecciona una imagen desde tu computador.');
      return;
    }
    const cleanName = quickUpload.name.trim();
    if (!cleanName) {
      setQuickError('Escribe un nombre para identificar esta imagen.');
      return;
    }
    setQuickSaving(true);
    setQuickError(null);
    try {
      await apiRequest('/api/admin/designs', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          title: cleanName,
          category: 'Ilustración de Autor',
          collectionId: quickUpload.collectionId || undefined,
          description: quickUpload.description.trim(),
          imageDataUrl: quickUpload.dataUrl,
          active: true,
          activeInTryOn: quickUpload.publishToTryOn,
          publishToTryOn: quickUpload.publishToTryOn,
          showInCollections: quickUpload.showInCollections,
        }),
      });
      setQuickUpload(null);
      await onReload();
      onStoreChanged();
      onNotify(
        quickUpload.publishToTryOn && quickUpload.showInCollections
          ? `"${cleanName}" publicado en Colecciones de autor y en el probador virtual.`
          : quickUpload.showInCollections
          ? `"${cleanName}" publicado en Colecciones de autor.`
          : quickUpload.publishToTryOn
          ? `"${cleanName}" guardado y publicado en el probador virtual.`
          : `"${cleanName}" guardado en tu galería (borrador).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar la imagen.';
      setQuickError(msg);
      onNotify(msg);
    } finally {
      setQuickSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/designs', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          ...form,
          publishToTryOn: true,
        }),
      });
      setForm({ title: '', category: 'Ilustración de Autor', collectionId: '', description: '', authorNote: '', featured: false, isNew: true, imageDataUrl: '' });
      await onReload();
      onStoreChanged();
      onNotify('Obra guardada en bóveda privada y publicada en el probador virtual.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error subiendo diseño.');
    }
  };

  const handleToggleFlag = async (d: DesignAsset, field: 'active' | 'featured' | 'isNew') => {
    try {
      await apiRequest(`/api/admin/designs/${d.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify(
          field === 'active'
            ? { active: !d.active, publishToTryOn: !d.active }
            : { [field]: !d[field] }
        ),
      });
      await onReload();
      onStoreChanged();
      if (field === 'active') {
        onNotify(
          !d.active
            ? `"${d.title}" activado y disponible en el probador virtual.`
            : `"${d.title}" ocultado del probador virtual.`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  };

  const handleTogglePublishTryOn = async (d: DesignAsset) => {
    const nextPublish = !isDesignPublishedInTryOn(d);
    try {
      await apiRequest(`/api/admin/designs/${d.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ publishToTryOn: nextPublish }),
      });
      await onReload();
      onStoreChanged();
      onNotify(
        nextPublish
          ? `"${d.title}" ya está publicado en el probador virtual.`
          : `"${d.title}" fue desactivado del probador virtual.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cambiar la publicación.');
    }
  };

  const handleToggleShowInCollections = async (d: DesignAsset) => {
    const nextVal = !Boolean(d.showInCollections);
    try {
      await apiRequest(`/api/admin/designs/${d.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ showInCollections: nextVal }),
      });
      await onReload();
      onStoreChanged();
      onNotify(
        nextVal
          ? `"${d.title}" ahora se muestra en Colecciones de autor.`
          : `"${d.title}" se ocultó de Colecciones de autor.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar la visibilidad.');
    }
  };

  const openEditModal = (d: DesignAsset) => {
    setEditing({
      design: d,
      title: d.title,
      collectionId: d.collectionId || '',
      description: d.description || '',
      newImageDataUrl: '',
      newImageName: '',
      publishToTryOn: isDesignPublishedInTryOn(d),
      showInCollections: Boolean(d.showInCollections),
      error: null,
      saving: false,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const cleanTitle = editing.title.trim();
    if (!cleanTitle) {
      setEditing((prev) => (prev ? { ...prev, error: 'El nombre no puede estar vacío.' } : null));
      return;
    }
    setEditing((prev) => (prev ? { ...prev, saving: true, error: null } : null));
    try {
      const payload: Record<string, unknown> = {
        publishToTryOn: editing.publishToTryOn,
        showInCollections: editing.showInCollections,
        collectionId: editing.collectionId || '',
      };
      if (cleanTitle !== editing.design.title) {
        payload.title = cleanTitle;
      }
      if (editing.description.trim() !== (editing.design.description || '')) {
        payload.description = editing.description.trim();
      }
      if (editing.newImageDataUrl) {
        payload.imageDataUrl = editing.newImageDataUrl;
      }
      await apiRequest(`/api/admin/designs/${editing.design.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify(payload),
      });
      setEditing(null);
      await onReload();
      onStoreChanged();
      onNotify(`"${cleanTitle}" actualizado correctamente.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudieron guardar los cambios.';
      setEditing((prev) => (prev ? { ...prev, saving: false, error: msg } : null));
    }
  };

  const handlePickReplaceImage = (design: DesignAsset) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const err = validateDesignImageFile(file);
      if (err) {
        onNotify(err);
        return;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setPendingReplace({
          design,
          dataUrl,
          fileName: file.name,
          saving: false,
          error: null,
        });
      } catch (e) {
        onNotify(e instanceof Error ? e.message : 'No se pudo leer la imagen.');
      }
    };
    input.click();
  };

  const handleConfirmReplace = async () => {
    if (!pendingReplace) return;
    setPendingReplace((prev) => (prev ? { ...prev, saving: true, error: null } : null));
    try {
      await apiRequest(`/api/admin/designs/${pendingReplace.design.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ imageDataUrl: pendingReplace.dataUrl }),
      });
      const label = pendingReplace.design.title;
      setPendingReplace(null);
      await onReload();
      onStoreChanged();
      onNotify(`Imagen de "${label}" reemplazada correctamente.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error reemplazando imagen.';
      setPendingReplace((prev) => (prev ? { ...prev, saving: false, error: msg } : null));
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/designs/${confirmDelete.id}`, {
        method: 'DELETE',
        useAdminToken: true,
      });
      const title = confirmDelete.title;
      setConfirmDelete(null);
      await onReload();
      onStoreChanged();
      onNotify(`"${title}" eliminado correctamente.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar la imagen.');
    } finally {
      setDeleting(false);
    }
  };

  const persistOrder = async (newIds: string[]) => {
    try {
      await apiRequest('/api/admin/designs/reorder', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ order: newIds }),
      });
      await onReload();
      onStoreChanged();
      onNotify('Orden de la galería actualizado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el orden.');
    }
  };

  const handleMoveOrder = async (designId: string, dir: -1 | 1) => {
    const ids = orderedDesigns.map((d) => d.id);
    const idx = ids.indexOf(designId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    [next[idx], next[target]] = [next[target], next[idx]];
    await persistOrder(next);
  };

  const handleDropReorder = async (targetId: string) => {
    if (!dragDesignId || dragDesignId === targetId) {
      setDragDesignId(null);
      return;
    }
    const ids = orderedDesigns.map((d) => d.id);
    const fromIdx = ids.indexOf(dragDesignId);
    const toIdx = ids.indexOf(targetId);
    setDragDesignId(null);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await persistOrder(next);
  };

  const handleDownloadMaster = async (design: DesignAsset) => {
    const token = getAdminToken();
    if (!token) return;
    const res = await fetch(resolveApiUrl(`/api/admin/designs/${design.id}/master`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      onNotify('Este diseño vectorial base no tiene archivo externo adicional.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `YES_MASTER_${design.id}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Bóveda privada — archivos maestros inaccesibles públicamente
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Diseños de autor ({data.designs.length})</h1>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px] font-mono">
          <span className="px-3 py-1 bg-[#E7F0E8] text-[#214B29] border border-[#C6DBC9]">
            {publishedCount} publicadas en probador
          </span>
          <span className="px-3 py-1 bg-[#FAF8F5] text-[#5F5B54] border border-[#D8C1A3]">
            {hiddenCount} ocultas / borrador
          </span>
        </div>
      </div>

      {/* Nueva función: Subir imágenes (simple y visual con vista previa) */}
      <form
        onSubmit={handleQuickSave}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingUpload(true);
        }}
        onDragLeave={() => setIsDraggingUpload(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingUpload(false);
          const file = e.dataTransfer.files?.[0];
          void handleQuickFileSelected(file);
        }}
        className={`bg-[#FFFFFF] border p-6 space-y-5 transition-colors ${
          isDraggingUpload ? 'border-[#0B4D5C] bg-[#FAF8F5]' : 'border-[#D8C1A3]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#C4512E]">
              Subir imágenes
            </p>
            <h2 className="font-serif text-2xl text-[#1A1A1A] mt-0.5">
              Agregar imagen al probador virtual
            </h2>
            <p className="text-[12.5px] text-[#4F4438] mt-1">
              Sube archivos PNG, JPG, JPEG o WEBP (máx. 8 MB). Los PNG conservan su transparencia original.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] hover:opacity-90 cursor-pointer shrink-0">
            <Upload className="w-4 h-4" />
            Subir imagen
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void handleQuickFileSelected(file);
              }}
            />
          </label>
        </div>

        {quickError && (
          <div className="px-4 py-2.5 bg-[#F8ECE8] border border-[#E2C2B8] text-[#C4512E] text-[12.5px]">
            {quickError}
          </div>
        )}

        {!quickUpload ? (
          <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-[#D8C1A3] bg-[#FAF8F5]/60 py-10 px-4 text-center cursor-pointer hover:border-[#0B4D5C] transition-colors">
            <ImagePlus className="w-7 h-7 text-[#C4512E]" />
            <span className="text-[13px] text-[#1A1A1A] font-medium">
              Haz clic aquí para elegir una imagen desde tu computador
            </span>
            <span className="text-[11.5px] text-[#4F4438]">
              O arrástrala y suéltala en este recuadro · PNG transparente, JPG, JPEG, WEBP
            </span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void handleQuickFileSelected(file);
              }}
            />
          </label>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 pt-2 items-start">
            <div className="space-y-2">
              <div className={`aspect-square border border-[#D8C1A3] p-3 flex items-center justify-center ${CHECKER_BG_CLASS}`}>
                <img
                  src={quickUpload.dataUrl}
                  alt="Vista previa antes de guardar"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
              <p className="text-[11px] font-mono text-[#4F4438] truncate" title={quickUpload.fileName}>
                {quickUpload.fileName}
              </p>
              <label className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 border border-[#D8C1A3] text-[11px] uppercase tracking-[0.08em] text-[#1A1A1A] hover:border-[#0B4D5C] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Cambiar archivo
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handleQuickFileSelected(file);
                  }}
                />
              </label>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#4F4438] mb-1.5">
                  Nombre de la imagen *
                </label>
                <input
                  required
                  value={quickUpload.name}
                  onChange={(e) => setQuickUpload((prev) => (prev ? { ...prev, name: e.target.value } : null))}
                  placeholder="Ej. Flor Caribeña, Logo Dorado..."
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px] text-[#1A1A1A] focus:outline-none focus:border-[#0B4D5C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#4F4438] mb-1">
                    Colección (opcional)
                  </label>
                  <select
                    value={quickUpload.collectionId}
                    onChange={(e) => setQuickUpload((prev) => (prev ? { ...prev, collectionId: e.target.value } : null))}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
                  >
                    <option value="">Sin colección asignada</option>
                    {data.collections.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-[0.1em] text-[#4F4438] mb-1">
                    Descripción breve (opcional)
                  </label>
                  <input
                    value={quickUpload.description}
                    onChange={(e) => setQuickUpload((prev) => (prev ? { ...prev, description: e.target.value } : null))}
                    placeholder="Ej. Inspirada en Cartagena"
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px] text-[#1A1A1A]"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="flex items-start gap-2.5 text-[13px] text-[#1A1A1A] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={quickUpload.showInCollections}
                    onChange={(e) =>
                      setQuickUpload((prev) => (prev ? { ...prev, showInCollections: e.target.checked } : null))
                    }
                    className="mt-1"
                  />
                  <span>
                    <strong>Mostrar en Colecciones de autor</strong>
                    <span className="block text-[11.5px] text-[#4F4438]">
                      Visible en la galería pública de ilustraciones de la tienda.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-[13px] text-[#1A1A1A] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={quickUpload.publishToTryOn}
                    onChange={(e) =>
                      setQuickUpload((prev) => (prev ? { ...prev, publishToTryOn: e.target.checked } : null))
                    }
                    className="mt-1"
                  />
                  <span>
                    <strong>Publicar en el probador virtual</strong>
                    <span className="block text-[11.5px] text-[#4F4438]">
                      Al guardar, los clientes podrán seleccionar este diseño inmediatamente en el probador.
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="submit"
                  disabled={quickSaving}
                  className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer"
                >
                  {quickSaving ? 'Guardando...' : 'Guardar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickUpload(null);
                    setQuickError(null);
                  }}
                  className="px-5 py-2.5 border border-[#D8C1A3] text-[#1A1A1A] text-[12px] uppercase tracking-[0.12em] hover:border-[#0B4D5C] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </form>

      {/* Formulario editorial completo existente (conservado intacto) */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3]">
        <button
          type="button"
          onClick={() => setShowFullForm((v) => !v)}
          className="w-full px-6 py-3.5 flex items-center justify-between text-left text-[12px] uppercase tracking-[0.1em] text-[#5F5B54] hover:text-[#0B4D5C] cursor-pointer"
        >
          <span>{showFullForm ? 'Ocultar formulario completo de obra' : 'Formulario completo de obra (categoría, colección y nota editorial)'}</span>
          <span className="font-mono text-[11px]">{showFullForm ? '−' : '+'}</span>
        </button>
        {showFullForm && (
          <form onSubmit={handleCreate} className="p-6 pt-2 border-t border-[#D8C1A3] grid grid-cols-1 md:grid-cols-3 gap-4">
            <input required value={form.title} onChange={(e) => setForm((d) => ({ ...d, title: e.target.value }))} placeholder="Título de la obra *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
            <input value={form.category} onChange={(e) => setForm((d) => ({ ...d, category: e.target.value }))} placeholder="Categoría" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
            <select value={form.collectionId} onChange={(e) => setForm((d) => ({ ...d, collectionId: e.target.value }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]">
              <option value="">Sin colección asignada</option>
              {data.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input value={form.authorNote} onChange={(e) => setForm((d) => ({ ...d, authorNote: e.target.value }))} placeholder="Nota editorial / historia del diseño" className="md:col-span-3 bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
            <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#D8C1A3] text-[12px]">
              <div className="flex flex-wrap items-center gap-4">
                <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const u = await readFileAsDataUrl(f); setForm((d) => ({ ...d, imageDataUrl: u })); } }} />
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={form.featured} onChange={(e) => setForm((d) => ({ ...d, featured: e.target.checked }))} /> Destacado
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={form.isNew} onChange={(e) => setForm((d) => ({ ...d, isNew: e.target.checked }))} /> Nuevo
                </label>
              </div>
              <button type="submit" className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
                Subir obra privada
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filtros y guía de organización de galería */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-[11.5px]">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3.5 py-1.5 border cursor-pointer ${
              filterMode === 'all' ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] text-[#1A1A1A] border-[#D8C1A3]'
            }`}
          >
            Todas ({orderedDesigns.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('published')}
            className={`px-3.5 py-1.5 border cursor-pointer ${
              filterMode === 'published' ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] text-[#1A1A1A] border-[#D8C1A3]'
            }`}
          >
            Publicadas ({publishedCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('hidden')}
            className={`px-3.5 py-1.5 border cursor-pointer ${
              filterMode === 'hidden' ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] text-[#1A1A1A] border-[#D8C1A3]'
            }`}
          >
            Ocultas ({hiddenCount})
          </button>
        </div>
        <p className="text-[11.5px] text-[#4F4438]">
          Arrastra las tarjetas o usa las flechas para organizar el orden de la galería.
        </p>
      </div>

      {/* Galería visual */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {filteredDesigns.map((d) => {
          const isPublished = isDesignPublishedInTryOn(d);
          const fullIdx = orderedDesigns.findIndex((x) => x.id === d.id);
          return (
            <div
              key={d.id}
              draggable={filterMode === 'all'}
              onDragStart={() => setDragDesignId(d.id)}
              onDragOver={(e) => {
                if (filterMode === 'all') e.preventDefault();
              }}
              onDrop={() => {
                if (filterMode === 'all') void handleDropReorder(d.id);
              }}
              onDragEnd={() => setDragDesignId(null)}
              className={`bg-[#FFFFFF] border p-4 flex flex-col justify-between gap-3 transition-opacity ${
                dragDesignId === d.id ? 'opacity-40 border-[#0B4D5C]' : 'border-[#D8C1A3]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono uppercase tracking-[0.06em] border ${
                      isPublished
                        ? 'bg-[#E7F0E8] text-[#214B29] border-[#C6DBC9]'
                        : d.active
                        ? 'bg-[#FBF3E2] text-[#7A5416] border-[#E7D3A6]'
                        : 'bg-[#EFECE6] text-[#4F4438] border-[#D8C1A3]'
                    }`}
                  >
                    {isPublished ? 'Publicado' : d.active ? 'Sin publicar' : 'Oculto'}
                  </span>
                  {filterMode === 'all' && (
                    <div className="flex items-center gap-0.5 text-[#4F4438]">
                      <button
                        type="button"
                        disabled={fullIdx <= 0}
                        onClick={() => void handleMoveOrder(d.id, -1)}
                        className="p-1 hover:text-[#0B4D5C] disabled:opacity-25 cursor-pointer"
                        title="Mover antes"
                        aria-label="Mover antes"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={fullIdx >= orderedDesigns.length - 1}
                        onClick={() => void handleMoveOrder(d.id, 1)}
                        className="p-1 hover:text-[#0B4D5C] disabled:opacity-25 cursor-pointer"
                        title="Mover después"
                        aria-label="Mover después"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <GripVertical className="w-3.5 h-3.5 opacity-60 cursor-grab" aria-hidden="true" />
                    </div>
                  )}
                </div>

                <div className={`aspect-[5/6] p-3 border border-[#D8C1A3] flex items-center justify-center ${d.previewImageUrl ? CHECKER_BG_CLASS : 'bg-[#FAF8F5]'}`}>
                  <AuthorArtworkSvg artworkKey={d.artworkKey} previewImageUrl={d.previewImageUrl} title={d.title} watermarked />
                </div>
              </div>

              <div>
                <p className="text-[10.5px] font-mono text-[#4F4438] truncate">
                  {data.collections.find((c) => c.id === d.collectionId)?.name || d.category}
                </p>
                <p className="font-medium text-[#1A1A1A] text-[14px] truncate" title={d.title}>{d.title}</p>
                <div className="flex flex-wrap gap-2 pt-1.5 text-[10px] font-mono uppercase">
                  <span className={`px-1.5 py-0.5 border ${d.showInCollections ? 'bg-[#E7F0E8] text-[#214B29] border-[#C6DBC9]' : 'bg-[#FAF8F5] text-[#4F4438] border-[#D8C1A3]'}`}>
                    {d.showInCollections ? 'En Colecciones' : 'Solo galería'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 pt-2 text-[10.5px]">
                  <button type="button" onClick={() => void handleToggleFlag(d, 'active')} className="underline cursor-pointer">
                    {d.active ? 'Activo' : 'Inactivo'}
                  </button>
                  <button type="button" onClick={() => void handleToggleShowInCollections(d)} className="underline cursor-pointer">
                    {d.showInCollections ? 'Quitar de colecciones' : 'Mostrar en colecciones'}
                  </button>
                  <button type="button" onClick={() => void handleToggleFlag(d, 'featured')} className="underline cursor-pointer">
                    {d.featured ? '★ Destacado' : 'Destacar'}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(d)}
                    className="py-1.5 border border-[#D8C1A3] text-[11px] uppercase tracking-[0.06em] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePickReplaceImage(d)}
                    className="py-1.5 border border-[#D8C1A3] text-[11px] uppercase tracking-[0.06em] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" /> Cambiar
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleTogglePublishTryOn(d)}
                  className={`w-full py-1.5 text-[11px] uppercase tracking-[0.06em] border flex items-center justify-center gap-1.5 cursor-pointer ${
                    isPublished
                      ? 'border-[#D8C1A3] bg-[#FAF8F5] text-[#5F5B54] hover:border-[#0B4D5C]'
                      : 'border-[#0B4D5C] bg-[#0B4D5C] text-[#F6E8D4] hover:opacity-90'
                  }`}
                >
                  {isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {isPublished ? 'Ocultar del probador' : 'Publicar en probador'}
                </button>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void handleDownloadMaster(d)} className="flex-1 py-1.5 border border-[#D8C1A3] text-[11px] uppercase tracking-[0.06em] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> Original
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(d)}
                    className="px-2.5 border border-[#D8C1A3] text-[#C4512E] hover:border-[#C4512E] cursor-pointer"
                    aria-label="Eliminar diseño"
                    title="Eliminar imagen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredDesigns.length === 0 && (
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] py-12 px-6 text-center text-[13px] text-[#4F4438]">
          No hay imágenes en esta vista.
        </div>
      )}

      {/* Modal: Editar imagen (nombre, foto y publicación) */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEdit} className="bg-[#FFFFFF] border border-[#0B4D5C] w-full max-w-lg p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#D8C1A3] pb-3">
              <div>
                <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#C4512E]">Editar diseño</p>
                <h3 className="font-serif text-2xl text-[#1A1A1A]">{editing.design.title}</h3>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer" aria-label="Cerrar">
                <X className="w-5 h-5" />
              </button>
            </div>

            {editing.error && (
              <div className="px-3.5 py-2 bg-[#F8ECE8] border border-[#E2C2B8] text-[#C4512E] text-[12px]">
                {editing.error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-4 items-start">
              <div className="space-y-2">
                <div className={`aspect-square border border-[#D8C1A3] p-2 flex items-center justify-center ${CHECKER_BG_CLASS}`}>
                  {editing.newImageDataUrl ? (
                    <img src={editing.newImageDataUrl} alt="Nueva vista previa" className="max-w-full max-h-full object-contain" />
                  ) : (
                    <AuthorArtworkSvg artworkKey={editing.design.artworkKey} previewImageUrl={editing.design.previewImageUrl} title={editing.title} />
                  )}
                </div>
                <label className="w-full inline-flex items-center justify-center gap-1 py-1.5 border border-[#D8C1A3] text-[10.5px] uppercase tracking-[0.06em] hover:border-[#0B4D5C] cursor-pointer">
                  <Upload className="w-3 h-3" /> Reemplazar
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const err = validateDesignImageFile(file);
                      if (err) {
                        setEditing((prev) => (prev ? { ...prev, error: err } : null));
                        return;
                      }
                      const dataUrl = await readFileAsDataUrl(file);
                      setEditing((prev) => (prev ? { ...prev, newImageDataUrl: dataUrl, newImageName: file.name, error: null } : null));
                    }}
                  />
                </label>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] mb-1">
                    Nombre *
                  </label>
                  <input
                    required
                    value={editing.title}
                    onChange={(e) => setEditing((prev) => (prev ? { ...prev, title: e.target.value } : null))}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] mb-1">
                    Colección
                  </label>
                  <select
                    value={editing.collectionId}
                    onChange={(e) => setEditing((prev) => (prev ? { ...prev, collectionId: e.target.value } : null))}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
                  >
                    <option value="">Sin colección asignada</option>
                    {data.collections.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-[0.08em] text-[#4F4438] mb-1">
                    Descripción (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={editing.description}
                    onChange={(e) => setEditing((prev) => (prev ? { ...prev, description: e.target.value } : null))}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
                  />
                </div>
                {editing.newImageName && (
                  <p className="text-[11px] text-[#214B29] font-mono">
                    Nueva imagen lista: {editing.newImageName}
                  </p>
                )}
                <label className="flex items-start gap-2 text-[12.5px] text-[#1A1A1A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.showInCollections}
                    onChange={(e) => setEditing((prev) => (prev ? { ...prev, showInCollections: e.target.checked } : null))}
                    className="mt-0.5"
                  />
                  <span>Mostrar en Colecciones de autor (página pública)</span>
                </label>
                <label className="flex items-start gap-2 text-[12.5px] text-[#1A1A1A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.publishToTryOn}
                    onChange={(e) => setEditing((prev) => (prev ? { ...prev, publishToTryOn: e.target.checked } : null))}
                    className="mt-0.5"
                  />
                  <span>Publicado y visible en el probador virtual</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#D8C1A3]">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
                Cancelar
              </button>
              <button type="submit" disabled={editing.saving} className="px-5 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.08em] disabled:opacity-50 cursor-pointer">
                {editing.saving ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Vista previa antes de reemplazar imagen */}
      {pendingReplace && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#C4512E]">Vista previa</p>
                <h3 className="font-serif text-xl text-[#1A1A1A]">Reemplazar "{pendingReplace.design.title}"</h3>
              </div>
              <button type="button" onClick={() => setPendingReplace(null)} className="p-1 text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer" aria-label="Cerrar">
                <X className="w-5 h-5" />
              </button>
            </div>
            {pendingReplace.error && (
              <div className="px-3 py-2 bg-[#F8ECE8] border border-[#E2C2B8] text-[#C4512E] text-[12px]">
                {pendingReplace.error}
              </div>
            )}
            <div className={`aspect-square max-h-64 mx-auto border border-[#D8C1A3] p-3 flex items-center justify-center ${CHECKER_BG_CLASS}`}>
              <img src={pendingReplace.dataUrl} alt="Vista previa" className="max-w-full max-h-full object-contain" />
            </div>
            <p className="text-[11px] font-mono text-[#4F4438] text-center truncate">{pendingReplace.fileName}</p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#D8C1A3]">
              <button type="button" onClick={() => setPendingReplace(null)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
                Cancelar
              </button>
              <button type="button" disabled={pendingReplace.saving} onClick={() => void handleConfirmReplace()} className="px-5 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.08em] disabled:opacity-50 cursor-pointer">
                {pendingReplace.saving ? 'Guardando...' : 'Guardar nueva imagen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmación antes de eliminar */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] w-full max-w-sm p-6 space-y-4 shadow-xl">
            <h3 className="font-serif text-xl text-[#1A1A1A]">¿Eliminar "{confirmDelete.title}"?</h3>
            <p className="text-[13px] text-[#5F5B54]">
              Esta imagen se quitará de la galería y dejará de aparecer en el probador virtual.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="px-4 py-2 border border-[#D8C1A3] text-[12px] uppercase tracking-[0.08em] cursor-pointer">
                Cancelar
              </button>
              <button type="button" disabled={deleting} onClick={() => void handleConfirmDelete()} className="px-4 py-2 bg-[#C4512E] text-[#F6E8D4] text-[12px] uppercase tracking-[0.08em] disabled:opacity-50 cursor-pointer">
                {deleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ALLOWED_MODEL_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_MODEL_IMAGE_BYTES = 8 * 1024 * 1024;

function isValidModelImageFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const extOk =
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp');
  if (!ALLOWED_MODEL_IMAGE_TYPES.includes(file.type.toLowerCase()) && !extOk) {
    return 'Formato no permitido. Selecciona una imagen JPG, JPEG, PNG o WEBP.';
  }
  if (file.size > MAX_MODEL_IMAGE_BYTES) {
    return 'La imagen supera el tamaño máximo permitido de 8 MB.';
  }
  return null;
}

export const ModelsTab: React.FC<CatalogTabProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const [form, setForm] = useState({
    name: '',
    code: '',
    gender: 'femenino' as 'masculino' | 'femenino' | 'unisex',
    line: 'natural' as ModelLine,
    bodyType: 'media' as ModelBodyType,
    skinTone: 'medio' as ModelSkinTone,
    hairStyle: '',
    heightLabel: '',
    location: 'Cartagena, CO',
    imageDataUrl: '',
    backDataUrl: '',
  });
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{
    model: ModelReference;
    dataUrl: string;
    filename: string;
    saving: boolean;
    error: string | null;
  } | null>(null);
  const [confirmRemoveModelId, setConfirmRemoveModelId] = useState<string | null>(null);

  const handlePickFormFile = async (
    field: 'imageDataUrl' | 'backDataUrl',
    input: HTMLInputElement
  ) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const err = isValidModelImageFile(file);
    if (err) {
      setUploadError(err);
      onNotify(err);
      return;
    }
    try {
      setUploadError(null);
      const dataUrl = await readFileAsDataUrl(file);
      setForm((m) => ({ ...m, [field]: dataUrl }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo leer la fotografía.';
      setUploadError(msg);
      onNotify(msg);
    }
  };

  const handlePickCardPhoto = (model: ModelReference) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const err = isValidModelImageFile(file);
      if (err) {
        onNotify(err);
        return;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setPendingPhoto({ model, dataUrl, filename: file.name, saving: false, error: null });
      } catch (e) {
        onNotify(e instanceof Error ? e.message : 'No se pudo leer la fotografía seleccionada.');
      }
    };
    input.click();
  };

  const handleConfirmCardUpload = async () => {
    if (!pendingPhoto) return;
    setPendingPhoto((p) => (p ? { ...p, saving: true, error: null } : null));
    try {
      await apiRequest(`/api/admin/models/${pendingPhoto.model.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ imageDataUrl: pendingPhoto.dataUrl }),
      });
      const updatedName = pendingPhoto.model.name;
      setPendingPhoto(null);
      await onReload();
      onStoreChanged();
      onNotify(`Fotografía guardada permanentemente para ${updatedName}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar la fotografía.';
      setPendingPhoto((p) => (p ? { ...p, saving: false, error: `${msg} Se conservó la fotografía anterior.` } : null));
      onNotify(`${msg} Se conservó la fotografía anterior.`);
    }
  };

  const handleRemoveCardPhoto = async (m: ModelReference) => {
    try {
      await apiRequest(`/api/admin/models/${m.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ removeImage: true }),
      });
      setConfirmRemoveModelId(null);
      await onReload();
      onStoreChanged();
      onNotify(`Fotografía eliminada del registro ${m.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar la fotografía. Se conservó la anterior.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.imageDataUrl) {
      const msg = 'Selecciona una fotografía frontal (JPG, JPEG, PNG o WEBP) para el modelo.';
      setUploadError(msg);
      onNotify(msg);
      return;
    }
    try {
      setUploadError(null);
      await apiRequest('/api/admin/models', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify(form),
      });
      setForm({ name: '', code: '', gender: 'femenino', line: 'natural', bodyType: 'media', skinTone: 'medio', hairStyle: '', heightLabel: '', location: 'Cartagena, CO', imageDataUrl: '', backDataUrl: '' });
      await onReload();
      onStoreChanged();
      onNotify('Modelo agregado a la galería central de YES Virtual Fitting.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error creando modelo.';
      setUploadError(msg);
      onNotify(msg);
    }
  };

  const toggleActive = async (m: ModelReference) => {
    await apiRequest(`/api/admin/models/${m.id}`, {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ active: !m.active }),
    });
    await onReload();
    onStoreChanged();
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Modelos virtuales ({data.models.length})</h1>
      </div>

      <form onSubmit={handleCreate} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
        <input required value={form.name} onChange={(e) => setForm((m) => ({ ...m, name: e.target.value }))} placeholder="Nombre *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={form.code} onChange={(e) => setForm((m) => ({ ...m, code: e.target.value }))} placeholder="ID / Código (ej: YES-M3)" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <select value={form.gender} onChange={(e) => setForm((m) => ({ ...m, gender: e.target.value as 'masculino' | 'femenino' | 'unisex' }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
          <option value="femenino">Femenino</option>
          <option value="masculino">Masculino</option>
          <option value="unisex">Unisex</option>
        </select>
        <select value={form.line} onChange={(e) => setForm((m) => ({ ...m, line: e.target.value as ModelLine }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
          <option value="editorial">Línea Editorial</option>
          <option value="natural">Línea Natural y Diversa</option>
        </select>
        <select value={form.bodyType} onChange={(e) => setForm((m) => ({ ...m, bodyType: e.target.value as ModelBodyType }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
          <option value="delgada">Complexión delgada</option>
          <option value="atletica">Complexión atlética</option>
          <option value="media">Complexión media</option>
          <option value="curvy">Complexión curvy</option>
        </select>
        <select value={form.skinTone} onChange={(e) => setForm((m) => ({ ...m, skinTone: e.target.value as ModelSkinTone }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
          <option value="claro">Tono claro</option>
          <option value="medio">Tono medio</option>
          <option value="oliva">Tono oliva</option>
          <option value="moreno">Tono moreno</option>
          <option value="oscuro">Tono oscuro</option>
        </select>
        <input value={form.hairStyle} onChange={(e) => setForm((m) => ({ ...m, hairStyle: e.target.value }))} placeholder="Estilo cabello" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={form.heightLabel} onChange={(e) => setForm((m) => ({ ...m, heightLabel: e.target.value }))} placeholder="Estatura (ej: 1.72 m)" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />

        <div className="md:col-span-4 space-y-3 pt-3 border-t border-[#D8C1A3]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="px-4 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11px] font-mono uppercase tracking-[0.1em] cursor-pointer hover:bg-[#083A45] inline-flex items-center gap-2">
                Subir imagen del modelo
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handlePickFormFile('imageDataUrl', e.currentTarget)}
                />
              </label>
              <label className="px-4 py-2.5 border border-[#D8C1A3] bg-[#FAF8F5] text-[#1A1A1A] text-[11px] font-mono uppercase tracking-[0.08em] cursor-pointer hover:border-[#0B4D5C] inline-flex items-center gap-2">
                Espalda (opcional)
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handlePickFormFile('backDataUrl', e.currentTarget)}
                />
              </label>
              <span className="text-[11px] text-[#4F4438]">JPG, JPEG, PNG o WEBP (máx. 8 MB)</span>
            </div>
            <button type="submit" className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
              Agregar modelo
            </button>
          </div>

          {uploadError && (
            <p className="p-2.5 bg-[#FBF3ED] border border-[#C99B79] text-[12px] text-[#7A2D16]">
              {uploadError}
            </p>
          )}

          {(form.imageDataUrl || form.backDataUrl) && (
            <div className="flex flex-wrap gap-4 pt-1">
              {form.imageDataUrl && (
                <div className="border border-[#D8C1A3] bg-white p-2 flex items-center gap-3">
                  <img src={form.imageDataUrl} alt="Vista previa frontal" className="w-16 h-20 object-cover object-top border border-[#D8C1A3]" />
                  <div className="space-y-1 text-[11.5px]">
                    <p className="font-medium text-[#1A1A1A]">Vista previa frontal</p>
                    <button
                      type="button"
                      onClick={() => setForm((m) => ({ ...m, imageDataUrl: '' }))}
                      className="text-[#C4512E] underline cursor-pointer"
                    >
                      Cancelar foto
                    </button>
                  </div>
                </div>
              )}
              {form.backDataUrl && (
                <div className="border border-[#D8C1A3] bg-white p-2 flex items-center gap-3">
                  <img src={form.backDataUrl} alt="Vista previa espalda" className="w-16 h-20 object-cover object-top border border-[#D8C1A3]" />
                  <div className="space-y-1 text-[11.5px]">
                    <p className="font-medium text-[#1A1A1A]">Vista previa espalda</p>
                    <button
                      type="button"
                      onClick={() => setForm((m) => ({ ...m, backDataUrl: '' }))}
                      className="text-[#C4512E] underline cursor-pointer"
                    >
                      Cancelar foto
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {data.models.map((m) => (
          <div key={m.id} className="bg-[#FFFFFF] border border-[#D8C1A3] overflow-hidden flex flex-col justify-between">
            <div className="aspect-[3/4] bg-[#F2ECE3] overflow-hidden flex items-center justify-center">
              {m.imageUrl ? (
                <img src={m.imageUrl} alt={m.name} className="w-full h-full object-cover object-top" />
              ) : (
                <p className="text-[12px] font-mono text-[#4F4438] px-4 text-center">
                  Sin fotografía asignada
                </p>
              )}
            </div>
            <div className="p-4 space-y-2.5">
              <div className="flex items-start justify-between">
                <p className="font-medium text-[#1A1A1A]">{m.name}</p>
                <span className="text-[10px] font-mono uppercase text-[#4F4438]">
                  {m.line === 'editorial' ? 'Editorial' : 'Natural'}
                </span>
              </div>
              <p className="text-[12px] text-[#4F4438] capitalize">{m.gender} · {m.bodyType} · Piel {m.skinTone}</p>
              <p className="text-[11px] font-mono text-[#4F4438]">
                Vistas: {(m.supportedViews || ['front']).join(' / ') || 'ninguna'} · {m.active ? 'Disponible' : 'Oculto'}
              </p>

              <button
                type="button"
                onClick={() => handlePickCardPhoto(m)}
                className="w-full py-2 px-3 bg-[#0B4D5C] text-[#F6E8D4] text-[10.5px] font-mono uppercase tracking-[0.1em] hover:bg-[#083A45] cursor-pointer"
              >
                Subir imagen del modelo
              </button>

              {m.imageUrl && (
                confirmRemoveModelId === m.id ? (
                  <div className="flex items-center justify-between gap-2 p-2 bg-[#FBF3ED] border border-[#C99B79] text-[11px]">
                    <span className="text-[#7A2D16]">¿Eliminar esta foto?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveModelId(null)}
                        className="underline cursor-pointer text-[#1A1A1A]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCardPhoto(m)}
                        className="underline font-medium cursor-pointer text-[#C4512E]"
                      >
                        Sí, eliminar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveModelId(m.id)}
                    className="w-full py-1.5 px-3 border border-[#D8C1A3] text-[#C4512E] text-[11px] hover:border-[#C4512E] cursor-pointer"
                  >
                    Eliminar fotografía
                  </button>
                )
              )}

              <div className="flex items-center justify-between pt-2 border-t border-[#D8C1A3]">
                <button type="button" onClick={() => toggleActive(m)} className="text-[12px] underline underline-offset-4 cursor-pointer">
                  {m.active ? 'Desactivar' : 'Activar'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/models/${m.id}`, { method: 'DELETE', useAdminToken: true });
                    await onReload();
                    onStoreChanged();
                  }}
                  className="text-[#C4512E] cursor-pointer"
                  aria-label="Eliminar modelo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {pendingPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/65">
          <div className="w-full max-w-2xl bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
            <div className="border-b border-[#D8C1A3] pb-3">
              <h3 className="font-serif text-2xl text-[#1A1A1A]">
                Confirmar imagen de {pendingPhoto.model.name}
              </h3>
              <p className="text-[12px] text-[#4F4438]">{pendingPhoto.filename}</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-mono uppercase text-[#4F4438]">Fotografía anterior</p>
                <div className="aspect-[3/4] bg-[#F2ECE3] border border-[#D8C1A3] flex items-center justify-center overflow-hidden">
                  {pendingPhoto.model.imageUrl ? (
                    <img src={pendingPhoto.model.imageUrl} alt="Anterior" className="w-full h-full object-cover object-top" />
                  ) : (
                    <span className="text-[11px] text-[#4F4438]">Sin imagen previa</span>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-mono uppercase text-[#1A1A1A]">Nueva fotografía</p>
                <div className="aspect-[3/4] bg-[#F2ECE3] border-2 border-[#0B4D5C] flex items-center justify-center overflow-hidden">
                  <img src={pendingPhoto.dataUrl} alt="Nueva" className="w-full h-full object-cover object-top" />
                </div>
              </div>
            </div>
            {pendingPhoto.error && (
              <p className="p-3 bg-[#FBF3ED] border border-[#C99B79] text-[12px] text-[#7A2D16]">
                {pendingPhoto.error}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8C1A3]">
              <button
                type="button"
                disabled={pendingPhoto.saving}
                onClick={() => setPendingPhoto(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={pendingPhoto.saving}
                onClick={handleConfirmCardUpload}
                className="px-5 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] cursor-pointer"
              >
                {pendingPhoto.saving ? 'Guardando...' : 'Confirmar y guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
