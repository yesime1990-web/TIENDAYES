import React, { useCallback, useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Eye,
  FileText,
  History,
  Italic,
  Layers,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Underline,
  Upload,
} from 'lucide-react';
import type {
  CustomFontRecord,
  RichContentBlock,
  RichContentBlockType,
  RichContentDocument,
  TypographyChangeLogEntry,
  TypographyElementKey,
  TypographyElementStyle,
  TypographySnapshot,
  TypographyThemePreset,
  TypographyVersionMeta,
} from '../../../types';
import {
  TYPOGRAPHY_ELEMENT_LABELS,
  ensureFontsLoaded,
  styleToReactCss,
} from '../../../lib/typography';
import { apiRequest } from '../../../lib/api';
import { readFileAsDataUrl } from '../adminTypes';
import { RichContentRenderer } from '../../RichContentRenderer';
import { StoreTextsTab } from '../texts/StoreTextsTab';

interface TypographyStudioProps {
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

interface TypographyAdminState {
  fonts: CustomFontRecord[];
  themes: TypographyThemePreset[];
  draft: TypographySnapshot;
  published: TypographySnapshot;
  publishedAt?: string;
  hasUnpublishedChanges: boolean;
  versions: TypographyVersionMeta[];
  logs: TypographyChangeLogEntry[];
}

type StudioTab =
  | 'texts'
  | 'editor'
  | 'fonts'
  | 'content'
  | 'themes'
  | 'visual'
  | 'preview'
  | 'history';

const ELEMENT_KEYS = Object.keys(TYPOGRAPHY_ELEMENT_LABELS) as TypographyElementKey[];
const POPULAR_GOOGLE_FONTS = [
  'Cormorant Garamond',
  'Playfair Display',
  'Bodoni Moda',
  'Cinzel',
  'Manrope',
  'Inter',
  'DM Sans',
  'Space Grotesk',
  'Syne',
  'IBM Plex Mono',
  'Lora',
  'Montserrat',
  'Libre Baskerville',
  'Archivo',
];

const RICH_CATEGORIES: Array<{ id: RichContentDocument['category']; label: string }> = [
  { id: 'historia', label: 'Historia de marca' },
  { id: 'materiales', label: 'Materiales' },
  { id: 'confeccion', label: 'Confección' },
  { id: 'envios', label: 'Envíos' },
  { id: 'politicas', label: 'Políticas' },
  { id: 'productos', label: 'Productos' },
  { id: 'colecciones', label: 'Colecciones' },
  { id: 'portada', label: 'Portada' },
  { id: 'promociones', label: 'Promociones' },
  { id: 'bienvenida', label: 'Bienvenida' },
];

export const TypographyStudio: React.FC<TypographyStudioProps> = ({
  onNotify,
  onStoreChanged,
}) => {
  const [tab, setTab] = useState<StudioTab>('texts');
  const [state, setState] = useState<TypographyAdminState | null>(null);
  const [localDraft, setLocalDraft] = useState<TypographySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Selected element for Editor / Visual Inspector
  const [selectedKey, setSelectedKey] = useState<TypographyElementKey>('heroTitle');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  // Fonts upload & Google add
  const [uploadFamily, setUploadFamily] = useState('');
  const [uploadLicense, setUploadLicense] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [googleFamily, setGoogleFamily] = useState('Bodoni Moda');

  // Themes creation
  const [newThemeName, setNewThemeName] = useState('');
  const [newThemeDesc, setNewThemeDesc] = useState('');
  const [targetSection, setTargetSection] = useState('');

  // Rich content editor
  const [editingDoc, setEditingDoc] = useState<RichContentDocument | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<TypographyAdminState>('/api/admin/typography/state', {
        useAdminToken: true,
      });
      setState(data);
      setLocalDraft(JSON.parse(JSON.stringify(data.draft)));
      ensureFontsLoaded(data.fonts);
      if (!editingDoc && data.draft.richContents.length > 0) {
        setEditingDoc(JSON.parse(JSON.stringify(data.draft.richContents[0])));
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cargar el editor tipográfico.');
    } finally {
      setLoading(false);
    }
  }, [onNotify, editingDoc]);

  useEffect(() => {
    loadState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateElement = (key: TypographyElementKey, patch: Partial<TypographyElementStyle>) => {
    setLocalDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        elements: {
          ...prev.elements,
          [key]: { ...prev.elements[key], ...patch },
        },
      };
    });
  };

  const getElementText = (key: TypographyElementKey): string => {
    const map = localDraft?.customTexts;
    if (map && Object.prototype.hasOwnProperty.call(map, key)) {
      return map[key];
    }
    return TYPOGRAPHY_ELEMENT_LABELS[key].sample;
  };

  const updateElementText = (key: TypographyElementKey, text: string) => {
    setLocalDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        customTexts: {
          ...(prev.customTexts || {}),
          [key]: text,
        },
      };
    });
  };

  const restoreElementPrevious = (key: TypographyElementKey) => {
    const prevStyle = state?.published?.elements?.[key];
    const prevTextMap = state?.published?.customTexts;
    setLocalDraft((prev) => {
      if (!prev) return prev;
      const nextCustom = { ...(prev.customTexts || {}) };
      if (prevTextMap && Object.prototype.hasOwnProperty.call(prevTextMap, key)) {
        nextCustom[key] = prevTextMap[key];
      } else {
        delete nextCustom[key];
      }
      return {
        ...prev,
        elements: prevStyle ? { ...prev.elements, [key]: { ...prevStyle } } : prev.elements,
        customTexts: nextCustom,
      };
    });
    onNotify('Se restauró el texto y estilo anterior de este elemento.');
  };

  const handleSaveDraft = async () => {
    if (!localDraft) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/typography/draft/elements', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          elements: localDraft.elements,
          sectionOverrides: localDraft.sectionOverrides,
          customTexts: localDraft.customTexts || {},
          activeThemeId: localDraft.activeThemeId,
        }),
      });
      onNotify('Borrador tipográfico guardado.');
      await loadState();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando borrador.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    setBusy(true);
    try {
      if (localDraft) {
        await apiRequest('/api/admin/typography/draft/elements', {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify({
            elements: localDraft.elements,
            sectionOverrides: localDraft.sectionOverrides,
            customTexts: localDraft.customTexts || {},
            activeThemeId: localDraft.activeThemeId,
          }),
        });
      }
      await apiRequest('/api/admin/typography/publish', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({}),
      });
      onNotify('Cambios tipográficos y editoriales publicados en la tienda.');
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error publicando cambios.');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (!window.confirm('¿Descartar todos los cambios del borrador y volver a lo publicado?')) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/typography/discard-draft', {
        method: 'POST',
        useAdminToken: true,
      });
      onNotify('Borrador descartado.');
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFont = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadFamily.trim()) return;
    setBusy(true);
    try {
      const fileDataUrl = await readFileAsDataUrl(uploadFile);
      await apiRequest('/api/admin/typography/fonts/upload', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          family: uploadFamily.trim(),
          originalName: uploadFile.name,
          licenseNote: uploadLicense.trim(),
          fileDataUrl,
        }),
      });
      setUploadFamily('');
      setUploadLicense('');
      setUploadFile(null);
      onNotify('Fuente personalizada cargada y validada.');
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error subiendo fuente.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddGoogleFont = async () => {
    if (!googleFamily.trim()) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/typography/fonts/google', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ family: googleFamily.trim() }),
      });
      onNotify(`Fuente "${googleFamily}" agregada a la biblioteca.`);
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo agregar la fuente.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFont = async (font: CustomFontRecord) => {
    if (!window.confirm(`¿Eliminar la fuente "${font.family}"?`)) return;
    try {
      await apiRequest(`/api/admin/typography/fonts/${font.id}`, {
        method: 'DELETE',
        useAdminToken: true,
      });
      onNotify(`Fuente eliminada: ${font.family}`);
      await loadState();
      onStoreChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar (puede estar en uso).');
    }
  };

  const handleApplyTheme = async (themeId: string) => {
    setBusy(true);
    try {
      await apiRequest('/api/admin/typography/draft/apply-theme', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ themeId, targetSection: targetSection.trim() || undefined }),
      });
      onNotify(
        targetSection.trim()
          ? `Tema aplicado a la sección "${targetSection}".`
          : 'Tema aplicado al borrador global.'
      );
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThemeName.trim() || !localDraft) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/typography/themes', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          name: newThemeName.trim(),
          description: newThemeDesc.trim(),
          elements: localDraft.elements,
        }),
      });
      setNewThemeName('');
      setNewThemeDesc('');
      onNotify('Tema tipográfico guardado.');
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRichDoc = async () => {
    if (!editingDoc) return;
    setBusy(true);
    try {
      await apiRequest('/api/admin/typography/draft/rich-content', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify(editingDoc),
      });
      onNotify(`Contenido "${editingDoc.title}" guardado en borrador.`);
      await loadState();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando contenido.');
    } finally {
      setBusy(false);
    }
  };

  const addBlock = (type: RichContentBlockType) => {
    if (!editingDoc) return;
    const newBlock: RichContentBlock = {
      id: `blk_${Date.now()}`,
      type,
      text: type === 'divider' ? undefined : type === 'heading' ? 'Nuevo encabezado' : 'Escribe tu texto editorial aquí...',
      items: type === 'list' ? ['Primer punto', 'Segundo punto'] : undefined,
    };
    setEditingDoc({ ...editingDoc, blocks: [...editingDoc.blocks, newBlock] });
  };

  const updateBlock = (idx: number, patch: Partial<RichContentBlock>) => {
    if (!editingDoc) return;
    const copy = [...editingDoc.blocks];
    copy[idx] = { ...copy[idx], ...patch };
    setEditingDoc({ ...editingDoc, blocks: copy });
  };

  const removeBlock = (idx: number) => {
    if (!editingDoc) return;
    setEditingDoc({ ...editingDoc, blocks: editingDoc.blocks.filter((_, i) => i !== idx) });
  };

  const handleRestoreVersion = async (id: string, label: string) => {
    if (!window.confirm(`¿Restaurar "${label}" al borrador?`)) return;
    await apiRequest(`/api/admin/typography/versions/${id}/restore`, {
      method: 'POST',
      useAdminToken: true,
    });
    onNotify('Versión restaurada en borrador. Publica cuando estés listo.');
    await loadState();
  };

  if (loading || !state || !localDraft) {
    return <p className="text-[13px] text-[#4F4438]">Cargando YES Typography & Content Studio...</p>;
  }

  const activeStyle = localDraft.elements[selectedKey];
  const fontOptions = state.fonts.filter((f) => f.active);

  const renderElementControls = () => (
    <div className="space-y-4 bg-[#F6E8D4] border border-[#D8C1A3] p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            {TYPOGRAPHY_ELEMENT_LABELS[selectedKey].group}
          </p>
          <h3 className="font-serif text-2xl text-[#1A1A1A]">
            {TYPOGRAPHY_ELEMENT_LABELS[selectedKey].label}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => restoreElementPrevious(selectedKey)}
          className="px-3 py-1.5 border border-[#D8C1A3] text-[11px] text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Restaurar texto anterior
        </button>
      </div>

      {/* Editable text box (write, erase completely, replace freely) */}
      <div className="space-y-1.5 text-[12.5px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#4F4438]">Texto del elemento (editable libremente)</span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => updateElementText(selectedKey, '')}
              className="text-[#C4512E] underline cursor-pointer"
            >
              Borrar todo
            </button>
            <button
              type="button"
              onClick={() => updateElementText(selectedKey, TYPOGRAPHY_ELEMENT_LABELS[selectedKey].sample)}
              className="text-[#4F4438] underline cursor-pointer"
            >
              Ejemplo original
            </button>
          </div>
        </div>
        <textarea
          rows={2}
          value={getElementText(selectedKey)}
          onChange={(e) => updateElementText(selectedKey, e.target.value)}
          placeholder="Escribe tu texto aquí o déjalo vacío..."
          className="w-full bg-white border border-[#D8C1A3] focus:border-[#0B4D5C] focus:outline-none px-3 py-2 text-[13.5px]"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
        <label className="space-y-1">
          <span className="text-[#4F4438]">Familia tipográfica</span>
          <select
            value={activeStyle.fontFamily}
            onChange={(e) => updateElement(selectedKey, { fontFamily: e.target.value })}
            className="w-full bg-white border border-[#D8C1A3] px-3 py-2"
          >
            {fontOptions.map((f) => (
              <option key={f.id} value={f.family}>
                {f.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[#4F4438]">Color de texto</span>
          <div className="flex gap-2">
            <input
              type="color"
              value={activeStyle.color}
              onChange={(e) => updateElement(selectedKey, { color: e.target.value })}
              className="w-11 h-9 border border-[#D8C1A3] bg-white cursor-pointer"
            />
            <input
              value={activeStyle.color}
              onChange={(e) => updateElement(selectedKey, { color: e.target.value })}
              className="flex-1 bg-white border border-[#D8C1A3] px-3 py-1.5 font-mono"
            />
          </div>
        </label>
      </div>

      <div className="grid grid-cols-3 gap-3 text-[12px]">
        <label className="space-y-1">
          <span className="text-[#4F4438]">Desktop (px)</span>
          <input
            type="number"
            min={9}
            max={120}
            value={activeStyle.sizeDesktop}
            onChange={(e) => updateElement(selectedKey, { sizeDesktop: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Tablet (px)</span>
          <input
            type="number"
            min={9}
            max={100}
            value={activeStyle.sizeTablet}
            onChange={(e) => updateElement(selectedKey, { sizeTablet: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Móvil (px)</span>
          <input
            type="number"
            min={9}
            max={80}
            value={activeStyle.sizeMobile}
            onChange={(e) => updateElement(selectedKey, { sizeMobile: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
        <label className="space-y-1">
          <span className="text-[#4F4438]">Peso (100-900)</span>
          <select
            value={activeStyle.weight}
            onChange={(e) => updateElement(selectedKey, { weight: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5 font-mono"
          >
            {[300, 400, 500, 600, 700, 800, 900].map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Interlineado</span>
          <input
            type="number"
            step={0.05}
            min={0.8}
            max={3}
            value={activeStyle.lineHeight}
            onChange={(e) => updateElement(selectedKey, { lineHeight: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5 font-mono"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Tracking (em)</span>
          <input
            type="number"
            step={0.01}
            min={-0.1}
            max={0.6}
            value={activeStyle.letterSpacing}
            onChange={(e) => updateElement(selectedKey, { letterSpacing: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5 font-mono"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[#4F4438]">Esp. párrafo</span>
          <input
            type="number"
            min={0}
            max={64}
            value={activeStyle.paragraphSpacing}
            onChange={(e) => updateElement(selectedKey, { paragraphSpacing: Number(e.target.value) })}
            className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5 font-mono"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <select
          value={activeStyle.textTransform}
          onChange={(e) =>
            updateElement(selectedKey, {
              textTransform: e.target.value as TypographyElementStyle['textTransform'],
            })
          }
          className="bg-white border border-[#D8C1A3] px-2.5 py-1.5 text-[12px]"
        >
          <option value="none">Normal</option>
          <option value="uppercase">MAYÚSCULAS</option>
          <option value="lowercase">minúsculas</option>
          <option value="capitalize">Capitalizar</option>
        </select>

        <div className="flex border border-[#D8C1A3] bg-white">
          {[
            { id: 'left', icon: <AlignLeft className="w-3.5 h-3.5" /> },
            { id: 'center', icon: <AlignCenter className="w-3.5 h-3.5" /> },
            { id: 'right', icon: <AlignRight className="w-3.5 h-3.5" /> },
            { id: 'justify', icon: <AlignJustify className="w-3.5 h-3.5" /> },
          ].map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() =>
                updateElement(selectedKey, {
                  textAlign: a.id as TypographyElementStyle['textAlign'],
                })
              }
              className={`p-2 cursor-pointer ${
                activeStyle.textAlign === a.id ? 'bg-[#0B4D5C] text-white' : 'text-[#4F4438]'
              }`}
            >
              {a.icon}
            </button>
          ))}
        </div>

        <div className="flex border border-[#D8C1A3] bg-white">
          <button
            type="button"
            onClick={() => updateElement(selectedKey, { bold: !activeStyle.bold })}
            className={`p-2 cursor-pointer ${activeStyle.bold ? 'bg-[#0B4D5C] text-white' : ''}`}
            title="Negrita"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateElement(selectedKey, { italic: !activeStyle.italic })}
            className={`p-2 cursor-pointer ${activeStyle.italic ? 'bg-[#0B4D5C] text-white' : ''}`}
            title="Cursiva"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateElement(selectedKey, { underline: !activeStyle.underline })}
            className={`p-2 cursor-pointer ${activeStyle.underline ? 'bg-[#0B4D5C] text-white' : ''}`}
            title="Subrayado"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live sample */}
      <div className="p-5 bg-white border border-[#D8C1A3]">
        <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#9E978B] mb-2">
          Vista previa en vivo ({previewDevice})
        </p>
        {getElementText(selectedKey) === '' ? (
          <p className="text-[12.5px] italic text-[#C4512E]">(Texto vacío)</p>
        ) : (
          <p style={styleToReactCss(activeStyle, previewDevice)} className="whitespace-pre-line break-words">
            {getElementText(selectedKey)}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Diseño y Contenido
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">
            YES Typography & Content Studio
          </h1>
          <p className="text-[12.5px] text-[#4F4438] mt-1">
            {state.hasUnpublishedChanges
              ? 'Hay cambios en borrador pendientes de publicar.'
              : 'Sincronizado con la versión publicada en la tienda.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('visual')}
            className="px-3.5 py-2 border border-[#0B4D5C] text-[11.5px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Personalizar apariencia
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveDraft}
            className="px-3.5 py-2 border border-[#D8C1A3] bg-[#F6E8D4] text-[11.5px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDiscard}
            className="px-3.5 py-2 border border-[#D8C1A3] text-[#C4512E] text-[11.5px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Descartar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePublish}
            className="px-4 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[11.5px] uppercase tracking-[0.1em] flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Publicar cambios
          </button>
        </div>
      </div>

      {/* Subtabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#D8C1A3] pb-3">
        {(
          [
            { id: 'texts', label: 'Textos y estilos individuales', icon: <FileText className="w-3.5 h-3.5" /> },
            { id: 'editor', label: 'Estilos globales', icon: <Type className="w-3.5 h-3.5" /> },
            { id: 'fonts', label: `Biblioteca de fuentes (${state.fonts.length})`, icon: <Upload className="w-3.5 h-3.5" /> },
            { id: 'content', label: 'Editor de descripciones', icon: <FileText className="w-3.5 h-3.5" /> },
            { id: 'themes', label: 'Temas tipográficos', icon: <Palette className="w-3.5 h-3.5" /> },
            { id: 'visual', label: 'Personalización visual', icon: <Layers className="w-3.5 h-3.5" /> },
            { id: 'preview', label: 'Vista previa', icon: <Eye className="w-3.5 h-3.5" /> },
            { id: 'history', label: 'Historial de cambios', icon: <History className="w-3.5 h-3.5" /> },
          ] as Array<{ id: StudioTab; label: string; icon: React.ReactNode }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-[12px] flex items-center gap-1.5 border cursor-pointer ${
              tab === t.id
                ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                : 'bg-[#F6E8D4] text-[#4F4438] border-[#D8C1A3] hover:border-[#0B4D5C]'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* 0. All Individual Storefront Texts + Independent Typography */}
      {tab === 'texts' && (
        <StoreTextsTab onNotify={onNotify} onStoreChanged={onStoreChanged} />
      )}

      {/* 1. Typography Element Editor */}
      {tab === 'editor' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-1 max-h-[600px] overflow-y-auto pr-1">
            {ELEMENT_KEYS.map((key) => {
              const info = TYPOGRAPHY_ELEMENT_LABELS[key];
              const st = localDraft.elements[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedKey(key)}
                  className={`w-full p-3 border text-left transition-colors cursor-pointer ${
                    selectedKey === key
                      ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                      : 'bg-[#F6E8D4] text-[#1A1A1A] border-[#D8C1A3] hover:border-[#9E978B]'
                  }`}
                >
                  <p className="text-[12.5px] font-medium">{info.label}</p>
                  <p className={`text-[10.5px] font-mono ${selectedKey === key ? 'text-[#C8C2B8]' : 'text-[#4F4438]'}`}>
                    {st.fontFamily} · {st.sizeDesktop}/{st.sizeTablet}/{st.sizeMobile}px
                  </p>
                </button>
              );
            })}
          </div>
          <div className="lg:col-span-8 space-y-3">
            <div className="flex gap-1.5">
              {(['desktop', 'tablet', 'mobile'] as const).map((dv) => (
                <button
                  key={dv}
                  type="button"
                  onClick={() => setPreviewDevice(dv)}
                  className={`px-3 py-1 text-[11px] uppercase border cursor-pointer ${
                    previewDevice === dv ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]' : 'bg-white border-[#D8C1A3]'
                  }`}
                >
                  {dv}
                </button>
              ))}
            </div>
            {renderElementControls()}
          </div>
        </div>
      )}

      {/* 2. Fonts Library */}
      {tab === 'fonts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-4">
            <form onSubmit={handleUploadFont} className="p-5 bg-[#F6E8D4] border border-[#D8C1A3] space-y-3">
              <h3 className="font-serif text-xl text-[#1A1A1A]">Subir fuente personalizada</h3>
              <p className="text-[12px] text-[#4F4438]">
                Soporta archivos validados <strong>WOFF, WOFF2, TTF y OTF</strong> (máx. 5 MB).
              </p>
              <input
                required
                placeholder="Nombre de familia (ej. Editorial YES)"
                value={uploadFamily}
                onChange={(e) => setUploadFamily(e.target.value)}
                className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
              />
              <input
                placeholder="Nota de licencia (opcional)"
                value={uploadLicense}
                onChange={(e) => setUploadLicense(e.target.value)}
                className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[12.5px]"
              />
              <input
                type="file"
                required
                accept=".woff,.woff2,.ttf,.otf"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="w-full bg-white border border-[#D8C1A3] px-3 py-1.5 text-[12px]"
              />
              <button
                type="submit"
                disabled={busy || !uploadFile}
                className="px-4 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer disabled:opacity-50"
              >
                Cargar fuente
              </button>
            </form>

            <div className="p-5 bg-[#F6E8D4] border border-[#D8C1A3] space-y-3">
              <h3 className="font-serif text-xl text-[#1A1A1A]">Agregar desde Google Fonts</h3>
              <div className="flex gap-2">
                <select
                  value={googleFamily}
                  onChange={(e) => setGoogleFamily(e.target.value)}
                  className="flex-1 bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
                >
                  {POPULAR_GOOGLE_FONTS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAddGoogleFont}
                  className="px-4 py-2 border border-[#0B4D5C] text-[12px] cursor-pointer"
                >
                  Agregar
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-2">
            {state.fonts.map((f) => (
              <div
                key={f.id}
                className="p-4 bg-[#F6E8D4] border border-[#D8C1A3] flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-lg text-[#1A1A1A]" style={{ fontFamily: `"${f.family}", sans-serif` }}>
                    {f.family} — Want It, Own It.
                  </p>
                  <p className="text-[11px] font-mono text-[#4F4438]">
                    Origen: {f.source.toUpperCase()} {f.format ? `(${f.format.toUpperCase()})` : ''}
                    {f.licenseNote ? ` · ${f.licenseNote}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteFont(f)}
                  className="p-2 border border-[#D8C1A3] text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer"
                  title="Eliminar fuente"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Structured Rich Content Block Editor (Safe JSX, no raw HTML) */}
      {tab === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-3 space-y-2">
            <button
              type="button"
              onClick={() =>
                setEditingDoc({
                  id: '',
                  key: `doc_${Date.now()}`,
                  title: 'Nuevo contenido editorial',
                  category: 'historia',
                  blocks: [{ id: `blk_${Date.now()}`, type: 'paragraph', text: 'Contenido inicial...' }],
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full py-2 bg-[#0B4D5C] text-white text-[12px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo documento
            </button>
            {localDraft.richContents.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => setEditingDoc(JSON.parse(JSON.stringify(doc)))}
                className={`w-full p-3 border text-left cursor-pointer ${
                  editingDoc?.key === doc.key
                    ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]'
                    : 'bg-[#F6E8D4] border-[#D8C1A3]'
                }`}
              >
                <p className="text-[12.5px] font-medium truncate">{doc.title}</p>
                <p className="text-[10.5px] font-mono opacity-75">{doc.category}</p>
              </button>
            ))}
          </div>

          {editingDoc && (
            <div className="lg:col-span-9 space-y-4">
              <div className="p-5 bg-[#F6E8D4] border border-[#D8C1A3] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px]">
                  <input
                    value={editingDoc.title}
                    onChange={(e) => setEditingDoc({ ...editingDoc, title: e.target.value })}
                    placeholder="Título del documento"
                    className="bg-white border border-[#D8C1A3] px-3 py-2 sm:col-span-2"
                  />
                  <select
                    value={editingDoc.category}
                    onChange={(e) =>
                      setEditingDoc({
                        ...editingDoc,
                        category: e.target.value as RichContentDocument['category'],
                      })
                    }
                    className="bg-white border border-[#D8C1A3] px-3 py-2"
                  >
                    {RICH_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2">
                  {(
                    ['heading', 'subheading', 'paragraph', 'list', 'callout', 'link', 'image', 'divider'] as RichContentBlockType[]
                  ).map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => addBlock(bt)}
                      className="px-2.5 py-1 bg-white border border-[#D8C1A3] text-[11px] uppercase cursor-pointer hover:border-[#0B4D5C]"
                    >
                      + {bt}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 pt-2">
                  {editingDoc.blocks.map((blk, idx) => (
                    <div key={blk.id} className="p-3 bg-white border border-[#D8C1A3] space-y-2">
                      <div className="flex justify-between items-center text-[11px] font-mono text-[#4F4438]">
                        <span>{blk.type.toUpperCase()}</span>
                        <button
                          type="button"
                          onClick={() => removeBlock(idx)}
                          className="text-[#C4512E] cursor-pointer"
                        >
                          Quitar
                        </button>
                      </div>
                      {blk.type !== 'divider' && blk.type !== 'list' && (
                        <textarea
                          rows={blk.type === 'paragraph' || blk.type === 'callout' ? 3 : 1}
                          value={blk.text || ''}
                          onChange={(e) => updateBlock(idx, { text: e.target.value })}
                          placeholder="Texto del bloque..."
                          className="w-full border border-[#D8C1A3] px-2.5 py-1.5 text-[12.5px]"
                        />
                      )}
                      {blk.type === 'list' && (
                        <textarea
                          rows={3}
                          value={(blk.items || []).join('\n')}
                          onChange={(e) =>
                            updateBlock(idx, { items: e.target.value.split('\n') })
                          }
                          placeholder="Un elemento por línea"
                          className="w-full border border-[#D8C1A3] px-2.5 py-1.5 text-[12.5px]"
                        />
                      )}
                      {(blk.type === 'link' || blk.type === 'image') && (
                        <input
                          value={blk.url || ''}
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="URL segura (https:// o /assets/...)"
                          className="w-full border border-[#D8C1A3] px-2.5 py-1.5 text-[12px] font-mono"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveRichDoc}
                    className="px-4 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] cursor-pointer"
                  >
                    Guardar documento en borrador
                  </button>
                </div>
              </div>

              <div className="p-5 bg-white border border-[#D8C1A3]">
                <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#4F4438] mb-3">
                  Vista previa segura
                </p>
                <RichContentRenderer blocks={editingDoc.blocks} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Typography Theme Presets */}
      {tab === 'themes' && (
        <div className="space-y-5">
          <div className="p-4 bg-[#F6E8D4] border border-[#D8C1A3] flex flex-wrap items-center gap-3 text-[12.5px]">
            <label className="text-[#4F4438]">Alcance al aplicar:</label>
            <input
              value={targetSection}
              onChange={(e) => setTargetSection(e.target.value)}
              placeholder="Vacío = toda la tienda (o ej. hero, catalog)"
              className="flex-1 min-w-[220px] bg-white border border-[#D8C1A3] px-3 py-1.5"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {state.themes.map((th) => (
              <div key={th.id} className="p-5 bg-[#F6E8D4] border border-[#D8C1A3] space-y-3">
                <div>
                  <h4
                    className="text-2xl"
                    style={{ fontFamily: `"${th.elements.heroTitle.fontFamily}", serif` }}
                  >
                    {th.name}
                  </h4>
                  <p className="text-[12px] text-[#4F4438]">{th.description}</p>
                </div>
                <p
                  className="text-[13px] text-[#4F4438]"
                  style={{ fontFamily: `"${th.elements.infoText.fontFamily}", sans-serif` }}
                >
                  Titulares: {th.elements.heroTitle.fontFamily} · Cuerpo: {th.elements.infoText.fontFamily}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleApplyTheme(th.id)}
                  className="px-4 py-2 bg-[#0B4D5C] text-white text-[11.5px] uppercase tracking-[0.1em] cursor-pointer"
                >
                  Aplicar tema
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateTheme} className="p-5 bg-[#F6E8D4] border border-[#D8C1A3] space-y-3">
            <h3 className="font-serif text-xl text-[#1A1A1A]">Guardar configuración actual como tema</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Nombre del tema"
                value={newThemeName}
                onChange={(e) => setNewThemeName(e.target.value)}
                className="bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
              />
              <input
                placeholder="Descripción breve"
                value={newThemeDesc}
                onChange={(e) => setNewThemeDesc(e.target.value)}
                className="bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 border border-[#0B4D5C] text-[12px] uppercase tracking-[0.1em] cursor-pointer"
            >
              Guardar tema personalizado
            </button>
          </form>
        </div>
      )}

      {/* 5. Interactive Visual Customizer */}
      {tab === 'visual' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-6 bg-white border border-[#D8C1A3] space-y-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
              Haz clic en cualquier bloque de texto para editar su tipografía
            </p>
            {(
              [
                'navMenu',
                'logo',
                'promoTags',
                'heroTitle',
                'subtitle',
                'headings',
                'collectionDesc',
                'productDesc',
                'prices',
                'buttons',
                'infoText',
                'editorial',
                'newsletter',
                'footer',
              ] as TypographyElementKey[]
            ).map((key) => (
              <div
                key={key}
                onClick={() => setSelectedKey(key)}
                className={`p-3 border transition-colors cursor-pointer ${
                  selectedKey === key
                    ? 'border-[#0B4D5C] bg-[#EFE0C9]'
                    : 'border-dashed border-transparent hover:border-[#D8C1A3]'
                }`}
              >
                <span className="text-[9.5px] font-mono uppercase text-[#9E978B] block mb-1">
                  {TYPOGRAPHY_ELEMENT_LABELS[key].label}
                </span>
                <p style={styleToReactCss(localDraft.elements[key], 'desktop')} className="whitespace-pre-line break-words">
                  {getElementText(key) || '(Texto vacío)'}
                </p>
              </div>
            ))}
          </div>
          <div className="lg:col-span-5 lg:sticky lg:top-6 self-start">
            {renderElementControls()}
          </div>
        </div>
      )}

      {/* 6. Responsive Live Preview */}
      {tab === 'preview' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`px-3.5 py-1.5 text-[12px] border flex items-center gap-1.5 cursor-pointer ${
                previewDevice === 'desktop' ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]' : 'bg-white border-[#D8C1A3]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Escritorio
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`px-3.5 py-1.5 text-[12px] border flex items-center gap-1.5 cursor-pointer ${
                previewDevice === 'mobile' ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]' : 'bg-white border-[#D8C1A3]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Móvil
            </button>
          </div>
          <div
            className={`mx-auto bg-white border border-[#D8C1A3] p-8 space-y-5 transition-all ${
              previewDevice === 'mobile' ? 'max-w-[390px]' : 'w-full'
            }`}
          >
            <p style={styleToReactCss(localDraft.elements.navMenu, previewDevice)}>
              {getElementText('navMenu')}
            </p>
            <p style={styleToReactCss(localDraft.elements.logo, previewDevice)}>
              {getElementText('logo')}
            </p>
            <p style={styleToReactCss(localDraft.elements.promoTags, previewDevice)}>
              {getElementText('promoTags')}
            </p>
            <h2 style={styleToReactCss(localDraft.elements.heroTitle, previewDevice)}>
              {getElementText('heroTitle')}
            </h2>
            <p style={styleToReactCss(localDraft.elements.subtitle, previewDevice)}>
              {getElementText('subtitle')}
            </p>
            <h3 style={styleToReactCss(localDraft.elements.headings, previewDevice)}>
              {getElementText('headings')}
            </h3>
            <p style={styleToReactCss(localDraft.elements.productDesc, previewDevice)}>
              {getElementText('productDesc')}
            </p>
            <p style={styleToReactCss(localDraft.elements.prices, previewDevice)}>
              {getElementText('prices')}
            </p>
            <span
              className="inline-block px-6 py-3 bg-[#0B4D5C]"
              style={styleToReactCss(localDraft.elements.buttons, previewDevice)}
            >
              {getElementText('buttons')}
            </span>
          </div>
        </div>
      )}

      {/* 7. Version History & Change Logs */}
      {tab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2">
            <h3 className="text-[12px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
              Versiones publicadas ({state.versions.length})
            </h3>
            {state.versions.length === 0 ? (
              <p className="text-[13px] text-[#4F4438]">Aún no hay versiones archivadas.</p>
            ) : (
              state.versions.map((v) => (
                <div
                  key={v.id}
                  className="p-3.5 bg-[#F6E8D4] border border-[#D8C1A3] flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-[13px] font-medium text-[#1A1A1A]">{v.label}</p>
                    <p className="text-[11px] font-mono text-[#4F4438]">
                      {v.actor} · {new Date(v.createdAt).toLocaleString('es-CO')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreVersion(v.id, v.label)}
                    className="px-3 py-1.5 border border-[#0B4D5C] text-[11.5px] cursor-pointer"
                  >
                    Restaurar
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-[12px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
              Registro de cambios ({state.logs.length})
            </h3>
            <div className="max-h-96 overflow-y-auto border border-[#D8C1A3] bg-[#F6E8D4] divide-y divide-[#D8C1A3]">
              {state.logs.map((lg) => (
                <div key={lg.id} className="p-3 text-[12px]">
                  <p className="text-[#1A1A1A] font-medium">{lg.summary}</p>
                  <p className="text-[10.5px] font-mono text-[#4F4438]">
                    {lg.section} · {lg.actor} · {new Date(lg.createdAt).toLocaleString('es-CO')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
