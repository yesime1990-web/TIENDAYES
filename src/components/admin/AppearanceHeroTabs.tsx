import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  History,
  Plus,
  Rocket,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { HeroConfig, PageSectionConfig, PageSectionType, ThemeConfig } from '../../types';
import { apiRequest } from '../../lib/api';
import { readFileAsDataUrl, type AdminOverviewData } from './adminTypes';

interface AppearanceHeroProps {
  data: AdminOverviewData;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

export const AppearanceEditorTab: React.FC<AppearanceHeroProps> = ({
  data,
  onReload,
  onNotify,
  onStoreChanged,
}) => {
  const [theme, setTheme] = useState<ThemeConfig>(data.draftSite.theme);
  const [newThemeName, setNewThemeName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTheme(data.draftSite.theme);
  }, [data.draftSite.theme]);

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/admin/site/draft', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ theme }),
      });
      await onReload();
      onNotify('Borrador visual guardado. Pulsa "Publicar cambios" para aplicarlo a la tienda.');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Error guardando borrador.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/admin/site/draft', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ theme }),
      });
      await apiRequest('/api/admin/site/publish', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ label: `Tema: ${theme.name}` }),
      });
      await onReload();
      onStoreChanged();
      onNotify('Cambios de apariencia publicados en la tienda pública.');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Error al publicar.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreset = async () => {
    if (!newThemeName.trim()) return;
    await apiRequest('/api/admin/themes', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ ...theme, name: newThemeName.trim() }),
    });
    setNewThemeName('');
    await onReload();
    onNotify('Tema personalizado guardado en la galería.');
  };

  const handleRollback = async (versionId: string) => {
    await apiRequest(`/api/admin/site/rollback/${versionId}`, {
      method: 'POST',
      useAdminToken: true,
    });
    await onReload();
    onStoreChanged();
    onNotify('Tienda restaurada a la versión seleccionada.');
  };

  const handleUploadLogo = async (field: 'logoDarkUrl' | 'logoLightUrl', file: File) => {
    const dataUrl = await readFileAsDataUrl(file);
    const res = await apiRequest<{ asset: { url: string } }>('/api/admin/media', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ dataUrl, originalName: file.name, folder: 'Identidad' }),
    });
    setTheme((prev) => ({ ...prev, [field]: res.asset.url }));
    onNotify('Logo cargado. Guarda y publica para aplicarlo.');
  };

  const radiusClass =
    theme.buttonStyle === 'rounded'
      ? 'rounded-full'
      : theme.buttonStyle === 'soft'
      ? 'rounded-md'
      : 'rounded-none';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Editor visual en tiempo real
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">
            Apariencia de la tienda
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveDraft}
            className="px-5 py-2.5 border border-[#0B4D5C] text-[12px] tracking-[0.1em] uppercase flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handlePublish}
            className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.1em] uppercase flex items-center gap-2 cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5" />
            Publicar cambios
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 space-y-3">
        <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438]">
          Estilos visuales predefinidos y guardados
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.savedThemes.map((t) => (
            <button
              key={t.id || t.name}
              type="button"
              onClick={() => setTheme({ ...t })}
              className={`p-3.5 border text-left transition-colors cursor-pointer ${
                theme.name === t.name ? 'border-[#0B4D5C] bg-[#FAF8F5]' : 'border-[#D8C1A3] hover:border-[#0B4D5C]'
              }`}
            >
              <div className="flex gap-1.5 mb-2">
                {[t.bgColor, t.surfaceColor, t.inkColor, t.accentColor].map((c, idx) => (
                  <span key={idx} className="w-5 h-5 border border-[#D8C1A3]" style={{ backgroundColor: c }} />
                ))}
              </div>
              <p className="text-[12.5px] font-medium text-[#1A1A1A]">{t.name}</p>
              <p className="text-[11px] text-[#4F4438]">{t.headingFont} · {t.bodyFont}</p>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <input
            value={newThemeName}
            onChange={(e) => setNewThemeName(e.target.value)}
            placeholder="Guardar configuración actual como nuevo tema..."
            className="flex-1 min-w-[220px] bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2 text-[13px]"
          />
          <button
            type="button"
            onClick={handleSavePreset}
            className="px-4 py-2 border border-[#0B4D5C] text-[12px] uppercase tracking-[0.08em] cursor-pointer"
          >
            Guardar tema
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls */}
        <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {([
              ['bgColor', 'Fondo principal'],
              ['surfaceColor', 'Superficie / Ivory'],
              ['inkColor', 'Texto principal'],
              ['mutedInkColor', 'Texto secundario'],
              ['accentColor', 'Color acento'],
              ['buttonBgColor', 'Fondo botón'],
              ['buttonTextColor', 'Texto botón'],
              ['borderColor', 'Bordes'],
            ] as const).map(([field, label]) => (
              <label key={field} className="space-y-1.5 text-[11.5px] text-[#4F4438]">
                <span className="block">{label}</span>
                <div className="flex items-center gap-2 border border-[#D8C1A3] bg-[#FAF8F5] p-1">
                  <input
                    type="color"
                    value={theme[field]}
                    onChange={(e) => setTheme((prev) => ({ ...prev, [field]: e.target.value }))}
                    className="w-7 h-7 cursor-pointer"
                  />
                  <span className="font-mono text-[10.5px]">{theme[field]}</span>
                </div>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#D8C1A3]">
            <label className="text-[12px] space-y-1.5">
              <span className="text-[#4F4438] uppercase tracking-[0.08em] text-[11px]">Tipografía títulos</span>
              <select
                value={theme.headingFont}
                onChange={(e) => setTheme((p) => ({ ...p, headingFont: e.target.value as ThemeConfig['headingFont'] }))}
                className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
              >
                <option value="Cormorant Garamond">Cormorant Garamond</option>
                <option value="Playfair Display">Playfair Display</option>
                <option value="Manrope">Manrope</option>
              </select>
            </label>
            <label className="text-[12px] space-y-1.5">
              <span className="text-[#4F4438] uppercase tracking-[0.08em] text-[11px]">Tipografía cuerpo</span>
              <select
                value={theme.bodyFont}
                onChange={(e) => setTheme((p) => ({ ...p, bodyFont: e.target.value as ThemeConfig['bodyFont'] }))}
                className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
              >
                <option value="Manrope">Manrope</option>
                <option value="Inter">Inter</option>
                <option value="IBM Plex Mono">IBM Plex Mono</option>
              </select>
            </label>
            <label className="text-[12px] space-y-1.5">
              <span className="text-[#4F4438] uppercase tracking-[0.08em] text-[11px]">Escala títulos</span>
              <select
                value={theme.titleScale}
                onChange={(e) => setTheme((p) => ({ ...p, titleScale: e.target.value as ThemeConfig['titleScale'] }))}
                className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
              >
                <option value="compact">Compacta</option>
                <option value="normal">Normal</option>
                <option value="editorial">Editorial amplia</option>
              </select>
            </label>
            <label className="text-[12px] space-y-1.5">
              <span className="text-[#4F4438] uppercase tracking-[0.08em] text-[11px]">Estilo de botones</span>
              <select
                value={theme.buttonStyle}
                onChange={(e) => setTheme((p) => ({ ...p, buttonStyle: e.target.value as ThemeConfig['buttonStyle'] }))}
                className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
              >
                <option value="sharp">Rectos editoriales</option>
                <option value="soft">Suaves (6px)</option>
                <option value="rounded">Redondeados</option>
              </select>
            </label>
            <label className="text-[12px] space-y-1.5 sm:col-span-2">
              <span className="text-[#4F4438] uppercase tracking-[0.08em] text-[11px]">Densidad de espacios</span>
              <select
                value={theme.spacingDensity}
                onChange={(e) => setTheme((p) => ({ ...p, spacingDensity: e.target.value as ThemeConfig['spacingDensity'] }))}
                className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
              >
                <option value="compact">Compacto</option>
                <option value="balanced">Equilibrado</option>
                <option value="airy">Amplio galería</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#D8C1A3]">
            <label className="text-[12px] space-y-1.5">
              <span className="text-[#4F4438] block">Logo para fondo claro</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => e.target.files?.[0] && handleUploadLogo('logoLightUrl', e.target.files[0])}
                className="text-[11.5px]"
              />
            </label>
            <label className="text-[12px] space-y-1.5">
              <span className="text-[#4F4438] block">Logo para fondo oscuro</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => e.target.files?.[0] && handleUploadLogo('logoDarkUrl', e.target.files[0])}
                className="text-[11.5px]"
              />
            </label>
          </div>
        </div>

        {/* Live Preview Card */}
        <div className="lg:col-span-5 space-y-5">
          <div
            className="border p-7 space-y-5 transition-colors"
            style={{
              backgroundColor: theme.bgColor,
              borderColor: theme.borderColor,
              color: theme.inkColor,
              fontFamily: `"${theme.bodyFont}", sans-serif`,
            }}
          >
            <p className="text-[10px] uppercase tracking-[0.18em]" style={{ color: theme.mutedInkColor }}>
              Vista previa de apariencia
            </p>
            <div className="p-5 border" style={{ backgroundColor: theme.surfaceColor, borderColor: theme.borderColor }}>
              <h3
                className={theme.titleScale === 'editorial' ? 'text-4xl' : theme.titleScale === 'normal' ? 'text-3xl' : 'text-2xl'}
                style={{ fontFamily: `"${theme.headingFont}", serif` }}
              >
                YES — Want It, Own It.
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed" style={{ color: theme.mutedInkColor }}>
                Arte que puedes vestir. Así se verán los títulos, botones y superficies en tu tienda pública.
              </p>
              <button
                type="button"
                className={`mt-5 px-6 py-2.5 text-[11px] uppercase tracking-[0.12em] ${radiusClass}`}
                style={{ backgroundColor: theme.buttonBgColor, color: theme.buttonTextColor }}
              >
                Descubrir colecciones
              </button>
            </div>
          </div>

          {/* Rollback Versions */}
          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[#4F4438]">
              <History className="w-3.5 h-3.5" />
              Versiones anteriores publicadas
            </div>
            {data.siteVersions.length === 0 ? (
              <p className="text-[12px] text-[#4F4438]">Las copias se crean automáticamente al publicar.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {data.siteVersions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-2 text-[12px] py-1.5 border-b border-[#D8C1A3]">
                    <div className="min-w-0">
                      <p className="truncate text-[#1A1A1A]">{v.label}</p>
                      <p className="text-[10.5px] font-mono text-[#4F4438]">
                        {v.actor} · {new Date(v.createdAt).toLocaleString('es-CO')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRollback(v.id)}
                      className="text-[11px] underline underline-offset-4 text-[#1A1A1A] shrink-0 cursor-pointer"
                    >
                      Restaurar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const HeroSectionsTab: React.FC<AppearanceHeroProps> = ({
  data,
  onReload,
  onNotify,
  onStoreChanged,
}) => {
  const [hero, setHero] = useState<HeroConfig>(data.draftSite.hero);
  const [sections, setSections] = useState<PageSectionConfig[]>(data.draftSite.sections);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setHero(data.draftSite.hero);
    setSections(data.draftSite.sections);
  }, [data.draftSite.hero, data.draftSite.sections]);

  const uploadMedia = async (file: File): Promise<string> => {
    const dataUrl = await readFileAsDataUrl(file);
    const res = await apiRequest<{ asset: { url: string } }>('/api/admin/media', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ dataUrl, originalName: file.name, folder: 'Portadas' }),
    });
    return res.asset.url;
  };

  const handleSave = async (publish: boolean) => {
    setSaving(true);
    try {
      await apiRequest('/api/admin/site/draft', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ hero, sections }),
      });
      if (publish) {
        await apiRequest('/api/admin/site/publish', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify({ label: 'Portada y secciones actualizadas' }),
        });
        onStoreChanged();
      }
      await onReload();
      onNotify(
        publish
          ? 'Portada y secciones publicadas en la tienda.'
          : 'Borrador de portada y secciones guardado.'
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Error guardando portada.');
    } finally {
      setSaving(false);
    }
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const next = [...sections];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setSections(next);
  };

  const addCustomSection = (type: PageSectionType) => {
    const labelMap: Record<string, string> = {
      promo_banner: 'Banner promocional',
      editorial_gallery: 'Galería editorial',
      testimonials: 'Testimonios',
      newsletter: 'Newsletter',
    };
    setSections((prev) => [
      ...prev,
      {
        id: `sec-${Date.now()}`,
        type,
        label: labelMap[type] || 'Sección personalizada',
        visible: true,
        eyebrow: type === 'promo_banner' ? 'Edición especial' : 'Comunidad YES',
        title: type === 'promo_banner' ? 'Nueva cápsula disponible' : 'Voces de quienes visten YES',
        subtitle:
          type === 'promo_banner'
            ? 'Descubre diseños exclusivos de autor por tiempo limitado.'
            : 'Comparte tu look con nosotros.',
        ctaLabel: 'Explorar ahora',
        ctaTarget: 'catalogo',
        bgColor: '#0E0E0D',
        textColor: '#FAFAFA',
      },
    ]);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Banners, videos y orden modular
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">
            Portada y secciones
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="px-5 py-2.5 border border-[#0B4D5C] text-[12px] uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5" />
            Publicar cambios
          </button>
        </div>
      </div>

      {/* Hero Config */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
        <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">Portada principal (Hero)</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="text-[12px] space-y-1">
            <span className="text-[#4F4438]">Diseño de portada</span>
            <select
              value={hero.layout}
              onChange={(e) => setHero((h) => ({ ...h, layout: e.target.value as HeroConfig['layout'] }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
            >
              <option value="diptych">Díptico editorial (2 fotos)</option>
              <option value="full_bleed">Pantalla completa / Video</option>
              <option value="editorial_center">Editorial centrado</option>
            </select>
          </label>
          <label className="text-[12px] space-y-1">
            <span className="text-[#4F4438]">Posición texto</span>
            <select
              value={hero.textPosition}
              onChange={(e) => setHero((h) => ({ ...h, textPosition: e.target.value as 'left' | 'center' }))}
              className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
            >
              <option value="left">Izquierda</option>
              <option value="center">Centrado</option>
            </select>
          </label>
          <label className="text-[12px] space-y-1">
            <span className="text-[#4F4438]">Opacidad overlay ({hero.overlayOpacity}%)</span>
            <input
              type="range"
              min={0}
              max={85}
              value={hero.overlayOpacity}
              onChange={(e) => setHero((h) => ({ ...h, overlayOpacity: Number(e.target.value) }))}
              className="w-full accent-[#0B4D5C] mt-2"
            />
          </label>
          <input
            value={hero.eyebrow}
            onChange={(e) => setHero((h) => ({ ...h, eyebrow: e.target.value }))}
            placeholder="Subtítulo superior"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.titleLine1}
            onChange={(e) => setHero((h) => ({ ...h, titleLine1: e.target.value }))}
            placeholder="Título principal"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.titleLine2}
            onChange={(e) => setHero((h) => ({ ...h, titleLine2: e.target.value }))}
            placeholder="Slogan cursiva"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.description}
            onChange={(e) => setHero((h) => ({ ...h, description: e.target.value }))}
            placeholder="Descripción"
            className="md:col-span-2 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.promoTag || ''}
            onChange={(e) => setHero((h) => ({ ...h, promoTag: e.target.value }))}
            placeholder="Etiqueta promo opcional (ej: NEW DROP)"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.primaryCtaLabel}
            onChange={(e) => setHero((h) => ({ ...h, primaryCtaLabel: e.target.value }))}
            placeholder="Botón principal"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.primaryCtaTarget}
            onChange={(e) => setHero((h) => ({ ...h, primaryCtaTarget: e.target.value }))}
            placeholder="Destino (colecciones / catalogo)"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
          <input
            value={hero.secondaryCtaLabel}
            onChange={(e) => setHero((h) => ({ ...h, secondaryCtaLabel: e.target.value }))}
            placeholder="Botón secundario"
            className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#D8C1A3] text-[12px]">
          <label className="space-y-1.5">
            <span className="font-medium block">Imagen izquierda (Escritorio)</span>
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const url = await uploadMedia(f);
                  setHero((h) => ({ ...h, leftImageUrl: url }));
                  onNotify('Imagen izquierda cargada.');
                }
              }}
              className="text-[11px] w-full"
            />
          </label>
          <label className="space-y-1.5">
            <span className="font-medium block">Imagen derecha (Escritorio)</span>
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const url = await uploadMedia(f);
                  setHero((h) => ({ ...h, rightImageUrl: url }));
                  onNotify('Imagen derecha cargada.');
                }
              }}
              className="text-[11px] w-full"
            />
          </label>
          <label className="space-y-1.5">
            <span className="font-medium block">Imagen versión móvil</span>
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const url = await uploadMedia(f);
                  setHero((h) => ({ ...h, mobileImageUrl: url }));
                  onNotify('Imagen móvil cargada.');
                }
              }}
              className="text-[11px] w-full"
            />
          </label>
          <label className="space-y-1.5">
            <span className="font-medium block flex items-center gap-1">
              <Upload className="w-3 h-3" /> Video campaña (MP4/WEBM)
            </span>
            <input
              type="file"
              accept="video/mp4,video/webm"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const url = await uploadMedia(f);
                  setHero((h) => ({ ...h, videoUrl: url }));
                  onNotify('Video de campaña cargado.');
                }
              }}
              className="text-[11px] w-full"
            />
          </label>
        </div>
      </div>

      {/* Sections Builder */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">
            Secciones de la página principal (orden y visibilidad)
          </p>
          <div className="flex flex-wrap gap-2">
            {([
              ['promo_banner', '+ Banner promo'],
              ['editorial_gallery', '+ Galería editorial'],
              ['testimonials', '+ Testimonios'],
              ['newsletter', '+ Newsletter'],
            ] as const).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => addCustomSection(t)}
                className="px-3 py-1.5 border border-[#D8C1A3] hover:border-[#0B4D5C] text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                {label.replace('+ ', '')}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {sections.map((sec, idx) => (
            <div key={sec.id} className="border border-[#D8C1A3] bg-[#FAF8F5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] text-[#4F4438] w-5">{idx + 1}.</span>
                  <div>
                    <p className="text-[13px] font-medium text-[#1A1A1A]">{sec.label}</p>
                    <p className="text-[10.5px] font-mono uppercase text-[#4F4438]">{sec.type}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    className="p-1.5 border border-[#D8C1A3] bg-[#FFFFFF] cursor-pointer"
                    aria-label="Subir sección"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    className="p-1.5 border border-[#D8C1A3] bg-[#FFFFFF] cursor-pointer"
                    aria-label="Bajar sección"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSections((prev) =>
                        prev.map((s) => (s.id === sec.id ? { ...s, visible: !s.visible } : s))
                      )
                    }
                    className="px-2.5 py-1.5 border border-[#D8C1A3] bg-[#FFFFFF] text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    {sec.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {sec.visible ? 'Visible' : 'Oculta'}
                  </button>
                  {['promo_banner', 'editorial_gallery', 'testimonials', 'newsletter'].includes(sec.type) && (
                    <button
                      type="button"
                      onClick={() => setSections((prev) => prev.filter((s) => s.id !== sec.id))}
                      className="p-1.5 text-[#C4512E] cursor-pointer"
                      aria-label="Eliminar sección"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {['promo_banner', 'editorial_gallery', 'testimonials', 'newsletter'].includes(sec.type) && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-[#D8C1A3]">
                  <input
                    value={sec.title || ''}
                    onChange={(e) =>
                      setSections((prev) => prev.map((s) => (s.id === sec.id ? { ...s, title: e.target.value } : s)))
                    }
                    placeholder="Título de la sección"
                    className="bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[12.5px]"
                  />
                  <input
                    value={sec.subtitle || ''}
                    onChange={(e) =>
                      setSections((prev) => prev.map((s) => (s.id === sec.id ? { ...s, subtitle: e.target.value } : s)))
                    }
                    placeholder="Subtítulo o mensaje"
                    className="bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[12.5px]"
                  />
                  <div className="flex gap-2">
                    <input
                      value={sec.ctaLabel || ''}
                      onChange={(e) =>
                        setSections((prev) => prev.map((s) => (s.id === sec.id ? { ...s, ctaLabel: e.target.value } : s)))
                      }
                      placeholder="Texto botón"
                      className="flex-1 bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[12.5px]"
                    />
                    <input
                      type="color"
                      value={sec.bgColor || '#0E0E0D'}
                      onChange={(e) =>
                        setSections((prev) => prev.map((s) => (s.id === sec.id ? { ...s, bgColor: e.target.value } : s)))
                      }
                      className="w-9 h-9 border border-[#D8C1A3] cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
