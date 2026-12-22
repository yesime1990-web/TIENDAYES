import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, RotateCcw, Search, Send } from 'lucide-react';
import type { CustomFontRecord, StoreTextEntry, TypographyElementStyle } from '../../../types';
import { apiRequest } from '../../../lib/api';
import { ensureFontsLoaded } from '../../../lib/typography';
import { styleOverrideToReactCss } from '../../../lib/storeTexts';
import { TextAndTypographyEditorModal } from './TextAndTypographyEditorModal';

interface StoreTextsTabProps {
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

const DEFAULT_FALLBACK_FONTS: CustomFontRecord[] = [
  { id: 'fb-cormorant', family: 'Cormorant Garamond', label: 'Cormorant Garamond (Serif)', source: 'google', active: true, createdAt: '' },
  { id: 'fb-manrope', family: 'Manrope', label: 'Manrope (Sans)', source: 'google', active: true, createdAt: '' },
  { id: 'fb-inter', family: 'Inter', label: 'Inter (Sans)', source: 'google', active: true, createdAt: '' },
  { id: 'fb-playfair', family: 'Playfair Display', label: 'Playfair Display (Serif)', source: 'google', active: true, createdAt: '' },
  { id: 'fb-ibm-mono', family: 'IBM Plex Mono', label: 'IBM Plex Mono (Mono)', source: 'google', active: true, createdAt: '' },
];

export const StoreTextsTab: React.FC<StoreTextsTabProps> = ({ onNotify, onStoreChanged }) => {
  const [entries, setEntries] = useState<StoreTextEntry[]>([]);
  const [fonts, setFonts] = useState<CustomFontRecord[]>(DEFAULT_FALLBACK_FONTS);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [onlyModified, setOnlyModified] = useState(false);
  const [editing, setEditing] = useState<StoreTextEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [textsRes, typoRes] = await Promise.all([
        apiRequest<{
          draftTexts: StoreTextEntry[];
          publishedAt: string | null;
        }>('/api/admin/texts', { useAdminToken: true }),
        apiRequest<{ fonts: CustomFontRecord[] }>('/api/admin/typography/state', {
          useAdminToken: true,
        }).catch(() => ({ fonts: DEFAULT_FALLBACK_FONTS })),
      ]);
      setEntries(textsRes.draftTexts || []);
      setPublishedAt(textsRes.publishedAt);
      const loadedFonts = typoRes.fonts && typoRes.fonts.length > 0 ? typoRes.fonts : DEFAULT_FALLBACK_FONTS;
      setFonts(loadedFonts);
      ensureFontsLoaded(loadedFonts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron cargar los textos.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveItem = async (payload: {
    key: string;
    value: string;
    style?: Partial<TypographyElementStyle>;
  }) => {
    setSaving(true);
    try {
      const res = await apiRequest<{
        draftTexts: StoreTextEntry[];
        publishedAt: string | null;
      }>('/api/admin/texts/item', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          ...payload,
          publishNow: true,
        }),
      });
      setEntries(res.draftTexts || []);
      setPublishedAt(res.publishedAt);
      setEditing(null);
      onStoreChanged();
      onNotify('Cambios guardados y aplicados en la tienda.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreItem = async (key: string, mode: 'previous' | 'default') => {
    const label =
      mode === 'default'
        ? '¿Restaurar este texto y su tipografía al original de YES?'
        : '¿Restaurar el texto y estilo guardados anteriormente?';
    if (!window.confirm(label)) return;
    setSaving(true);
    try {
      const res = await apiRequest<{
        entry: StoreTextEntry;
        draftTexts: StoreTextEntry[];
        publishedAt: string | null;
      }>('/api/admin/texts/item/restore', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ key, mode }),
      });
      setEntries(res.draftTexts || []);
      setPublishedAt(res.publishedAt);
      setEditing(res.entry);
      onStoreChanged();
      onNotify(
        mode === 'default'
          ? 'Texto restaurado al original de YES.'
          : 'Texto restaurado a la versión anterior.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo restaurar el texto.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ publishedAt: string }>('/api/admin/texts/publish', {
        method: 'POST',
        useAdminToken: true,
      });
      setPublishedAt(res.publishedAt);
      onStoreChanged();
      onNotify('Todos los textos y estilos publicados en la tienda.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo publicar.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('¿Restaurar TODOS los textos y tipografías a los valores originales de YES?')) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ draftTexts: StoreTextEntry[]; publishedAt: string | null }>(
        '/api/admin/texts/reset',
        {
          method: 'POST',
          useAdminToken: true,
        }
      );
      setEntries(res.draftTexts || []);
      setPublishedAt(res.publishedAt);
      onStoreChanged();
      onNotify('Todos los textos restaurados a los originales de YES.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo restaurar.');
    } finally {
      setSaving(false);
    }
  };

  const groups = Array.from(new Set(entries.map((e) => e.group)));
  const q = search.trim().toLowerCase();
  const visible = entries.filter((e) => {
    const isModified = e.value !== e.defaultValue || Boolean(e.style && Object.keys(e.style).length > 0);
    if (onlyModified && !isModified) return false;
    if (groupFilter !== 'all' && e.group !== groupFilter) return false;
    if (!q) return true;
    return (
      e.label.toLowerCase().includes(q) ||
      e.value.toLowerCase().includes(q) ||
      e.group.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return <p className="text-[13px] text-[#4F4438]">Cargando editor completo de textos y tipografía...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            {entries.length} elementos editables ·{' '}
            {publishedAt ? `Actualizado: ${new Date(publishedAt).toLocaleString('es-CO')}` : 'Conservando textos originales'}
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">
            Textos y tipografía de mi tienda
          </h1>
          <p className="text-[13px] text-[#4F4438] mt-1 max-w-2xl">
            Pulsa <strong>Editar</strong> en cualquier elemento para escribir, borrar, reemplazar su texto y personalizar independientemente fuente, tamaño, negrita, grosor, cursiva, subrayado, mayúsculas, color, alineación y espaciados.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleReset}
            className="px-4 py-2 border border-[#D8C1A3] text-[12px] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar originales
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handlePublish}
            className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Aplicar todo
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#9E978B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar texto, botón, menú, sección o etiqueta..."
            className="w-full bg-[#FFFFFF] border border-[#D8C1A3] pl-9 pr-3 py-2 text-[13px]"
          />
        </div>
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          className="bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[13px]"
        >
          <option value="all">Todas las secciones ({entries.length})</option>
          {groups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-[12.5px] text-[#4F4438] cursor-pointer px-2">
          <input
            type="checkbox"
            checked={onlyModified}
            onChange={(e) => setOnlyModified(e.target.checked)}
            className="accent-[#0B4D5C]"
          />
          Solo editados
        </label>
      </div>

      {/* Editable Entries List */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] divide-y divide-[#D8C1A3]">
        {visible.length === 0 ? (
          <div className="p-8 text-center text-[13px] text-[#4F4438]">
            No hay elementos que coincidan con tu búsqueda.
          </div>
        ) : (
          visible.map((row) => {
            const textChanged = row.value !== row.defaultValue;
            const hasStyle = Boolean(row.style && Object.keys(row.style).length > 0);
            const isEmpty = row.value === '';
            return (
              <div
                key={row.key}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10.5px] font-mono uppercase tracking-[0.1em] text-[#4F4438]">
                      {row.group}
                    </span>
                    {textChanged && (
                      <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 bg-[#FBF6EA] text-[#8A5A1A]">
                        Texto editado
                      </span>
                    )}
                    {hasStyle && (
                      <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 bg-[#EDF4EF] text-[#2B5A3C]">
                        Tipografía personalizada
                      </span>
                    )}
                    {isEmpty && (
                      <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 bg-[#FBF3ED] text-[#C4512E]">
                        Vacío / oculto
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] font-medium text-[#1A1A1A]">{row.label}</p>
                  {isEmpty ? (
                    <p className="text-[12.5px] italic text-[#8C877E]">(Sin texto — oculto en la página)</p>
                  ) : (
                    <p
                      className="text-[13px] text-[#4F4438] break-words line-clamp-2"
                      style={hasStyle ? { ...styleOverrideToReactCss(row.style, 'desktop'), fontSize: row.style?.sizeDesktop ? `${Math.min(row.style.sizeDesktop, 22)}px` : undefined } : undefined}
                    >
                      {row.value}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(row)}
                  className="shrink-0 w-full sm:w-auto px-4 py-2 border border-[#0B4D5C] text-[11px] font-mono uppercase tracking-[0.1em] flex items-center justify-center gap-1.5 hover:bg-[#0B4D5C] hover:text-white transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar
                </button>
              </div>
            );
          })
        )}
      </div>

      {editing && (
        <TextAndTypographyEditorModal
          entry={editing}
          fonts={fonts}
          saving={saving}
          onClose={() => setEditing(null)}
          onSave={handleSaveItem}
          onRestore={handleRestoreItem}
        />
      )}
    </div>
  );
};
