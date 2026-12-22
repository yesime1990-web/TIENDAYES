import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Italic,
  Monitor,
  RotateCcw,
  Save,
  Smartphone,
  Tablet,
  Underline,
  X,
} from 'lucide-react';
import type { CustomFontRecord, StoreTextEntry, TypographyElementStyle } from '../../../types';
import { styleOverrideToReactCss } from '../../../lib/storeTexts';

interface TextAndTypographyEditorModalProps {
  entry: StoreTextEntry;
  fonts: CustomFontRecord[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    key: string;
    value: string;
    style?: Partial<TypographyElementStyle>;
  }) => Promise<void>;
  onRestore: (key: string, mode: 'previous' | 'default') => Promise<void>;
}

const WEIGHT_OPTIONS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

export const TextAndTypographyEditorModal: React.FC<TextAndTypographyEditorModalProps> = ({
  entry,
  fonts,
  saving,
  onClose,
  onSave,
  onRestore,
}) => {
  const [textValue, setTextValue] = useState(entry.value);
  const [style, setStyle] = useState<Partial<TypographyElementStyle>>(
    entry.style ? { ...entry.style } : {}
  );
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  useEffect(() => {
    setTextValue(entry.value);
    setStyle(entry.style ? { ...entry.style } : {});
  }, [entry]);

  const updateStyle = <K extends keyof TypographyElementStyle>(
    field: K,
    val: TypographyElementStyle[K] | undefined
  ) => {
    setStyle((prev) => {
      const next = { ...prev };
      if (val === undefined || val === '') {
        delete next[field];
      } else {
        next[field] = val;
      }
      return next;
    });
  };

  const activeFonts = fonts.filter((f) => f.active);
  const hasStyleOverrides = Object.keys(style).length > 0;
  const previewCss = styleOverrideToReactCss(style, previewDevice);

  const handleSave = async () => {
    await onSave({
      key: entry.key,
      value: textValue,
      style: hasStyleOverrides ? style : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#1A1A1A]/65 backdrop-blur-[2px]">
      <div className="w-full max-w-4xl max-h-[94vh] bg-[#F6E8D4] border border-[#D8C1A3] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#D8C1A3] flex items-start justify-between gap-4 bg-[#F6E8D4] shrink-0">
          <div className="min-w-0">
            <p className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
              {entry.group} · Editar texto y tipografía
            </p>
            <h3 className="font-serif text-xl sm:text-2xl text-[#1A1A1A] truncate">
              {entry.label}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="p-2 text-[#1A1A1A] hover:bg-[#E5D2B7] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* 1. Freeform Text Content Editor */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                Contenido del texto (puedes escribir, reemplazar o borrar completamente)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#4F4438]">
                  {textValue.length} caract.
                </span>
                <button
                  type="button"
                  onClick={() => setTextValue('')}
                  className="px-2.5 py-1 border border-[#D8C1A3] text-[11px] text-[#C4512E] hover:bg-[#FBF3ED] flex items-center gap-1 cursor-pointer"
                >
                  <Eraser className="w-3 h-3" />
                  Borrar todo
                </button>
              </div>
            </div>
            <textarea
              rows={entry.multiline || entry.value.length > 90 ? 4 : 2}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="Escribe el texto nuevo o déjalo vacío si deseas ocultar este texto..."
              className="w-full bg-white border border-[#D8C1A3] focus:border-[#0B4D5C] focus:outline-none p-3.5 text-[14px] text-[#1A1A1A]"
            />
            {entry.previousValue !== undefined && entry.previousValue !== entry.value && (
              <p className="text-[11.5px] text-[#4F4438]">
                Texto anterior guardado:{' '}
                <span className="italic">
                  {entry.previousValue ? `“${entry.previousValue}”` : '(vacío)'}
                </span>
              </p>
            )}
            <p className="text-[11.5px] text-[#4F4438]">
              Original de YES:{' '}
              <span className="italic">
                {entry.defaultValue ? `“${entry.defaultValue}”` : '(sin texto)'}
              </span>
            </p>
          </div>

          {/* 2. Independent Typography Controls */}
          <div className="border-t border-[#D8C1A3] pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                Personalización tipográfica independiente
              </p>
              {hasStyleOverrides && (
                <button
                  type="button"
                  onClick={() => setStyle({})}
                  className="text-[11px] underline text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer"
                >
                  Quitar estilo personalizado (usar estilo base)
                </button>
              )}
            </div>

            {/* Font Family & Color */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
              <label className="space-y-1">
                <span className="text-[#4F4438]">Familia o tipo de letra</span>
                <select
                  value={style.fontFamily || ''}
                  onChange={(e) => updateStyle('fontFamily', e.target.value || undefined)}
                  className="w-full bg-white border border-[#D8C1A3] px-3 py-2 text-[13px]"
                >
                  <option value="">Usar fuente actual del diseño</option>
                  {activeFonts.map((f) => (
                    <option key={f.id} value={f.family}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#4F4438]">Color del texto</span>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={style.color || '#0E0E0D'}
                    onChange={(e) => updateStyle('color', e.target.value)}
                    className="w-11 h-9 border border-[#D8C1A3] bg-white cursor-pointer"
                  />
                  <input
                    value={style.color || ''}
                    placeholder="Por defecto"
                    onChange={(e) => updateStyle('color', e.target.value || undefined)}
                    className="flex-1 bg-white border border-[#D8C1A3] px-3 py-1.5 font-mono text-[12.5px]"
                  />
                  {style.color && (
                    <button
                      type="button"
                      onClick={() => updateStyle('color', undefined)}
                      className="px-2.5 border border-[#D8C1A3] text-[11px] cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </label>
            </div>

            {/* Font Sizes (Desktop / Tablet / Mobile) */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-[12px]">
              <label className="space-y-1">
                <span className="text-[#4F4438]">Tamaño PC (px)</span>
                <input
                  type="number"
                  min={9}
                  max={140}
                  placeholder="Base"
                  value={style.sizeDesktop ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'sizeDesktop',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Tablet (px)</span>
                <input
                  type="number"
                  min={9}
                  max={120}
                  placeholder="Base"
                  value={style.sizeTablet ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'sizeTablet',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Móvil (px)</span>
                <input
                  type="number"
                  min={9}
                  max={100}
                  placeholder="Base"
                  value={style.sizeMobile ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'sizeMobile',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>

            {/* Weight, Line Height, Letter Spacing, Paragraph Spacing */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-[12px]">
              <label className="space-y-1">
                <span className="text-[#4F4438]">Grosor (100–900)</span>
                <select
                  value={style.weight ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'weight',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2 py-1.5 font-mono"
                >
                  <option value="">Base</option>
                  {WEIGHT_OPTIONS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Altura de línea</span>
                <input
                  type="number"
                  step={0.05}
                  min={0.8}
                  max={3}
                  placeholder="Base"
                  value={style.lineHeight ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'lineHeight',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Esp. letras (em)</span>
                <input
                  type="number"
                  step={0.01}
                  min={-0.1}
                  max={0.6}
                  placeholder="Base"
                  value={style.letterSpacing ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'letterSpacing',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#4F4438]">Esp. párrafo (px)</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  placeholder="Base"
                  value={style.paragraphSpacing ?? ''}
                  onChange={(e) =>
                    updateStyle(
                      'paragraphSpacing',
                      e.target.value === '' ? undefined : Number(e.target.value)
                    )
                  }
                  className="w-full bg-white border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>

            {/* Transform, Alignment, Bold/Italic/Underline */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <select
                value={style.textTransform || ''}
                onChange={(e) =>
                  updateStyle(
                    'textTransform',
                    (e.target.value || undefined) as TypographyElementStyle['textTransform'] | undefined
                  )
                }
                className="bg-white border border-[#D8C1A3] px-3 py-2 text-[12px]"
              >
                <option value="">Capitalización base</option>
                <option value="none">Capitalización normal</option>
                <option value="uppercase">MAYÚSCULAS</option>
                <option value="lowercase">minúsculas</option>
                <option value="capitalize">Primera Letra Mayúscula</option>
              </select>

              <div className="flex border border-[#D8C1A3] bg-white">
                {(
                  [
                    { id: 'left', label: 'Izquierda', icon: <AlignLeft className="w-3.5 h-3.5" /> },
                    { id: 'center', label: 'Centrado', icon: <AlignCenter className="w-3.5 h-3.5" /> },
                    { id: 'right', label: 'Derecha', icon: <AlignRight className="w-3.5 h-3.5" /> },
                    { id: 'justify', label: 'Justificado', icon: <AlignJustify className="w-3.5 h-3.5" /> },
                  ] as const
                ).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    title={a.label}
                    onClick={() =>
                      updateStyle('textAlign', style.textAlign === a.id ? undefined : a.id)
                    }
                    className={`p-2 cursor-pointer ${
                      style.textAlign === a.id ? 'bg-[#0B4D5C] text-white' : 'text-[#4F4438]'
                    }`}
                  >
                    {a.icon}
                  </button>
                ))}
              </div>

              <div className="flex border border-[#D8C1A3] bg-white">
                <button
                  type="button"
                  title="Negrita"
                  onClick={() => updateStyle('bold', style.bold ? false : true)}
                  className={`p-2 cursor-pointer ${style.bold ? 'bg-[#0B4D5C] text-white' : ''}`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Cursiva"
                  onClick={() => updateStyle('italic', style.italic ? false : true)}
                  className={`p-2 cursor-pointer ${style.italic ? 'bg-[#0B4D5C] text-white' : ''}`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Subrayado"
                  onClick={() => updateStyle('underline', style.underline ? false : true)}
                  className={`p-2 cursor-pointer ${style.underline ? 'bg-[#0B4D5C] text-white' : ''}`}
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* 3. Live Preview */}
          <div className="border-t border-[#D8C1A3] pt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                Vista previa antes de guardar
              </p>
              <div className="flex gap-1">
                {(
                  [
                    { id: 'desktop', label: 'PC', icon: <Monitor className="w-3 h-3" /> },
                    { id: 'tablet', label: 'Tablet', icon: <Tablet className="w-3 h-3" /> },
                    { id: 'mobile', label: 'Móvil', icon: <Smartphone className="w-3 h-3" /> },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setPreviewDevice(d.id)}
                    className={`px-2.5 py-1 text-[11px] border flex items-center gap-1 cursor-pointer ${
                      previewDevice === d.id
                        ? 'bg-[#0B4D5C] text-white border-[#0B4D5C]'
                        : 'bg-white text-[#4F4438] border-[#D8C1A3]'
                    }`}
                  >
                    {d.icon}
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div
              className={`bg-white border border-[#D8C1A3] p-5 sm:p-6 mx-auto transition-all ${
                previewDevice === 'mobile'
                  ? 'max-w-[360px]'
                  : previewDevice === 'tablet'
                  ? 'max-w-[600px]'
                  : 'w-full'
              }`}
            >
              {textValue === '' ? (
                <p className="text-[12.5px] italic text-[#C4512E]">
                  (Texto vacío — este elemento quedará oculto en la tienda.)
                </p>
              ) : (
                <p style={previewCss} className="whitespace-pre-line break-words text-[#1A1A1A]">
                  {textValue}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-4 sm:px-6 py-4 border-t border-[#D8C1A3] bg-[#F6E8D4] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => onRestore(entry.key, 'previous')}
              className="px-3.5 py-2 border border-[#D8C1A3] text-[11.5px] text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar texto anterior
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => onRestore(entry.key, 'default')}
              className="px-3 py-2 text-[11.5px] text-[#4F4438] hover:text-[#0B4D5C] underline cursor-pointer disabled:opacity-50"
            >
              Original de YES
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
