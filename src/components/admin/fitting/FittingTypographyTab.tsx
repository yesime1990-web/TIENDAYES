import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Plus, Save, Trash2, Upload } from 'lucide-react';
import type {
  CustomFontRecord,
  FittingCustomTextPreset,
  FittingPrintAlign,
  FittingTypographyConfig,
} from '../../../types';
import { apiRequest } from '../../../lib/api';
import { readFileAsDataUrl } from '../adminTypes';
import type { FittingManagerState } from './fittingTypes';

interface Props {
  state: FittingManagerState;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const DEFAULT_TYPO: FittingTypographyConfig = {
  enabledFontIds: [],
  defaultFontFamily: 'Cormorant Garamond',
  defaultTextSize: 18,
  defaultTextColor: '#0E0E0D',
  defaultTextAlign: 'center',
  allowBold: true,
  allowItalic: true,
  presets: [],
};

export const FittingTypographyTab: React.FC<Props> = ({ state, onRefresh, onNotify }) => {
  const fonts: CustomFontRecord[] = state.fonts || [];
  const [config, setConfig] = useState<FittingTypographyConfig>(
    state.draft.fittingTypography || {
      ...DEFAULT_TYPO,
      enabledFontIds: fonts.filter((f) => f.active).map((f) => f.id),
    }
  );
  const [savingConfig, setSavingConfig] = useState(false);

  // Font upload form
  const [fontLabel, setFontLabel] = useState('');
  const [fontFamily, setFontFamily] = useState('');
  const [fontDataUrl, setFontDataUrl] = useState('');
  const [fontFileName, setFontFileName] = useState('');
  const [uploadingFont, setUploadingFont] = useState(false);

  // Preset creation form
  const [newPresetText, setNewPresetText] = useState('');

  useEffect(() => {
    setConfig(
      state.draft.fittingTypography || {
        ...DEFAULT_TYPO,
        enabledFontIds: fonts.filter((f) => f.active).map((f) => f.id),
      }
    );
  }, [state.draft.fittingTypography]);

  // Inject custom uploaded font faces so the live preview displays uploaded WOFF2/WOFF fonts accurately
  useEffect(() => {
    const id = 'fitting-admin-custom-fonts-preview';
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    const rules: string[] = [];
    for (const f of fonts) {
      if (
        f.source === 'uploaded' &&
        typeof f.url === 'string' &&
        /^\/api\/fonts\/[a-zA-Z0-9._\-]+$/.test(f.url)
      ) {
        const format =
          f.format === 'woff2'
            ? 'woff2'
            : f.format === 'woff'
            ? 'woff'
            : f.format === 'otf'
            ? 'opentype'
            : 'truetype';
        const safeFamily = f.family.replace(/[^a-zA-Z0-9\s\-]/g, '');
        rules.push(
          `@font-face { font-family: "${safeFamily}"; src: url("${f.url}") format("${format}"); font-display: swap; }`
        );
      }
    }
    el.textContent = rules.join('\n');
  }, [fonts]);

  const activeFonts = fonts.filter((f) => f.active);

  const handleUploadFont = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fontDataUrl || !fontFamily.trim()) {
      onNotify('Indica el nombre de la familia tipográfica y selecciona un archivo WOFF2, WOFF, TTF u OTF.');
      return;
    }
    setUploadingFont(true);
    try {
      await apiRequest('/api/admin/fitting/fonts', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          label: fontLabel.trim() || fontFamily.trim(),
          family: fontFamily.trim(),
          fontDataUrl,
          originalName: fontFileName || 'font.woff2',
        }),
      });
      setFontLabel('');
      setFontFamily('');
      setFontDataUrl('');
      setFontFileName('');
      await onRefresh();
      onNotify('Fuente cargada correctamente y lista para usar en el probador.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cargar la fuente.');
    } finally {
      setUploadingFont(false);
    }
  };

  const handleToggleFont = async (f: CustomFontRecord) => {
    try {
      await apiRequest(`/api/admin/fitting/fonts/${encodeURIComponent(f.id)}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ active: !f.active }),
      });
      await onRefresh();
      onNotify(`Tipografía "${f.label}" ${!f.active ? 'activada' : 'desactivada'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar la tipografía.');
    }
  };

  const handleDeleteFont = async (f: CustomFontRecord) => {
    if (!window.confirm(`¿Eliminar definitivamente la tipografía "${f.label}"?`)) return;
    try {
      await apiRequest(`/api/admin/fitting/fonts/${encodeURIComponent(f.id)}`, {
        method: 'DELETE',
        useAdminToken: true,
      });
      await onRefresh();
      onNotify(`Tipografía "${f.label}" eliminada.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar la tipografía.');
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await apiRequest('/api/admin/fitting/typography', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          ...config,
          enabledFontIds: fonts.filter((f) => f.active).map((f) => f.id),
        }),
      });
      await onRefresh();
      onNotify('Configuración de tipografías y textos guardada en borrador.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddPreset = () => {
    const text = newPresetText.trim();
    if (!text) return;
    const preset: FittingCustomTextPreset = {
      id: `txt-${Date.now()}`,
      text,
      active: true,
    };
    setConfig((prev) => ({ ...prev, presets: [...(prev.presets || []), preset] }));
    setNewPresetText('');
  };

  const updatePreset = (id: string, patch: Partial<FittingCustomTextPreset>) => {
    setConfig((prev) => ({
      ...prev,
      presets: (prev.presets || []).map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const removePreset = (id: string) => {
    if (!window.confirm('¿Eliminar esta frase sugerida?')) return;
    setConfig((prev) => ({
      ...prev,
      presets: (prev.presets || []).filter((p) => p.id !== id),
    }));
  };

  const sampleText =
    config.presets?.find((p) => p.active)?.text || 'Your style. Your identity. Your YES.';

  return (
    <div className="space-y-6">
      {/* Default Styling & Live Preview */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D8C1A3] pb-4">
          <div>
            <h2 className="font-serif text-2xl text-[#1A1A1A]">
              Tipografías y textos de personalización
            </h2>
            <p className="text-[12px] text-[#4F4438]">
              Configura la fuente, tamaño, color, estilos y frases sugeridas disponibles en el probador virtual.
            </p>
          </div>
          <button
            type="button"
            disabled={savingConfig}
            onClick={handleSaveConfig}
            className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingConfig ? 'Guardando...' : 'Guardar configuración'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[#4F4438]">Fuente predeterminada</span>
            <select
              value={config.defaultFontFamily}
              onChange={(e) => setConfig({ ...config, defaultFontFamily: e.target.value })}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
            >
              {activeFonts.map((f) => (
                <option key={f.id} value={f.family}>
                  {f.label} ({f.source === 'uploaded' ? (f.format || 'font').toUpperCase() : f.source === 'google' ? 'Google' : 'Sistema'})
                </option>
              ))}
              {!activeFonts.some((f) => f.family === config.defaultFontFamily) && (
                <option value={config.defaultFontFamily}>{config.defaultFontFamily}</option>
              )}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Tamaño base ({config.defaultTextSize}px)</span>
            <input
              type="range"
              min={10}
              max={48}
              value={config.defaultTextSize}
              onChange={(e) => setConfig({ ...config, defaultTextSize: Number(e.target.value) })}
              className="w-full accent-[#0B4D5C] mt-2"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Color de texto base</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={config.defaultTextColor}
                onChange={(e) => setConfig({ ...config, defaultTextColor: e.target.value })}
                className="w-10 h-9 border border-[#D8C1A3] cursor-pointer"
              />
              <input
                value={config.defaultTextColor}
                onChange={(e) => setConfig({ ...config, defaultTextColor: e.target.value })}
                className="flex-1 bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-2 font-mono text-[11.5px]"
              />
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-[#4F4438]">Alineación base</span>
            <select
              value={config.defaultTextAlign}
              onChange={(e) =>
                setConfig({ ...config, defaultTextAlign: e.target.value as FittingPrintAlign })
              }
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
            >
              <option value="left">Izquierda</option>
              <option value="center">Centro</option>
              <option value="right">Derecha</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-6 text-[12.5px]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowBold}
              onChange={(e) => setConfig({ ...config, allowBold: e.target.checked })}
            />
            Permitir estilo negrita
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowItalic}
              onChange={(e) => setConfig({ ...config, allowItalic: e.target.checked })}
            />
            Permitir estilo cursiva
          </label>
        </div>

        {/* Live Text Preview */}
        <div
          className="p-6 bg-[#FAF8F5] border border-[#D8C1A3]"
          style={{ textAlign: config.defaultTextAlign }}
        >
          <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#4F4438] mb-2">
            Vista previa tipográfica
          </p>
          <p
            style={{
              fontFamily: `"${config.defaultFontFamily}", sans-serif`,
              fontSize: `${config.defaultTextSize}px`,
              color: config.defaultTextColor,
              fontWeight: config.allowBold ? 600 : 400,
              fontStyle: config.allowItalic ? 'italic' : 'normal',
            }}
          >
            {sampleText}
          </p>
        </div>
      </div>

      {/* Upload Custom WOFF2 / WOFF / TTF / OTF Font */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div>
          <h3 className="font-serif text-xl text-[#1A1A1A]">Subir nueva fuente</h3>
          <p className="text-[12px] text-[#4F4438]">
            Compatible con archivos WOFF2, WOFF, TTF y OTF (máx. 5 MB). Se añade a la biblioteca compartida sin afectar fuentes existentes.
          </p>
        </div>

        <form onSubmit={handleUploadFont} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end text-[12.5px]">
          <label className="space-y-1">
            <span className="text-[#4F4438]">Nombre visible</span>
            <input
              value={fontLabel}
              onChange={(e) => setFontLabel(e.target.value)}
              placeholder="Ej: YES Editorial Serif"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438]">Familia CSS *</span>
            <input
              required
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
              placeholder="Ej: YesEditorial"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[#4F4438] flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Archivo de fuente *
            </span>
            <input
              type="file"
              accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setFontFileName(f.name);
                const dataUrl = await readFileAsDataUrl(f);
                setFontDataUrl(dataUrl);
                if (!fontLabel) {
                  setFontLabel(f.name.replace(/\.(woff2|woff|ttf|otf)$/i, ''));
                }
              }}
              className="w-full text-[11.5px]"
            />
            {fontFileName && <p className="text-[10.5px] font-mono text-[#4B5046] truncate">{fontFileName}</p>}
          </label>
          <button
            type="submit"
            disabled={uploadingFont}
            className="py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer disabled:opacity-50"
          >
            {uploadingFont ? 'Subiendo...' : 'Cargar fuente'}
          </button>
        </form>

        {/* Font List */}
        <div className="pt-3 border-t border-[#D8C1A3] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {fonts.map((f) => (
            <div
              key={f.id}
              className={`p-3.5 border flex items-center justify-between gap-2 ${
                f.active ? 'bg-[#FFFFFF] border-[#D8C1A3]' : 'bg-[#FAF8F5] border-[#D8C1A3] opacity-70'
              }`}
            >
              <div className="min-w-0">
                <p
                  className="text-[16px] text-[#1A1A1A] truncate"
                  style={{ fontFamily: `"${f.family}", sans-serif` }}
                >
                  {f.label}
                </p>
                <p className="text-[10.5px] font-mono text-[#4F4438]">
                  {f.source === 'uploaded' ? (f.format || 'font').toUpperCase() : f.source === 'google' ? 'Google' : 'Sistema'} · {f.active ? 'Activa' : 'Inactiva'}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title={f.active ? 'Desactivar' : 'Activar'}
                  onClick={() => handleToggleFont(f)}
                  className="p-1.5 hover:bg-[#F2ECE3] cursor-pointer"
                >
                  {f.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-[#C4512E]" />}
                </button>
                {f.source !== 'builtin' && (
                  <button
                    type="button"
                    title="Eliminar fuente"
                    onClick={() => handleDeleteFont(f)}
                    className="p-1.5 text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Customizable Text Presets */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div>
          <h3 className="font-serif text-xl text-[#1A1A1A]">Textos disponibles para personalización</h3>
          <p className="text-[12px] text-[#4F4438]">
            Frases rápidas que los clientes pueden aplicar con un clic sobre la prenda en el probador. Recuerda presionar &quot;Guardar configuración&quot;.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end text-[12.5px]">
          <label className="md:col-span-2 space-y-1">
            <span className="text-[#4F4438]">Texto del estampado *</span>
            <input
              value={newPresetText}
              onChange={(e) => setNewPresetText(e.target.value)}
              placeholder="Ej: Arte que te representa"
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2"
            />
          </label>
          <button
            type="button"
            onClick={handleAddPreset}
            className="py-2 px-4 border border-[#0B4D5C] text-[11.5px] uppercase tracking-[0.08em] flex items-center justify-center gap-1.5 hover:bg-[#FAF8F5] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Agregar frase
          </button>
        </div>

        {(config.presets || []).length === 0 ? (
          <p className="text-[12.5px] text-[#4F4438]">No hay frases sugeridas todavía.</p>
        ) : (
          <div className="space-y-2">
            {(config.presets || []).map((preset) => (
              <div
                key={preset.id}
                className="p-3.5 bg-[#FAF8F5] border border-[#D8C1A3] flex flex-wrap items-center justify-between gap-3 text-[12px]"
              >
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
                  <input
                    type="checkbox"
                    checked={preset.active}
                    onChange={(e) => updatePreset(preset.id, { active: e.target.checked })}
                  />
                  <input
                    value={preset.text}
                    onChange={(e) => updatePreset(preset.id, { text: e.target.value })}
                    className="flex-1 min-w-[160px] bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1 text-[12px]"
                    style={{ fontFamily: `"${config.defaultFontFamily}", sans-serif`, color: config.defaultTextColor }}
                  />
                </div>
                <button
                  type="button"
                  title="Eliminar frase"
                  onClick={() => removePreset(preset.id)}
                  className="p-1.5 text-[#C4512E] hover:bg-[#FBF3ED] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
