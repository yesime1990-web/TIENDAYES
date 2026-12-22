import React, { useEffect, useState } from 'react';
import { Eye, RefreshCw, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import type {
  FittingAppearanceConfig,
  FittingGarmentColorConfig,
  FittingModelColorPhoto,
  FittingPrintAlign,
  FittingPrintLocation,
  FittingPrintPlacement,
  IntegrationStatus,
} from '../../../types';
import { apiRequest } from '../../../lib/api';
import { readFileAsDataUrl } from '../adminTypes';
import { VirtualTryOnSection } from '../../VirtualTryOnSection';
import { AuthorArtworkSvg } from '../../AuthorArtworks';
import type { FittingManagerState } from './fittingTypes';

interface ConfigProps {
  state: FittingManagerState;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

// --- SUBMENU 6: ASOCIACIONES Y COMPATIBILIDADES ---
export const FittingAssociationsTab: React.FC<ConfigProps> = ({ state, onRefresh, onNotify }) => {
  const [selectedGarmentId, setSelectedGarmentId] = useState(state.draft.garments[0]?.id || '');
  const garment =
    state.draft.garments.find((g) => g.id === selectedGarmentId) || state.draft.garments[0];

  type EditableModelPhoto = FittingModelColorPhoto & {
    frontImageDataUrl?: string;
    backImageDataUrl?: string;
    clearFrontImage?: boolean;
    clearBackImage?: boolean;
  };
  type EditableColorConfig = Omit<FittingGarmentColorConfig, 'modelPhotos'> & {
    referenceImageDataUrl?: string;
    backReferenceImageDataUrl?: string;
    clearReferenceImage?: boolean;
    clearBackReferenceImage?: boolean;
    modelPhotos?: EditableModelPhoto[];
  };

  const [allowedModelIds, setAllowedModelIds] = useState<string[]>([]);
  const [allowedDesignIds, setAllowedDesignIds] = useState<string[]>([]);
  const [colorConfigs, setColorConfigs] = useState<EditableColorConfig[]>([]);
  const [previewModelId, setPreviewModelId] = useState<string>('');
  const [previewColorId, setPreviewColorId] = useState<string>('');
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!garment) return;
    setAllowedModelIds([...(garment.allowedModelIds || [])]);
    setAllowedDesignIds([...(garment.allowedDesignIds || [])]);
    const nextColors = (garment.colorConfigs || []).map((cc) => ({
      ...cc,
      availableSizes: [...cc.availableSizes],
      modelPhotos: (cc.modelPhotos || []).map((mp) => ({ ...mp })),
    }));
    setColorConfigs(nextColors);
    setPreviewModelId((garment.allowedModelIds || [])[0] || state.models[0]?.id || '');
    setPreviewColorId(nextColors[0]?.colorId || '');
  }, [garment?.id, garment?.updatedAt]);

  if (!garment) {
    return (
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-8 text-[13px] text-[#4F4438]">
        Primero crea al menos una prenda en "Mis prendas" para gestionar sus asociaciones manuales.
      </div>
    );
  }

  const toggleId = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const toggleColor = (colorId: string) => {
    const exists = colorConfigs.find((c) => c.colorId === colorId);
    if (exists) {
      setColorConfigs((prev) => prev.filter((c) => c.colorId !== colorId));
    } else {
      setColorConfigs((prev) => [
        ...prev,
        {
          colorId,
          availableSizes: [...garment.sizes],
          active: true,
        },
      ]);
    }
  };

  const DEFAULT_PLACEMENT: FittingPrintPlacement = {
    location: 'pecho',
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    rotation: 0,
    align: 'center',
  };

  const updateColorPlacement = (colorId: string, patch: Partial<FittingPrintPlacement>) => {
    setColorConfigs((prev) =>
      prev.map((cc) => {
        if (cc.colorId !== colorId) return cc;
        return {
          ...cc,
          printPlacement: {
            ...DEFAULT_PLACEMENT,
            ...(cc.printPlacement || {}),
            ...patch,
          },
        };
      })
    );
  };

  const updateColorConfig = (colorId: string, patch: Partial<EditableColorConfig>) => {
    setColorConfigs((prev) =>
      prev.map((cc) => (cc.colorId === colorId ? { ...cc, ...patch } : cc))
    );
  };

  const updateModelPhoto = (
    colorId: string,
    modelId: string,
    patch: Partial<EditableModelPhoto>
  ) => {
    setColorConfigs((prev) =>
      prev.map((cc) => {
        if (cc.colorId !== colorId) return cc;
        const list = [...(cc.modelPhotos || [])];
        const idx = list.findIndex((x) => x.modelId === modelId);
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...patch };
        } else {
          list.push({ modelId, active: true, ...patch });
        }
        return { ...cc, modelPhotos: list };
      })
    );
  };

  const toggleColorSize = (colorId: string, size: string) => {
    setColorConfigs((prev) =>
      prev.map((cc) => {
        if (cc.colorId !== colorId) return cc;
        const has = cc.availableSizes.includes(size);
        return {
          ...cc,
          availableSizes: has
            ? cc.availableSizes.filter((s) => s !== size)
            : [...cc.availableSizes, size],
        };
      })
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest(`/api/admin/fitting/associations/${encodeURIComponent(garment.id)}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          allowedModelIds,
          allowedDesignIds,
          colorConfigs,
        }),
      });
      await onRefresh();
      onNotify(`Asociaciones guardadas para "${garment.name}" en borrador.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando asociaciones.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 flex flex-wrap items-end justify-between gap-4">
        <label className="text-[12.5px] space-y-1 min-w-[260px]">
          <span className="text-[#4F4438] font-mono uppercase text-[10.5px] tracking-[0.12em]">
            Seleccionar prenda para configurar
          </span>
          <select
            value={garment.id}
            onChange={(e) => setSelectedGarmentId(e.target.value)}
            className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2.5 text-[13px]"
          >
            {state.draft.garments.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.category})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Guardando...' : 'Guardar asociaciones'}
        </button>
      </div>

      {/* Manual Models */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-xl text-[#1A1A1A]">
              Modelos compatibles ({allowedModelIds.length}/{state.models.length})
            </h3>
            <p className="text-[12px] text-[#4F4438]">
              Solo los modelos marcados aparecerán al elegir "{garment.name}".
            </p>
          </div>
          <div className="flex gap-3 text-[11.5px] underline">
            <button type="button" onClick={() => setAllowedModelIds(state.models.map((m) => m.id))} className="cursor-pointer">Marcar todos</button>
            <button type="button" onClick={() => setAllowedModelIds([])} className="cursor-pointer">Limpiar</button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {state.models.map((m) => {
            const checked = allowedModelIds.includes(m.id);
            return (
              <label
                key={m.id}
                className={`border p-2 cursor-pointer transition-colors ${
                  checked ? 'border-[#0B4D5C] bg-[#FAF8F5]' : 'border-[#D8C1A3] opacity-75'
                }`}
              >
                <div className="aspect-[3/4] overflow-hidden mb-2 bg-[#F2ECE3]">
                  <img src={m.imageUrl} alt={m.name} className="w-full h-full object-cover object-top" />
                </div>
                <div className="flex items-center gap-2 text-[12px]">
                  <input type="checkbox" checked={checked} onChange={() => toggleId(allowedModelIds, m.id, setAllowedModelIds)} />
                  <span className="truncate font-medium">{m.name}</span>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Manual Colors + Per-color Sizes + Real Reference Photos */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div>
          <h3 className="font-serif text-xl text-[#1A1A1A]">
            Colores, tallas y fotos de referencia ({colorConfigs.length})
          </h3>
          <p className="text-[12px] text-[#4F4438]">
            Activa únicamente los colores reales de "{garment.name}" y define tallas disponibles o fotos reales por color.
          </p>
        </div>

        <div className="space-y-3">
          {state.draft.colors.map((color) => {
            const cfg = colorConfigs.find((c) => c.colorId === color.id);
            return (
              <div key={color.id} className={`border p-4 space-y-3 ${cfg ? 'border-[#0B4D5C] bg-[#FAF8F5]' : 'border-[#D8C1A3]'}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input type="checkbox" checked={Boolean(cfg)} onChange={() => toggleColor(color.id)} />
                    <span className="w-6 h-6 rounded-full border border-[#D8C1A3]" style={{ backgroundColor: color.hex }} />
                    <span className="font-medium text-[13px]">{color.name}</span>
                    <span className="font-mono text-[11px] text-[#4F4438]">{color.hex}</span>
                  </label>
                  {!color.active && (
                    <span className="text-[10.5px] font-mono text-[#C4512E]">Color global desactivado</span>
                  )}
                </div>

                {cfg && (
                  <div className="space-y-4 pt-3 border-t border-[#D8C1A3] text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer text-[12px]">
                        <input
                          type="checkbox"
                          checked={cfg.active !== false}
                          onChange={(e) => updateColorConfig(color.id, { active: e.target.checked })}
                        />
                        <span>Variante "{color.name}" activa en el probador</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewColorId(color.id);
                          if (allowedModelIds[0] && !allowedModelIds.includes(previewModelId)) {
                            setPreviewModelId(allowedModelIds[0]);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-[11px] underline text-[#1A1A1A] cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Ver en vista previa
                      </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <span className="text-[#4F4438]">Tallas disponibles en {color.name}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {garment.sizes.map((s) => {
                            const on = cfg.availableSizes.includes(s);
                            return (
                              <button
                                key={s}
                                type="button"
                                onClick={() => toggleColorSize(color.id, s)}
                                className={`px-2.5 py-1 border font-mono text-[11px] cursor-pointer ${
                                  on ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] border-[#D8C1A3]'
                                }`}
                              >
                                {s}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Exact Front Photo for this Color */}
                      <div className="space-y-2 bg-[#FFFFFF] border border-[#D8C1A3] p-3">
                        <span className="text-[#1A1A1A] font-medium flex items-center gap-1.5 text-[11.5px]">
                          <Upload className="w-3.5 h-3.5" /> Foto frontal exacta ({color.name})
                        </span>
                        {!cfg.clearReferenceImage && (cfg.referenceImageDataUrl || cfg.referenceImageUrl) ? (
                          <div className="flex items-start gap-2.5">
                            <div className="w-16 h-20 bg-[#F2ECE3] border border-[#D8C1A3] overflow-hidden shrink-0">
                              <img
                                src={cfg.referenceImageDataUrl || cfg.referenceImageUrl}
                                alt={`Frente ${color.name}`}
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="space-y-1.5 text-[11px]">
                              <p className="text-[#4B5046]">
                                {cfg.referenceImageDataUrl ? 'Nueva foto lista para guardar' : 'Foto real asignada'}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <label className="underline cursor-pointer">
                                  Reemplazar
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const url = await readFileAsDataUrl(f);
                                      updateColorConfig(color.id, { referenceImageDataUrl: url, clearReferenceImage: false });
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!window.confirm(`¿Quitar la foto frontal del color "${color.name}"?`)) return;
                                    updateColorConfig(color.id, { referenceImageDataUrl: undefined, clearReferenceImage: true });
                                  }}
                                  className="text-[#C4512E] inline-flex items-center gap-0.5 underline cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" /> Quitar
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <label className="block border border-dashed border-[#B8B1A5] px-3 py-3 text-center text-[11px] text-[#4F4438] hover:border-[#0B4D5C] cursor-pointer">
                            Subir fotografía frontal ({color.name})
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const url = await readFileAsDataUrl(f);
                                updateColorConfig(color.id, { referenceImageDataUrl: url, clearReferenceImage: false });
                              }}
                            />
                          </label>
                        )}
                      </div>

                      {/* Exact Back Photo for this Color */}
                      <div className="space-y-2 bg-[#FFFFFF] border border-[#D8C1A3] p-3">
                        <span className="text-[#1A1A1A] font-medium flex items-center gap-1.5 text-[11.5px]">
                          <Upload className="w-3.5 h-3.5" /> Foto posterior exacta ({color.name})
                        </span>
                        {!cfg.clearBackReferenceImage && (cfg.backReferenceImageDataUrl || cfg.backReferenceImageUrl) ? (
                          <div className="flex items-start gap-2.5">
                            <div className="w-16 h-20 bg-[#F2ECE3] border border-[#D8C1A3] overflow-hidden shrink-0">
                              <img
                                src={cfg.backReferenceImageDataUrl || cfg.backReferenceImageUrl}
                                alt={`Espalda ${color.name}`}
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="space-y-1.5 text-[11px]">
                              <p className="text-[#4B5046]">
                                {cfg.backReferenceImageDataUrl ? 'Nueva foto lista para guardar' : 'Foto trasera asignada'}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <label className="underline cursor-pointer">
                                  Reemplazar
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const url = await readFileAsDataUrl(f);
                                      updateColorConfig(color.id, { backReferenceImageDataUrl: url, clearBackReferenceImage: false });
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!window.confirm(`¿Quitar la foto posterior del color "${color.name}"?`)) return;
                                    updateColorConfig(color.id, { backReferenceImageDataUrl: undefined, clearBackReferenceImage: true });
                                  }}
                                  className="text-[#C4512E] inline-flex items-center gap-0.5 underline cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" /> Quitar
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <label className="block border border-dashed border-[#B8B1A5] px-3 py-3 text-center text-[11px] text-[#4F4438] hover:border-[#0B4D5C] cursor-pointer">
                            Subir fotografía posterior ({color.name})
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const url = await readFileAsDataUrl(f);
                                updateColorConfig(color.id, { backReferenceImageDataUrl: url, clearBackReferenceImage: false });
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    {/* Manual Model + Product + Color Exact Photo Integration */}
                    {allowedModelIds.length > 0 && (
                      <div className="pt-3 border-t border-[#E6E0D6] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono uppercase text-[10px] tracking-[0.12em] text-[#4F4438]">
                            Fotos exactas por modelo en "{color.name}" (sin filtros ni tintes automáticos)
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {state.models
                            .filter((m) => allowedModelIds.includes(m.id))
                            .map((m) => {
                              const mp = (cfg.modelPhotos || []).find((x) => x.modelId === m.id);
                              const frontSrc = mp?.clearFrontImage ? '' : mp?.frontImageDataUrl || mp?.frontImageUrl || '';
                              const backSrc = mp?.clearBackImage ? '' : mp?.backImageDataUrl || mp?.backImageUrl || '';
                              return (
                                <div key={m.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-3 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <img
                                        src={m.imageUrl}
                                        alt={m.name}
                                        className="w-7 h-9 object-cover object-top border border-[#D8C1A3] shrink-0"
                                      />
                                      <span className="text-[12px] font-medium truncate">{m.name}</span>
                                    </div>
                                    <label className="flex items-center gap-1 text-[10.5px] text-[#4F4438] cursor-pointer shrink-0">
                                      <input
                                        type="checkbox"
                                        checked={mp?.active !== false}
                                        onChange={(e) =>
                                          updateModelPhoto(color.id, m.id, { active: e.target.checked })
                                        }
                                      />
                                      Activa
                                    </label>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                                    <div className="space-y-1">
                                      <div className="aspect-[3/4] bg-[#F2ECE3] border border-[#D8C1A3] overflow-hidden flex items-center justify-center text-[#8C877E] text-center p-1">
                                        {frontSrc ? (
                                          <img src={frontSrc} alt={`Frente ${m.name} ${color.name}`} className="w-full h-full object-cover object-top" />
                                        ) : (
                                          'Sin frente'
                                        )}
                                      </div>
                                      <div className="flex items-center justify-between gap-1">
                                        <label className="underline cursor-pointer">
                                          {frontSrc ? 'Cambiar' : 'Subir frente'}
                                          <input
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp"
                                            className="hidden"
                                            onChange={async (e) => {
                                              const f = e.target.files?.[0];
                                              if (!f) return;
                                              const url = await readFileAsDataUrl(f);
                                              updateModelPhoto(color.id, m.id, {
                                                frontImageDataUrl: url,
                                                clearFrontImage: false,
                                                active: true,
                                              });
                                            }}
                                          />
                                        </label>
                                        {frontSrc && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateModelPhoto(color.id, m.id, {
                                                frontImageDataUrl: undefined,
                                                clearFrontImage: true,
                                              })
                                            }
                                            className="text-[#C4512E] underline cursor-pointer"
                                          >
                                            Quitar
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    <div className="space-y-1">
                                      <div className="aspect-[3/4] bg-[#F2ECE3] border border-[#D8C1A3] overflow-hidden flex items-center justify-center text-[#8C877E] text-center p-1">
                                        {backSrc ? (
                                          <img src={backSrc} alt={`Espalda ${m.name} ${color.name}`} className="w-full h-full object-cover object-top" />
                                        ) : (
                                          'Sin espalda'
                                        )}
                                      </div>
                                      <div className="flex items-center justify-between gap-1">
                                        <label className="underline cursor-pointer">
                                          {backSrc ? 'Cambiar' : 'Subir espalda'}
                                          <input
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp"
                                            className="hidden"
                                            onChange={async (e) => {
                                              const f = e.target.files?.[0];
                                              if (!f) return;
                                              const url = await readFileAsDataUrl(f);
                                              updateModelPhoto(color.id, m.id, {
                                                backImageDataUrl: url,
                                                clearBackImage: false,
                                                active: true,
                                              });
                                            }}
                                          />
                                        </label>
                                        {backSrc && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateModelPhoto(color.id, m.id, {
                                                backImageDataUrl: undefined,
                                                clearBackImage: true,
                                              })
                                            }
                                            className="text-[#C4512E] underline cursor-pointer"
                                          >
                                            Quitar
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    <div className="lg:col-span-3 pt-3 border-t border-[#E6E0D6] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono uppercase text-[10px] tracking-[0.12em] text-[#4F4438]">
                          Estampado guardado en {garment.name} · {color.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateColorPlacement(color.id, DEFAULT_PLACEMENT)}
                          className="inline-flex items-center gap-1 text-[10.5px] text-[#4F4438] hover:text-[#0B4D5C] underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restablecer
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <label className="space-y-1">
                          <span className="text-[#4F4438] text-[10.5px]">Ubicación</span>
                          <select
                            value={cfg.printPlacement?.location || 'pecho'}
                            onChange={(e) =>
                              updateColorPlacement(color.id, { location: e.target.value as FittingPrintLocation })
                            }
                            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 text-[11.5px]"
                          >
                            <option value="pecho">Pecho</option>
                            <option value="frontal_grande">Frontal grande</option>
                            <option value="bolsillo">Bolsillo</option>
                            <option value="espalda">Espalda</option>
                            <option value="manga">Manga</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[#4F4438] text-[10.5px]">Alineación</span>
                          <select
                            value={cfg.printPlacement?.align || 'center'}
                            onChange={(e) =>
                              updateColorPlacement(color.id, { align: e.target.value as FittingPrintAlign })
                            }
                            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 text-[11.5px]"
                          >
                            <option value="left">Izquierda</option>
                            <option value="center">Centro</option>
                            <option value="right">Derecha</option>
                          </select>
                        </label>
                        <label className="space-y-1">
                          <span className="text-[#4F4438] text-[10.5px]">
                            Tamaño ({Math.round((cfg.printPlacement?.scale ?? 1) * 100)}%)
                          </span>
                          <input
                            type="number"
                            min={0.35}
                            max={1.5}
                            step={0.05}
                            value={cfg.printPlacement?.scale ?? 1}
                            onChange={(e) =>
                              updateColorPlacement(color.id, { scale: Number(e.target.value) || 1 })
                            }
                            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 font-mono text-[11.5px]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[#4F4438] text-[10.5px]">Pos. X (%)</span>
                          <input
                            type="number"
                            min={-35}
                            max={35}
                            step={1}
                            value={cfg.printPlacement?.offsetX ?? 0}
                            onChange={(e) =>
                              updateColorPlacement(color.id, { offsetX: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 font-mono text-[11.5px]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[#4F4438] text-[10.5px]">Pos. Y (%)</span>
                          <input
                            type="number"
                            min={-35}
                            max={35}
                            step={1}
                            value={cfg.printPlacement?.offsetY ?? 0}
                            onChange={(e) =>
                              updateColorPlacement(color.id, { offsetY: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 font-mono text-[11.5px]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-[#4F4438] text-[10.5px]">Rotación (°)</span>
                          <input
                            type="number"
                            min={-45}
                            max={45}
                            step={1}
                            value={cfg.printPlacement?.rotation ?? 0}
                            onChange={(e) =>
                              updateColorPlacement(color.id, { rotation: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 font-mono text-[11.5px]"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Combination Preview (Model + Garment + Color) BEFORE Saving */}
      {(() => {
        const previewModel =
          state.models.find((m) => m.id === previewModelId) ||
          state.models.find((m) => allowedModelIds.includes(m.id)) ||
          state.models[0];
        const previewColorCfg =
          colorConfigs.find((cc) => cc.colorId === previewColorId) || colorConfigs[0];
        const previewColor = state.draft.colors.find((c) => c.id === previewColorCfg?.colorId);
        const mp = previewColorCfg?.modelPhotos?.find(
          (x) => x.modelId === previewModel?.id && x.active !== false
        );
        const modelColorSrc =
          previewSide === 'back'
            ? mp?.clearBackImage
              ? ''
              : mp?.backImageDataUrl || mp?.backImageUrl || ''
            : mp?.clearFrontImage
            ? ''
            : mp?.frontImageDataUrl || mp?.frontImageUrl || '';
        const garmentColorSrc =
          previewSide === 'back'
            ? previewColorCfg?.clearBackReferenceImage
              ? ''
              : previewColorCfg?.backReferenceImageDataUrl || previewColorCfg?.backReferenceImageUrl || ''
            : previewColorCfg?.clearReferenceImage
            ? ''
            : previewColorCfg?.referenceImageDataUrl || previewColorCfg?.referenceImageUrl || '';

        return (
          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl text-[#1A1A1A]">
                  Vista previa de combinación (antes de guardar)
                </h3>
                <p className="text-[12px] text-[#4F4438]">
                  Verifica cada combinación de modelo, "{garment.name}" y color. Las fotos se muestran exactas, sin filtros ni tintes digitales.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <select
                  value={previewModel?.id || ''}
                  onChange={(e) => setPreviewModelId(e.target.value)}
                  className="bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-1.5"
                >
                  {state.models
                    .filter((m) => allowedModelIds.includes(m.id))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        Modelo: {m.name}
                      </option>
                    ))}
                </select>
                <div className="flex border border-[#D8C1A3]">
                  <button
                    type="button"
                    onClick={() => setPreviewSide('front')}
                    className={`px-3 py-1.5 cursor-pointer ${
                      previewSide === 'front' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'bg-[#FFFFFF]'
                    }`}
                  >
                    Frente
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSide('back')}
                    className={`px-3 py-1.5 cursor-pointer ${
                      previewSide === 'back' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'bg-[#FFFFFF]'
                    }`}
                  >
                    Espalda
                  </button>
                </div>
              </div>
            </div>

            {colorConfigs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {colorConfigs.map((cc) => {
                  const col = state.draft.colors.find((c) => c.id === cc.colorId);
                  if (!col) return null;
                  const active = previewColorCfg?.colorId === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => setPreviewColorId(col.id)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 border text-[12px] cursor-pointer ${
                        active ? 'border-[#0B4D5C] bg-[#0B4D5C] text-[#F6E8D4]' : 'border-[#D8C1A3] bg-[#FAF8F5]'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-[#D8C1A3]"
                        style={{ backgroundColor: col.hex }}
                      />
                      <span>{col.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                  En modelo: {previewModel?.name || 'Sin modelo'} · {previewColor?.name || 'Sin color'} ({previewSide === 'front' ? 'Frente' : 'Espalda'})
                </p>
                <div className="aspect-[3/4] max-w-[300px] bg-[#F2ECE3] border border-[#D8C1A3] overflow-hidden relative flex items-center justify-center">
                  {modelColorSrc ? (
                    <img src={modelColorSrc} alt="Foto exacta modelo y color" className="w-full h-full object-cover object-top" />
                  ) : previewModel ? (
                    <img
                      src={previewSide === 'back' && previewModel.backImageUrl ? previewModel.backImageUrl : previewModel.imageUrl}
                      alt={previewModel.name}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span className="text-[12px] text-[#4F4438]">Sin modelo asignado</span>
                  )}
                  <span className="absolute bottom-2 left-2 right-2 bg-[#1A1A1A]/80 text-[#F6E8D4] text-[10px] font-mono px-2 py-1 text-center">
                    {modelColorSrc ? 'Foto exacta asignada al modelo' : 'Base del modelo (sin foto específica de este color)'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                  Fotografía real de la prenda ({previewColor?.name || 'Sin color'})
                </p>
                <div className="aspect-[3/4] max-w-[300px] bg-[#FFFFFF] border border-[#D8C1A3] overflow-hidden flex items-center justify-center p-3">
                  {garmentColorSrc ? (
                    <img src={garmentColorSrc} alt="Foto real de la prenda por color" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-[12px] text-[#4F4438] text-center px-4">
                      Aún no se ha subido una foto independiente para este color ({previewSide === 'front' ? 'frente' : 'espalda'}).
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Manual Designs */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-xl text-[#1A1A1A]">
              Diseños compatibles ({allowedDesignIds.length}/{state.designs.length})
            </h3>
            <p className="text-[12px] text-[#4F4438]">
              Marca qué ilustraciones YES se pueden probar sobre "{garment.name}".
            </p>
          </div>
          <div className="flex gap-3 text-[11.5px] underline">
            <button type="button" onClick={() => setAllowedDesignIds(state.designs.map((d) => d.id))} className="cursor-pointer">Marcar todos</button>
            <button type="button" onClick={() => setAllowedDesignIds([])} className="cursor-pointer">Limpiar</button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {state.designs.map((d) => {
            const checked = allowedDesignIds.includes(d.id);
            return (
              <label
                key={d.id}
                className={`border p-2.5 cursor-pointer space-y-2 ${
                  checked ? 'border-[#0B4D5C] bg-[#FAF8F5]' : 'border-[#D8C1A3] opacity-75'
                }`}
              >
                <div className="aspect-square bg-[#FFFFFF] p-1">
                  <AuthorArtworkSvg artworkKey={d.artworkKey} previewImageUrl={d.previewImageUrl} className="w-full h-full" />
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={checked} onChange={() => toggleId(allowedDesignIds, d.id, setAllowedDesignIds)} />
                  <span className="truncate">{d.title}</span>
                </div>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// --- SUBMENU 7: APARIENCIA DEL PROBADOR ---
export const FittingAppearanceTab: React.FC<ConfigProps> = ({ state, onRefresh, onNotify }) => {
  const [form, setForm] = useState<FittingAppearanceConfig>(state.draft.appearance);
  const [coverDataUrl, setCoverDataUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(state.draft.appearance);
  }, [state.draft.appearance]);

  const toggleCat = (cat: string) => {
    setForm((prev) => ({
      ...prev,
      visibleCategories: prev.visibleCategories.includes(cat)
        ? prev.visibleCategories.filter((c) => c !== cat)
        : [...prev.visibleCategories, cat],
    }));
  };

  const toggleFeatured = (key: 'featuredDesignIds' | 'featuredColorIds', id: string) => {
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].includes(id) ? prev[key].filter((x) => x !== id) : [...prev[key], id],
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/admin/fitting/appearance', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          ...form,
          ...(coverDataUrl ? { coverImageDataUrl: coverDataUrl } : {}),
        }),
      });
      setCoverDataUrl('');
      await onRefresh();
      onNotify('Apariencia del probador guardada en borrador.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando apariencia.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-6 text-[12.5px]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D8C1A3] pb-4">
        <div>
          <h2 className="font-serif text-2xl text-[#1A1A1A]">Apariencia del probador</h2>
          <p className="text-[12px] text-[#4F4438]">Personaliza textos, colores, tipografías, portada y módulos visibles.</p>
        </div>
        <button type="button" disabled={saving} onClick={handleSave} className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
          {saving ? 'Guardando...' : 'Guardar apariencia'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="space-y-1">
          <span className="text-[#4F4438]">Título</span>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Subtítulo</span>
          <input value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
        </label>
        <label className="md:col-span-2 space-y-1">
          <span className="text-[#4F4438]">Texto de bienvenida</span>
          <textarea rows={2} value={form.welcomeText} onChange={(e) => setForm({ ...form, welcomeText: e.target.value })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" />
        </label>
        <label className="md:col-span-2 space-y-1">
          <span className="text-[#4F4438]">Imagen de portada del probador</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCoverDataUrl(await readFileAsDataUrl(f)); }} className="w-full text-[11.5px]" />
        </label>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {(
          [
            ['bgColor', 'Fondo'],
            ['surfaceColor', 'Superficie'],
            ['inkColor', 'Texto'],
            ['accentColor', 'Acento'],
            ['buttonBgColor', 'Botón'],
            ['buttonTextColor', 'Texto botón'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="space-y-1">
            <span className="text-[#4F4438]">{label}</span>
            <div className="flex items-center gap-1.5">
              <input type="color" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="w-8 h-8 border border-[#D8C1A3] cursor-pointer" />
              <input value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-2 py-1.5 font-mono text-[11px]" />
            </div>
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <label className="space-y-1">
          <span className="text-[#4F4438]">Tipografía de títulos</span>
          <select value={form.headingFont} onChange={(e) => setForm({ ...form, headingFont: e.target.value })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
            {Array.from(
              new Set([
                'Cormorant Garamond',
                'Playfair Display',
                'Manrope',
                ...(state.fonts || []).filter((f) => f.active).map((f) => f.family),
                form.headingFont,
              ].filter(Boolean))
            ).map((fam) => (
              <option key={fam} value={fam}>{fam}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Tipografía de cuerpo</span>
          <select value={form.bodyFont} onChange={(e) => setForm({ ...form, bodyFont: e.target.value })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
            {Array.from(
              new Set([
                'Manrope',
                'Inter',
                'IBM Plex Mono',
                ...(state.fonts || []).filter((f) => f.active).map((f) => f.family),
                form.bodyFont,
              ].filter(Boolean))
            ).map((fam) => (
              <option key={fam} value={fam}>{fam}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Estilo de botones</span>
          <select value={form.buttonStyle} onChange={(e) => setForm({ ...form, buttonStyle: e.target.value as FittingAppearanceConfig['buttonStyle'] })} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2">
            <option value="sharp">Editorial recto</option>
            <option value="soft">Suave</option>
            <option value="rounded">Redondeado</option>
          </select>
        </label>
      </div>

      <div className="space-y-2 pt-2 border-t border-[#D8C1A3]">
        <p className="text-[#4F4438] font-medium">Categorías visibles en el probador</p>
        <div className="flex flex-wrap gap-2">
          {state.draft.garmentCategories.map((cat) => (
            <label key={cat} className="flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF8F5] border border-[#D8C1A3] cursor-pointer text-[11.5px]">
              <input type="checkbox" checked={form.visibleCategories.includes(cat)} onChange={() => toggleCat(cat)} />
              {cat}
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-[#D8C1A3]">
        <div className="space-y-2">
          <p className="text-[#4F4438] font-medium">Diseños destacados</p>
          <div className="flex flex-wrap gap-2">
            {state.designs.map((d) => (
              <label key={d.id} className="flex items-center gap-1.5 px-2.5 py-1 bg-[#FAF8F5] border border-[#D8C1A3] text-[11.5px] cursor-pointer">
                <input type="checkbox" checked={form.featuredDesignIds.includes(d.id)} onChange={() => toggleFeatured('featuredDesignIds', d.id)} />
                {d.title}
              </label>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-[#4F4438] font-medium">Colores destacados</p>
          <div className="flex flex-wrap gap-2">
            {state.draft.colors.map((c) => (
              <label key={c.id} className="flex items-center gap-1.5 px-2.5 py-1 bg-[#FAF8F5] border border-[#D8C1A3] text-[11.5px] cursor-pointer">
                <input type="checkbox" checked={form.featuredColorIds.includes(c.id)} onChange={() => toggleFeatured('featuredColorIds', c.id)} />
                <span className="w-3 h-3 rounded-full border border-[#D8C1A3]" style={{ backgroundColor: c.hex }} />
                {c.name}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-[#D8C1A3]">
        {(
          [
            ['showSelfUpload', 'Permitir subir foto propia'],
            ['showModelsTab', 'Mostrar galería de modelos'],
            ['showCompareMode', 'Permitir comparar looks'],
            ['showSizeSelector', 'Mostrar selector de tallas'],
            ['showFrontBackToggle', 'Mostrar vistas frontal / perfil / espalda'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />
            {label}
          </label>
        ))}
      </div>
    </div>
  );
};

// --- SUBMENU 8: PREVISUALIZACIÓN EN VIVO DEL BORRADOR ---
export const FittingPreviewTab: React.FC<{ state: FittingManagerState }> = ({ state }) => {
  const integrations: IntegrationStatus = {
    wompiConfigured: false,
    mercadopagoConfigured: false,
    bankTransferConfigured: false,
    tryOnAiConfigured: state.providerSummary.configured,
    activeTryOnProvider: state.providerSummary.activeProvider,
    tryOnEnabled: state.tryOnSettings.enabled,
  };

  return (
    <div className="border border-[#0B4D5C] bg-[#FFFFFF] overflow-hidden">
      <VirtualTryOnSection
        fittingCatalog={state.draftCatalog}
        products={[]}
        designs={state.draftCatalog.designs}
        models={state.draftCatalog.models}
        integrations={integrations}
        isAdminPreview
        onAddToCart={() => {}}
      />
    </div>
  );
};

// --- SUBMENU 9: CONFIGURACIÓN DE IA ---
export const FittingAiConfigTab: React.FC<ConfigProps> = ({ state, onRefresh, onNotify, onStoreChanged }) => {
  const [enabled, setEnabled] = useState(state.tryOnSettings.enabled);
  const [maxPerHour, setMaxPerHour] = useState(state.tryOnSettings.maxPerHour);
  const [retentionHours, setRetentionHours] = useState(state.tryOnSettings.retentionHours);
  const [policyNote, setPolicyNote] = useState(state.tryOnSettings.policyNote);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  useEffect(() => {
    setEnabled(state.tryOnSettings.enabled);
    setMaxPerHour(state.tryOnSettings.maxPerHour);
    setRetentionHours(state.tryOnSettings.retentionHours);
    setPolicyNote(state.tryOnSettings.policyNote);
  }, [state.tryOnSettings]);

  const handleSave = async () => {
    await apiRequest('/api/admin/tryon/settings', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ enabled, maxPerHour, retentionHours, policyNote }),
    });
    await onRefresh();
    onStoreChanged();
    onNotify('Políticas de IA del probador actualizadas.');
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
    await onRefresh();
    onNotify(`Limpieza completada: ${res.removed} sesiones eliminadas de la bóveda.`);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Controles generales</p>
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
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Estado del motor IA y bóveda</p>
          <div className="space-y-2 text-[13px]">
            <div className="flex justify-between">
              <span>Proveedor activo</span>
              <span className="font-mono">{state.providerSummary.activeProvider ? state.providerSummary.activeProvider.toUpperCase() : 'No configurado'}</span>
            </div>
            <div className="flex justify-between">
              <span>Selector</span>
              <span className="font-mono">{state.providerSummary.selectedProviderSetting}</span>
            </div>
            <div className="flex justify-between">
              <span>Sesiones en bóveda privada</span>
              <span className="font-mono">{state.sessions.length}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" onClick={handleTest} className="px-4 py-2 border border-[#0B4D5C] text-[12px] flex items-center gap-1.5 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Comprobar conectividad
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
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438] mb-3">Registro reciente de sesiones IA</p>
        {state.sessions.length === 0 ? (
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
                {state.sessions.map((s) => (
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

// --- SUBMENU 10: HISTORIAL DE CAMBIOS ---
export const FittingHistoryTab: React.FC<{ state: FittingManagerState }> = ({ state }) => {
  return (
    <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
      <h2 className="font-serif text-2xl text-[#1A1A1A]">Historial de cambios del probador</h2>
      {state.fittingLogs.length === 0 ? (
        <p className="text-[13px] text-[#4F4438]">Sin movimientos registrados todavía.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="bg-[#F2ECE3] text-left text-[10.5px] uppercase text-[#4F4438]">
              <tr>
                <th className="p-3">Fecha</th>
                <th className="p-3">Sección</th>
                <th className="p-3">Usuario</th>
                <th className="p-3">Resumen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D8C1A3]">
              {state.fittingLogs.map((log) => (
                <tr key={log.id}>
                  <td className="p-3 font-mono text-[11px] whitespace-nowrap">{new Date(log.createdAt).toLocaleString('es-CO')}</td>
                  <td className="p-3 font-medium">{log.section}</td>
                  <td className="p-3 font-mono text-[11.5px]">{log.actor} ({log.actorRole})</td>
                  <td className="p-3 text-[#4F4438]">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
