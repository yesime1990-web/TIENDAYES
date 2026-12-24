import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Plus,
  Send,
  Shirt,
  Trash2,
  Type,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  CustomFontRecord,
  DesignAsset,
  FittingColorItem,
  FittingGarmentItem,
  FittingTypographyConfig,
  ModelReference,
} from '../../../types';
import { apiRequest, getAdminToken, resolveApiUrl } from '../../../lib/api';
import { formatCop } from '../../../lib/format';
import { readFileAsDataUrl } from '../adminTypes';
import { AuthorArtworkSvg } from '../../AuthorArtworks';
import type { FittingManagerState } from './fittingTypes';

type SimpleSection = 'products' | 'colors' | 'models' | 'designs' | 'fonts';

interface SimpleFittingManagerProps {
  state: FittingManagerState;
  isOwner?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onRequestPublish: () => void;
  busyPublish: boolean;
}

const SECTIONS: Array<{ id: SimpleSection; label: string; icon: React.ReactNode }> = [
  { id: 'products', label: 'Productos', icon: <Shirt className="w-4 h-4" /> },
  { id: 'colors', label: 'Colores', icon: <Layers className="w-4 h-4" /> },
  { id: 'models', label: 'Modelos', icon: <Users className="w-4 h-4" /> },
  { id: 'designs', label: 'Diseños', icon: <ImageIcon className="w-4 h-4" /> },
  { id: 'fonts', label: 'Tipografías', icon: <Type className="w-4 h-4" /> },
];

/**
 * Automatically derives a representative HEX color from an uploaded color photo
 * so the store owner never has to type technical color codes.
 */
function extractAverageHexFromDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve('#8A765F');
        ctx.drawImage(img, 0, 0, size, size);
        // Sample center area to avoid white borders
        const start = Math.floor(size * 0.25);
        const span = Math.floor(size * 0.5);
        const data = ctx.getImageData(start, start, span, span).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 120) continue;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count++;
        }
        if (count === 0) return resolve('#8A765F');
        const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        resolve(`#${toHex(r / count)}${toHex(g / count)}${toHex(b / count)}`.toUpperCase());
      } catch {
        resolve('#8A765F');
      }
    };
    img.onerror = () => resolve('#8A765F');
    img.src = dataUrl;
  });
}

function StatusBadge({
  draftActive,
  isLive,
}: {
  draftActive: boolean;
  isLive: boolean;
}) {
  if (draftActive && isLive) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#EDF2EC] border border-[#4B5046]/40 text-[#2E3A2D]">
        <Check className="w-3 h-3" />
        Publicado
      </span>
    );
  }
  if (draftActive && !isLive) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#FBF6EB] border border-[#C9A86A] text-[#6B4E16]">
        Pendiente de publicar
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#FBF3ED] border border-[#C99B79] text-[#7A2D16]">
      <EyeOff className="w-3 h-3" />
      Oculto
    </span>
  );
}

interface DeleteConfirmState {
  title: string;
  description: string;
  onConfirm: () => Promise<void>;
  confirmLabel?: string;
}

interface PhotoPickerProps {
  label: string;
  previewUrl: string;
  accept?: string;
  hint?: string;
  onFilePicked: (file: File, dataUrl: string) => void | Promise<void>;
  onClear?: () => void;
}

const SimplePhotoPicker: React.FC<PhotoPickerProps> = ({
  label,
  previewUrl,
  accept = 'image/png,image/jpeg,image/webp',
  hint = 'JPG, PNG o WEBP desde tu computador o celular',
  onFilePicked,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-2">
      <span className="block text-[13px] font-medium text-[#1A1A1A]">{label}</span>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const dataUrl = await readFileAsDataUrl(f);
          await onFilePicked(f, dataUrl);
          e.target.value = '';
        }}
      />
      {previewUrl ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3 bg-[#FAF8F5] border border-[#D8C1A3]">
          <div className="w-28 h-32 bg-[#FFFFFF] border border-[#D8C1A3] overflow-hidden shrink-0 flex items-center justify-center p-1">
            <img src={previewUrl} alt="Vista previa" className="w-full h-full object-contain" />
          </div>
          <div className="space-y-2">
            <p className="text-[12px] text-[#4B5046] font-medium flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" /> Vista previa lista
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-3.5 py-2 bg-[#FFFFFF] border border-[#0B4D5C] text-[12px] flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Cambiar foto
              </button>
              {onClear && (
                <button
                  type="button"
                  onClick={onClear}
                  className="px-3 py-2 text-[12px] text-[#C4512E] underline cursor-pointer"
                >
                  Quitar
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-8 px-4 border-2 border-dashed border-[#D8C1A3] bg-[#FAF8F5] hover:border-[#0B4D5C] transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
        >
          <Upload className="w-6 h-6 text-[#4F4438]" />
          <span className="text-[13px] font-medium text-[#1A1A1A]">Subir fotografía</span>
          <span className="text-[11.5px] text-[#4F4438]">{hint}</span>
        </button>
      )}
    </div>
  );
};

export const SimpleFittingManager: React.FC<SimpleFittingManagerProps> = ({
  state,
  isOwner = false,
  onRefresh,
  onNotify,
  onRequestPublish,
  busyPublish,
}) => {
  const [section, setSection] = useState<SimpleSection>('products');
  const [busy, setBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<DeleteConfirmState | null>(null);

  // Quick form open/edit state per section
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<FittingGarmentItem | null>(null);
  const [productName, setProductName] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productPhotoDataUrl, setProductPhotoDataUrl] = useState('');
  const [productActive, setProductActive] = useState(true);

  const [showColorForm, setShowColorForm] = useState(false);
  const [editingColor, setEditingColor] = useState<FittingColorItem | null>(null);
  const [colorName, setColorName] = useState('');
  const [colorHex, setColorHex] = useState('#8A765F');
  const [colorPhotoDataUrl, setColorPhotoDataUrl] = useState('');
  const [colorActive, setColorActive] = useState(true);

  const [showModelForm, setShowModelForm] = useState(false);
  const [editingModel, setEditingModel] = useState<ModelReference | null>(null);
  const [modelName, setModelName] = useState('');
  const [modelPhotoDataUrl, setModelPhotoDataUrl] = useState('');
  const [modelActive, setModelActive] = useState(true);

  const [showDesignForm, setShowDesignForm] = useState(false);
  const [editingDesign, setEditingDesign] = useState<DesignAsset | null>(null);
  const [designTitle, setDesignTitle] = useState('');
  const [designPhotoDataUrl, setDesignPhotoDataUrl] = useState('');
  const [designActive, setDesignActive] = useState(true);

  const [showFontForm, setShowFontForm] = useState(false);
  const [fontLabel, setFontLabel] = useState('');
  const [fontDataUrl, setFontDataUrl] = useState('');
  const [fontFileName, setFontFileName] = useState('');
  const [newPhrase, setNewPhrase] = useState('');
  const [phrases, setPhrases] = useState<Array<{ id: string; text: string; active: boolean }>>(
    state.draft.fittingTypography?.presets || []
  );

  // Sync preset phrases when backend state refreshes
  useEffect(() => {
    setPhrases(state.draft.fittingTypography?.presets || []);
  }, [state.draft.fittingTypography]);

  // Safely load uploaded custom fonts so the font cards show their real typeface
  const fonts: CustomFontRecord[] = state.fonts || [];
  useEffect(() => {
    const id = 'simple-fitting-fonts-preview';
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = fonts
      .filter(
        (f) =>
          f.source === 'uploaded' &&
          typeof f.url === 'string' &&
          /^\/api\/fonts\/[a-zA-Z0-9._\-]+$/.test(f.url)
      )
      .map((f) => {
        const format =
          f.format === 'woff2'
            ? 'woff2'
            : f.format === 'woff'
            ? 'woff'
            : f.format === 'otf'
            ? 'opentype'
            : 'truetype';
        const safeFamily = f.family.replace(/[^a-zA-Z0-9\s\-]/g, '');
        return `@font-face { font-family: "${safeFamily}"; src: url("${f.url}") format("${format}"); font-display: swap; }`;
      })
      .join('\n');
  }, [fonts]);

  // Snapshot lookup sets for clear "Publicado" vs "Oculto" badges
  const publishedGarmentIds = useMemo(
    () => new Set(state.published.garments.filter((g) => g.active).map((g) => g.id)),
    [state.published.garments]
  );
  const publishedColorIds = useMemo(
    () => new Set(state.published.colors.filter((c) => c.active).map((c) => c.id)),
    [state.published.colors]
  );
  const publishedModelIds = useMemo(
    () => new Set(state.published.enabledModelIds || []),
    [state.published.enabledModelIds]
  );
  const publishedDesignIds = useMemo(
    () => new Set(state.published.enabledDesignIds || []),
    [state.published.enabledDesignIds]
  );

  // Instant "Cambiar foto" helper for any card
  const triggerQuickPhotoUpload = (
    accept: string,
    onPicked: (file: File, dataUrl: string) => Promise<void>
  ) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const dataUrl = await readFileAsDataUrl(f);
      await onPicked(f, dataUrl);
    };
    input.click();
  };

  // --- SAVE HANDLERS ---
  const resetProductForm = () => {
    setShowProductForm(false);
    setEditingProduct(null);
    setProductName('');
    setProductPrice('');
    setProductPhotoDataUrl('');
    setProductActive(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim()) {
      onNotify('Escribe el nombre del producto.');
      return;
    }
    if (!editingProduct && productActive && !productPhotoDataUrl) {
      onNotify('Sube una fotografía del producto para publicarlo.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: productName.trim(),
        active: productActive,
        ...(productPrice.trim() !== '' ? { priceCop: Number(productPrice) || 0 } : {}),
        ...(productPhotoDataUrl ? { frontImageDataUrl: productPhotoDataUrl } : {}),
      };
      if (editingProduct) {
        await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(editingProduct.id)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Producto "${productName.trim()}" actualizado.`);
      } else {
        await apiRequest('/api/admin/fitting/garments', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify({
            ...payload,
            category: state.draft.garmentCategories[0] || 'Camisetas',
            sizes: ['XS', 'S', 'M', 'L', 'XL'],
            priceCop: Number(productPrice) || 0,
          }),
        });
        onNotify(`Producto "${productName.trim()}" agregado.`);
      }
      resetProductForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el producto.');
    } finally {
      setBusy(false);
    }
  };

  const resetColorForm = () => {
    setShowColorForm(false);
    setEditingColor(null);
    setColorName('');
    setColorHex('#8A765F');
    setColorPhotoDataUrl('');
    setColorActive(true);
  };

  const handleSaveColor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colorName.trim()) {
      onNotify('Escribe el nombre del color.');
      return;
    }
    if (!editingColor && !colorPhotoDataUrl) {
      onNotify('Sube la fotografía correspondiente a este color.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: colorName.trim(),
        hex: colorHex || '#8A765F',
        active: colorActive,
        ...(colorPhotoDataUrl ? { fabricImageDataUrl: colorPhotoDataUrl } : {}),
      };
      if (editingColor) {
        await apiRequest(`/api/admin/fitting/colors/${encodeURIComponent(editingColor.id)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Color "${colorName.trim()}" actualizado.`);
      } else {
        await apiRequest('/api/admin/fitting/colors', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Color "${colorName.trim()}" agregado.`);
      }
      resetColorForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el color.');
    } finally {
      setBusy(false);
    }
  };

  const deleteColorWithForce = async (color: FittingColorItem, force: boolean) => {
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
      setConfirmState({
        title: `El color "${color.name}" está en uso`,
        description: `Actualmente aparece en: ${(json.usedBy || []).join(', ')}. Si confirmas, se quitará de esas prendas y se eliminará.`,
        confirmLabel: 'Sí, quitar y eliminar',
        onConfirm: async () => {
          await deleteColorWithForce(color, true);
        },
      });
      return;
    }
    if (!res.ok) {
      onNotify(json.error || 'No se pudo eliminar el color.');
      return;
    }
    setConfirmState(null);
    await onRefresh();
    onNotify(`Color "${color.name}" eliminado.`);
  };

  const resetModelForm = () => {
    setShowModelForm(false);
    setEditingModel(null);
    setModelName('');
    setModelPhotoDataUrl('');
    setModelActive(true);
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelName.trim()) {
      onNotify('Escribe el nombre del modelo.');
      return;
    }
    if (!editingModel && !modelPhotoDataUrl) {
      onNotify('Sube la fotografía del modelo.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: modelName.trim(),
        active: modelActive,
        ...(modelPhotoDataUrl ? { frontImageDataUrl: modelPhotoDataUrl } : {}),
      };
      if (editingModel) {
        await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(editingModel.id)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Modelo "${modelName.trim()}" actualizado.`);
      } else {
        await apiRequest('/api/admin/fitting/models', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Modelo "${modelName.trim()}" agregado.`);
      }
      resetModelForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el modelo.');
    } finally {
      setBusy(false);
    }
  };

  const resetDesignForm = () => {
    setShowDesignForm(false);
    setEditingDesign(null);
    setDesignTitle('');
    setDesignPhotoDataUrl('');
    setDesignActive(true);
  };

  const handleSaveDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!designTitle.trim()) {
      onNotify('Escribe el nombre del diseño.');
      return;
    }
    if (!editingDesign && !designPhotoDataUrl) {
      onNotify('Sube el archivo de la ilustración (PNG, SVG, JPG o WEBP).');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: designTitle.trim(),
        activeInTryOn: designActive,
        preserveOriginalColors: true,
        ...(designPhotoDataUrl ? { imageDataUrl: designPhotoDataUrl } : {}),
      };
      if (editingDesign) {
        await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(editingDesign.id)}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Diseño "${designTitle.trim()}" actualizado.`);
      } else {
        await apiRequest('/api/admin/fitting/designs', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        onNotify(`Diseño "${designTitle.trim()}" agregado.`);
      }
      resetDesignForm();
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el diseño.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveFont = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fontDataUrl) {
      onNotify('Selecciona el archivo de la fuente (.woff2, .woff, .ttf o .otf).');
      return;
    }
    const cleanLabel = fontLabel.trim() || fontFileName.replace(/\.(woff2|woff|ttf|otf)$/i, '') || 'Nueva Fuente';
    const cleanFamily = cleanLabel.replace(/[^a-zA-Z0-9\s\-]/g, '').trim() || 'YesCustomFont';
    setBusy(true);
    try {
      await apiRequest('/api/admin/fitting/fonts', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          label: cleanLabel,
          family: cleanFamily,
          fontDataUrl,
          originalName: fontFileName || 'font.woff2',
          active: true,
        }),
      });
      setShowFontForm(false);
      setFontLabel('');
      setFontDataUrl('');
      setFontFileName('');
      await onRefresh();
      onNotify(`Tipografía "${cleanLabel}" guardada.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo subir la tipografía.');
    } finally {
      setBusy(false);
    }
  };

  const savePhrases = async (nextPresets: Array<{ id: string; text: string; active: boolean }>) => {
    setBusy(true);
    try {
      const base: FittingTypographyConfig = state.draft.fittingTypography || {
        enabledFontIds: fonts.filter((f) => f.active).map((f) => f.id),
        defaultFontFamily: 'Cormorant Garamond',
        defaultTextSize: 18,
        defaultTextColor: '#0E0E0D',
        defaultTextAlign: 'center',
        allowBold: true,
        allowItalic: true,
        presets: [],
      };
      await apiRequest('/api/admin/fitting/typography', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ ...base, presets: nextPresets }),
      });
      await onRefresh();
      onNotify('Frases guardadas correctamente.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron guardar las frases.');
    } finally {
      setBusy(false);
    }
  };

  const sectionCounts: Record<SimpleSection, { total: number; published: number }> = {
    products: {
      total: state.draft.garments.length,
      published: state.draft.garments.filter((g) => publishedGarmentIds.has(g.id)).length,
    },
    colors: {
      total: state.draft.colors.length,
      published: state.draft.colors.filter((c) => publishedColorIds.has(c.id)).length,
    },
    models: {
      total: state.models.length,
      published: state.models.filter((m) => publishedModelIds.has(m.id)).length,
    },
    designs: {
      total: state.designs.length,
      published: state.designs.filter((d) => publishedDesignIds.has(d.id)).length,
    },
    fonts: {
      total: fonts.length,
      published: fonts.filter((f) => f.active).length,
    },
  };

  return (
    <div className="space-y-6">
      {/* Pending changes friendly reminder bar */}
      {state.hasUnpublishedChanges && (
        <div className="p-4 bg-[#FBF6EB] border border-[#C9A86A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-[#5A4212]">
            Tienes cambios guardados que aún no ven tus clientes. Presiona <strong>Publicar</strong> para mostrarlos en la tienda.
          </p>
          <button
            type="button"
            disabled={busyPublish}
            onClick={onRequestPublish}
            className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {busyPublish ? 'Publicando...' : 'Publicar cambios'}
          </button>
        </div>
      )}

      {/* 5 Clear, Visual, Mobile-Friendly Sections */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {SECTIONS.map((s) => {
          const active = section === s.id;
          const counts = sectionCounts[s.id];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`p-4 border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                active
                  ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                  : 'bg-[#FFFFFF] text-[#1A1A1A] border-[#D8C1A3] hover:border-[#0B4D5C]'
              }`}
            >
              <div className="flex items-center gap-2">
                {s.icon}
                <span className="text-[14px] font-medium">{s.label}</span>
              </div>
              <p className={`text-[11px] font-mono ${active ? 'text-[#C8B8A2]' : 'text-[#4F4438]'}`}>
                {counts.published} publicados · {counts.total - counts.published} ocultos
              </p>
            </button>
          );
        })}
      </div>

      {/* Delete Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 bg-[#1A1A1A]/55 flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#0B4D5C] max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-2xl text-[#1A1A1A]">{confirmState.title}</h3>
            <p className="text-[13px] text-[#4F4438] leading-relaxed">{confirmState.description}</p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await confirmState.onConfirm();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex-1 py-2.5 px-4 bg-[#C4512E] text-[#F6E8D4] text-[12px] uppercase tracking-[0.08em] font-medium cursor-pointer disabled:opacity-50"
              >
                {confirmState.confirmLabel || 'Sí, eliminar'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmState(null)}
                className="flex-1 py-2.5 px-4 border border-[#D8C1A3] bg-[#FFFFFF] text-[#1A1A1A] text-[12px] uppercase tracking-[0.08em] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 1. PRODUCTOS ==================== */}
      {section === 'products' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-[#1A1A1A]">Productos del probador</h2>
              <p className="text-[12.5px] text-[#4F4438]">Agrega prendas con su foto y nombre. Podrás publicarlas u ocultarlas cuando quieras.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetProductForm();
                setShowProductForm(true);
              }}
              className="px-5 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar producto
            </button>
          </div>

          {showProductForm && (
            <form onSubmit={handleSaveProduct} className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl text-[#1A1A1A]">
                  {editingProduct ? 'Editar producto' : 'Nuevo producto'}
                </h3>
                <button type="button" onClick={resetProductForm} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="space-y-1.5">
                  <span className="text-[13px] font-medium text-[#1A1A1A]">
                    Nombre del producto *{editingProduct && !isOwner ? ' (solo propietario)' : ''}
                  </span>
                  <input
                    required
                    disabled={Boolean(editingProduct && !isOwner)}
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Ej: Camiseta Oversize Blanca"
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[13px] font-medium text-[#1A1A1A]">Precio COP (opcional)</span>
                  <input
                    type="number"
                    min={0}
                    value={productPrice}
                    onChange={(e) => setProductPrice(e.target.value)}
                    placeholder="Ej: 145000"
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
                  />
                </label>
              </div>
              <SimplePhotoPicker
                label="Fotografía del producto"
                previewUrl={productPhotoDataUrl || editingProduct?.frontImageUrl || ''}
                onFilePicked={(_f, dataUrl) => setProductPhotoDataUrl(dataUrl)}
                onClear={productPhotoDataUrl ? () => setProductPhotoDataUrl('') : undefined}
              />
              <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={productActive}
                  onChange={(e) => setProductActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B4D5C]"
                />
                Mostrar este producto en el probador (al publicar)
              </label>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Guardando...' : 'Guardar'}
                </button>
                <button type="button" onClick={resetProductForm} className="px-5 py-2.5 border border-[#D8C1A3] text-[12px] uppercase cursor-pointer">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {state.draft.garments.map((g) => {
              const isLive = publishedGarmentIds.has(g.id);
              return (
                <div key={g.id} className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col">
                  <div className="aspect-[3/4] bg-[#FAF8F5] relative overflow-hidden flex items-center justify-center p-2">
                    {g.frontImageUrl ? (
                      <img src={g.frontImageUrl} alt={g.name} className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-[12px] text-[#4F4438]">Sin foto</span>
                    )}
                    <div className="absolute top-2.5 left-2.5">
                      <StatusBadge draftActive={g.active} isLive={isLive} />
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[15px] font-medium text-[#1A1A1A] truncate">{g.name}</p>
                      {g.priceCop > 0 && <p className="text-[12.5px] text-[#4F4438] font-mono mt-0.5">{formatCop(g.priceCop)}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D8C1A3] text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          triggerQuickPhotoUpload('image/png,image/jpeg,image/webp', async (_f, dataUrl) => {
                            try {
                              await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(g.id)}`, {
                                method: 'PUT',
                                useAdminToken: true,
                                body: JSON.stringify({ frontImageDataUrl: dataUrl }),
                              });
                              await onRefresh();
                              onNotify(`Foto actualizada para "${g.name}".`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'No se pudo cambiar la foto.');
                            }
                          })
                        }
                        className="py-2 px-2 bg-[#FAF8F5] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" /> Cambiar foto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProduct(g);
                          setProductName(g.name);
                          setProductPrice(g.priceCop ? String(g.priceCop) : '');
                          setProductPhotoDataUrl('');
                          setProductActive(g.active);
                          setShowProductForm(true);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(g.id)}`, {
                              method: 'PUT',
                              useAdminToken: true,
                              body: JSON.stringify({ active: !g.active }),
                            });
                            await onRefresh();
                            onNotify(g.active ? `"${g.name}" quedó oculto.` : `"${g.name}" listo para publicar.`);
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : 'No se pudo cambiar la visibilidad.');
                          }
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {g.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {g.active ? 'Ocultar' : 'Mostrar'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: `¿Eliminar "${g.name}"?`,
                            description: 'Este producto se quitará del probador virtual.',
                            onConfirm: async () => {
                              await apiRequest(`/api/admin/fitting/garments/${encodeURIComponent(g.id)}`, {
                                method: 'DELETE',
                                useAdminToken: true,
                              });
                              setConfirmState(null);
                              await onRefresh();
                              onNotify(`Producto "${g.name}" eliminado.`);
                            },
                          })
                        }
                        className="py-2 px-2 border border-[#C99B79] text-[#C4512E] hover:bg-[#FBF3ED] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Eliminar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 2. COLORES ==================== */}
      {section === 'colors' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-[#1A1A1A]">Colores</h2>
              <p className="text-[12.5px] text-[#4F4438]">Solo escribe el nombre del color, sube su fotografía y guarda.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetColorForm();
                setShowColorForm(true);
              }}
              className="px-5 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar color
            </button>
          </div>

          {showColorForm && (
            <form onSubmit={handleSaveColor} className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl text-[#1A1A1A]">
                  {editingColor ? 'Editar color' : 'Nuevo color'}
                </h3>
                <button type="button" onClick={resetColorForm} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
              <label className="block space-y-1.5 max-w-md">
                <span className="text-[13px] font-medium text-[#1A1A1A]">
                  Nombre del color *{editingColor && !isOwner ? ' (solo propietario)' : ''}
                </span>
                <input
                  required
                  disabled={Boolean(editingColor && !isOwner)}
                  value={colorName}
                  onChange={(e) => setColorName(e.target.value)}
                  placeholder="Ej: Arena, Negro, Verde Oliva"
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
                />
              </label>
              <SimplePhotoPicker
                label="Fotografía del color o tela *"
                previewUrl={colorPhotoDataUrl || editingColor?.fabricImageUrl || ''}
                onFilePicked={async (_f, dataUrl) => {
                  setColorPhotoDataUrl(dataUrl);
                  const detectedHex = await extractAverageHexFromDataUrl(dataUrl);
                  setColorHex(detectedHex);
                }}
                onClear={colorPhotoDataUrl ? () => setColorPhotoDataUrl('') : undefined}
              />
              <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-[#4F4438]">
                <span className="w-6 h-6 rounded-full border border-[#D8C1A3]" style={{ backgroundColor: colorHex }} />
                <span>Tono detectado automáticamente de tu foto.</span>
                <label className="underline cursor-pointer flex items-center gap-1.5 text-[#1A1A1A]">
                  Ajustar tono
                  <input
                    type="color"
                    value={colorHex}
                    onChange={(e) => setColorHex(e.target.value.toUpperCase())}
                    className="w-6 h-6 cursor-pointer border-0 bg-transparent"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={colorActive}
                  onChange={(e) => setColorActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B4D5C]"
                />
                Mostrar este color en el probador (al publicar)
              </label>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Guardando...' : 'Guardar'}
                </button>
                <button type="button" onClick={resetColorForm} className="px-5 py-2.5 border border-[#D8C1A3] text-[12px] uppercase cursor-pointer">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {state.draft.colors.map((c) => {
              const isLive = publishedColorIds.has(c.id);
              return (
                <div key={c.id} className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col">
                  <div
                    className="aspect-[4/3] relative overflow-hidden flex items-center justify-center border-b border-[#D8C1A3]"
                    style={{ backgroundColor: c.hex }}
                  >
                    {c.fabricImageUrl && (
                      <img src={c.fabricImageUrl} alt={c.name} className="w-full h-full object-cover" />
                    )}
                    <div className="absolute top-2.5 left-2.5">
                      <StatusBadge draftActive={c.active} isLive={isLive} />
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 h-5 rounded-full border border-[#D8C1A3] shrink-0" style={{ backgroundColor: c.hex }} />
                      <p className="text-[15px] font-medium text-[#1A1A1A] truncate">{c.name}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D8C1A3] text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          triggerQuickPhotoUpload('image/png,image/jpeg,image/webp', async (_f, dataUrl) => {
                            try {
                              const detectedHex = await extractAverageHexFromDataUrl(dataUrl);
                              await apiRequest(`/api/admin/fitting/colors/${encodeURIComponent(c.id)}`, {
                                method: 'PUT',
                                useAdminToken: true,
                                body: JSON.stringify({ fabricImageDataUrl: dataUrl, hex: detectedHex }),
                              });
                              await onRefresh();
                              onNotify(`Foto actualizada para "${c.name}".`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'No se pudo cambiar la foto.');
                            }
                          })
                        }
                        className="py-2 px-2 bg-[#FAF8F5] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" /> Cambiar foto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingColor(c);
                          setColorName(c.name);
                          setColorHex(c.hex);
                          setColorPhotoDataUrl('');
                          setColorActive(c.active);
                          setShowColorForm(true);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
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
                          onNotify(c.active ? `Color "${c.name}" ocultado.` : `Color "${c.name}" listo para publicar.`);
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {c.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {c.active ? 'Ocultar' : 'Mostrar'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: `¿Eliminar el color "${c.name}"?`,
                            description: 'Este color se eliminará de tu paleta.',
                            onConfirm: async () => {
                              await deleteColorWithForce(c, false);
                            },
                          })
                        }
                        className="py-2 px-2 border border-[#C99B79] text-[#C4512E] hover:bg-[#FBF3ED] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Eliminar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 3. MODELOS ==================== */}
      {section === 'models' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-[#1A1A1A]">Modelos</h2>
              <p className="text-[12.5px] text-[#4F4438]">Solo sube la fotografía del modelo, escribe su nombre y guarda.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetModelForm();
                setShowModelForm(true);
              }}
              className="px-5 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar modelo
            </button>
          </div>

          {showModelForm && (
            <form onSubmit={handleSaveModel} className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl text-[#1A1A1A]">
                  {editingModel ? 'Editar modelo' : 'Nuevo modelo'}
                </h3>
                <button type="button" onClick={resetModelForm} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
              <label className="block space-y-1.5 max-w-md">
                <span className="text-[13px] font-medium text-[#1A1A1A]">
                  Nombre del modelo *{editingModel && !isOwner ? ' (solo propietario)' : ''}
                </span>
                <input
                  required
                  disabled={Boolean(editingModel && !isOwner)}
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="Ej: Camila, Mateo, Sofía"
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
                />
              </label>
              <SimplePhotoPicker
                label="Fotografía del modelo *"
                previewUrl={modelPhotoDataUrl || editingModel?.imageUrl || ''}
                onFilePicked={(_f, dataUrl) => setModelPhotoDataUrl(dataUrl)}
                onClear={modelPhotoDataUrl ? () => setModelPhotoDataUrl('') : undefined}
              />
              <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={modelActive}
                  onChange={(e) => setModelActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B4D5C]"
                />
                Mostrar este modelo en el probador (al publicar)
              </label>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Guardando...' : 'Guardar'}
                </button>
                <button type="button" onClick={resetModelForm} className="px-5 py-2.5 border border-[#D8C1A3] text-[12px] uppercase cursor-pointer">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {state.models.map((m) => {
              const draftActive = state.draft.enabledModelIds.includes(m.id) && m.active;
              const isLive = publishedModelIds.has(m.id);
              return (
                <div key={m.id} className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col">
                  <div className="aspect-[3/4] bg-[#FAF8F5] relative overflow-hidden">
                    <img src={m.imageUrl} alt={m.name} className="w-full h-full object-cover object-top" />
                    <div className="absolute top-2.5 left-2.5">
                      <StatusBadge draftActive={draftActive} isLive={isLive} />
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <p className="text-[15px] font-medium text-[#1A1A1A] truncate">{m.name}</p>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D8C1A3] text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          triggerQuickPhotoUpload('image/png,image/jpeg,image/webp', async (_f, dataUrl) => {
                            try {
                              await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(m.id)}`, {
                                method: 'PUT',
                                useAdminToken: true,
                                body: JSON.stringify({ frontImageDataUrl: dataUrl }),
                              });
                              await onRefresh();
                              onNotify(`Foto actualizada para "${m.name}".`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'No se pudo cambiar la foto.');
                            }
                          })
                        }
                        className="py-2 px-2 bg-[#FAF8F5] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" /> Cambiar foto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingModel(m);
                          setModelName(m.name);
                          setModelPhotoDataUrl('');
                          setModelActive(draftActive);
                          setShowModelForm(true);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(m.id)}`, {
                            method: 'PUT',
                            useAdminToken: true,
                            body: JSON.stringify({ active: !draftActive }),
                          });
                          await onRefresh();
                          onNotify(draftActive ? `Modelo "${m.name}" ocultado.` : `Modelo "${m.name}" listo para publicar.`);
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {draftActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {draftActive ? 'Ocultar' : 'Mostrar'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: `¿Eliminar a "${m.name}"?`,
                            description: 'Este modelo se quitará del probador virtual.',
                            onConfirm: async () => {
                              await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(m.id)}`, {
                                method: 'DELETE',
                                useAdminToken: true,
                              });
                              setConfirmState(null);
                              await onRefresh();
                              onNotify(`Modelo "${m.name}" eliminado.`);
                            },
                          })
                        }
                        className="py-2 px-2 border border-[#C99B79] text-[#C4512E] hover:bg-[#FBF3ED] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Eliminar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 4. DISEÑOS ==================== */}
      {section === 'designs' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-[#1A1A1A]">Diseños e ilustraciones</h2>
              <p className="text-[12.5px] text-[#4F4438]">Sube tu archivo original (PNG transparente, SVG, JPG o WEBP), ponle nombre y guarda.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetDesignForm();
                setShowDesignForm(true);
              }}
              className="px-5 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar diseño
            </button>
          </div>

          {showDesignForm && (
            <form onSubmit={handleSaveDesign} className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl text-[#1A1A1A]">
                  {editingDesign ? 'Editar diseño' : 'Nuevo diseño'}
                </h3>
                <button type="button" onClick={resetDesignForm} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
              <label className="block space-y-1.5 max-w-md">
                <span className="text-[13px] font-medium text-[#1A1A1A]">
                  Nombre de la ilustración *{editingDesign && !isOwner ? ' (solo propietario)' : ''}
                </span>
                <input
                  required
                  disabled={Boolean(editingDesign && !isOwner)}
                  value={designTitle}
                  onChange={(e) => setDesignTitle(e.target.value)}
                  placeholder="Ej: Flor de loto, Corazón YES"
                  className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
                />
              </label>
              <SimplePhotoPicker
                label="Archivo de la ilustración *"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                hint="PNG transparente, SVG, JPG o WEBP — conserva sus colores originales"
                previewUrl={designPhotoDataUrl || editingDesign?.previewImageUrl || ''}
                onFilePicked={(_f, dataUrl) => setDesignPhotoDataUrl(dataUrl)}
                onClear={designPhotoDataUrl ? () => setDesignPhotoDataUrl('') : undefined}
              />
              <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={designActive}
                  onChange={(e) => setDesignActive(e.target.checked)}
                  className="w-4 h-4 accent-[#0B4D5C]"
                />
                Mostrar este diseño en el probador (al publicar)
              </label>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Guardando...' : 'Guardar'}
                </button>
                <button type="button" onClick={resetDesignForm} className="px-5 py-2.5 border border-[#D8C1A3] text-[12px] uppercase cursor-pointer">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {state.designs.map((d) => {
              const draftActive = state.draft.enabledDesignIds.includes(d.id) && d.activeInTryOn !== false;
              const isLive = publishedDesignIds.has(d.id);
              return (
                <div key={d.id} className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col">
                  <div className="aspect-square bg-[#FAF8F5] relative p-4 flex items-center justify-center border-b border-[#D8C1A3]">
                    <AuthorArtworkSvg
                      artworkKey={d.artworkKey}
                      previewImageUrl={d.previewImageUrl}
                      title={d.title}
                      className="w-full h-full"
                    />
                    <div className="absolute top-2.5 left-2.5">
                      <StatusBadge draftActive={draftActive} isLive={isLive} />
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <p className="text-[15px] font-medium text-[#1A1A1A] truncate">{d.title}</p>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D8C1A3] text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          triggerQuickPhotoUpload('image/png,image/jpeg,image/webp,image/svg+xml', async (_f, dataUrl) => {
                            try {
                              await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(d.id)}`, {
                                method: 'PUT',
                                useAdminToken: true,
                                body: JSON.stringify({ imageDataUrl: dataUrl, preserveOriginalColors: true }),
                              });
                              await onRefresh();
                              onNotify(`Archivo actualizado para "${d.title}".`);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'No se pudo cambiar el archivo.');
                            }
                          })
                        }
                        className="py-2 px-2 bg-[#FAF8F5] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" /> Cambiar foto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDesign(d);
                          setDesignTitle(d.title);
                          setDesignPhotoDataUrl('');
                          setDesignActive(draftActive);
                          setShowDesignForm(true);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(d.id)}`, {
                            method: 'PUT',
                            useAdminToken: true,
                            body: JSON.stringify({ activeInTryOn: !draftActive }),
                          });
                          await onRefresh();
                          onNotify(draftActive ? `Diseño "${d.title}" ocultado.` : `Diseño "${d.title}" listo para publicar.`);
                        }}
                        className="py-2 px-2 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {draftActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {draftActive ? 'Ocultar' : 'Mostrar'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: `¿Eliminar "${d.title}"?`,
                            description: 'Esta ilustración se eliminará del probador virtual.',
                            onConfirm: async () => {
                              await apiRequest(`/api/admin/fitting/designs/${encodeURIComponent(d.id)}`, {
                                method: 'DELETE',
                                useAdminToken: true,
                              });
                              setConfirmState(null);
                              await onRefresh();
                              onNotify(`Diseño "${d.title}" eliminado.`);
                            },
                          })
                        }
                        className="py-2 px-2 border border-[#C99B79] text-[#C4512E] hover:bg-[#FBF3ED] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Eliminar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 5. TIPOGRAFÍAS ==================== */}
      {section === 'fonts' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-[#1A1A1A]">Tipografías</h2>
              <p className="text-[12.5px] text-[#4F4438]">Sube nuevas fuentes y elige cuáles estarán disponibles para tus clientes.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowFontForm((v) => !v)}
              className="px-5 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar tipografía
            </button>
          </div>

          {showFontForm && (
            <form onSubmit={handleSaveFont} className="bg-[#FFFFFF] border border-[#0B4D5C] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl text-[#1A1A1A]">Nueva tipografía</h3>
                <button type="button" onClick={() => setShowFontForm(false)} className="p-1 cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="space-y-1.5">
                  <span className="text-[13px] font-medium text-[#1A1A1A]">Nombre de la fuente *</span>
                  <input
                    required
                    value={fontLabel}
                    onChange={(e) => setFontLabel(e.target.value)}
                    placeholder="Ej: Estilo Editorial"
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[13px] font-medium text-[#1A1A1A]">Archivo (.woff2, .woff, .ttf, .otf) *</span>
                  <input
                    type="file"
                    accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setFontFileName(f.name);
                      setFontDataUrl(await readFileAsDataUrl(f));
                      if (!fontLabel) setFontLabel(f.name.replace(/\.(woff2|woff|ttf|otf)$/i, ''));
                    }}
                    className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[12.5px]"
                  />
                </label>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Guardando...' : 'Guardar'}
                </button>
                <button type="button" onClick={() => setShowFontForm(false)} className="px-5 py-2.5 border border-[#D8C1A3] text-[12px] uppercase cursor-pointer">
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {fonts.map((f) => (
              <div key={f.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-mono text-[#4F4438] truncate">{f.label}</span>
                    <StatusBadge draftActive={f.active} isLive={f.active} />
                  </div>
                  <p
                    className="text-2xl text-[#1A1A1A] truncate"
                    style={{ fontFamily: `"${f.family}", sans-serif` }}
                  >
                    Tu estilo YES
                  </p>
                </div>
                <div className="flex gap-2 pt-3 border-t border-[#D8C1A3] text-[12px]">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/fitting/fonts/${encodeURIComponent(f.id)}`, {
                        method: 'PUT',
                        useAdminToken: true,
                        body: JSON.stringify({ active: !f.active }),
                      });
                      await onRefresh();
                      onNotify(`Tipografía "${f.label}" ${!f.active ? 'publicada' : 'ocultada'}.`);
                    }}
                    className="flex-1 py-2 px-3 bg-[#FFFFFF] border border-[#D8C1A3] hover:border-[#0B4D5C] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {f.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {f.active ? 'Ocultar' : 'Mostrar'}
                  </button>
                  {f.source !== 'builtin' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: `¿Eliminar la tipografía "${f.label}"?`,
                          description: 'Esta fuente se eliminará permanentemente de tu biblioteca.',
                          onConfirm: async () => {
                            await apiRequest(`/api/admin/fitting/fonts/${encodeURIComponent(f.id)}`, {
                              method: 'DELETE',
                              useAdminToken: true,
                            });
                            setConfirmState(null);
                            await onRefresh();
                            onNotify(`Tipografía "${f.label}" eliminada.`);
                          },
                        })
                      }
                      className="py-2 px-3 border border-[#C99B79] text-[#C4512E] hover:bg-[#FBF3ED] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Eliminar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Simple Quick Phrases Box */}
          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-xl text-[#1A1A1A]">Frases rápidas para camisetas</h3>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                value={newPhrase}
                onChange={(e) => setNewPhrase(e.target.value)}
                placeholder="Ej: Arte que te representa"
                className="flex-1 bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[14px]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const text = newPhrase.trim();
                  if (!text) return;
                  const next = [...phrases, { id: `txt-${Date.now()}`, text, active: true }];
                  setPhrases(next);
                  setNewPhrase('');
                  await savePhrases(next);
                }}
                className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> Guardar frase
              </button>
            </div>
            {phrases.length > 0 && (
              <div className="space-y-2">
                {phrases.map((p) => (
                  <div key={p.id} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] flex items-center justify-between gap-3">
                    <span className="text-[13.5px] text-[#1A1A1A]">{p.text}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: '¿Eliminar esta frase?',
                          description: `"${p.text}" dejará de aparecer como opción rápida.`,
                          onConfirm: async () => {
                            const next = phrases.filter((x) => x.id !== p.id);
                            setPhrases(next);
                            setConfirmState(null);
                            await savePhrases(next);
                          },
                        })
                      }
                      className="text-[#C4512E] p-1.5 hover:bg-[#FBF3ED] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
