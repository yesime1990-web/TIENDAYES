import React, { useState } from 'react';
import { Check, FolderOpen, Image as ImageIcon, Send, Upload, X } from 'lucide-react';
import type { AdminOverviewData } from '../adminTypes';
import { readFileAsDataUrl } from '../adminTypes';
import { apiRequest } from '../../../lib/api';

interface VisualContentTabProps {
  data: AdminOverviewData;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
  onJumpMedia: () => void;
}

interface PendingReplacement {
  title: string;
  currentUrl: string;
  newDataUrl: string;
  filename: string;
  apply: (uploadedUrl: string, dataUrl: string) => Promise<void>;
}

export const VisualContentTab: React.FC<VisualContentTabProps> = ({
  data,
  onReload,
  onNotify,
  onStoreChanged,
  onJumpMedia,
}) => {
  const [pending, setPending] = useState<PendingReplacement | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const pickFile = (
    title: string,
    currentUrl: string,
    apply: (uploadedUrl: string, dataUrl: string) => Promise<void>
  ) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/svg+xml';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setPending({ title, currentUrl, newDataUrl: dataUrl, filename: file.name, apply });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'No se pudo leer la imagen.');
      }
    };
    input.click();
  };

  const confirmReplacement = async () => {
    if (!pending) return;
    setSaving(true);
    try {
      const uploaded = await apiRequest<{ asset: { url: string } }>('/api/admin/media', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          dataUrl: pending.newDataUrl,
          originalName: pending.filename,
          category: 'otro',
        }),
      });
      await pending.apply(uploaded.asset.url, pending.newDataUrl);
      await onReload();
      onStoreChanged();
      onNotify(`Imagen actualizada: ${pending.title}`);
      setPending(null);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? `${err.message} Se conservó la imagen anterior.`
          : 'Error al guardar. Se conservó la imagen anterior.'
      );
    } finally {
      setSaving(false);
    }
  };

  const saveDraftPatch = async (patch: Record<string, unknown>) => {
    await apiRequest('/api/admin/site/draft', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify(patch),
    });
  };

  const handlePublishDraft = async () => {
    setPublishing(true);
    try {
      await apiRequest('/api/admin/site/publish', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ label: 'Publicación desde Contenido visual' }),
      });
      await onReload();
      onStoreChanged();
      onNotify('Cambios visuales publicados en la tienda.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo publicar el borrador.');
    } finally {
      setPublishing(false);
    }
  };

  const { draftSite, collections } = data;
  const banners = draftSite.sections.filter((s) => s.type === 'promo_banner' || s.type === 'editorial_gallery');

  const ImageCard: React.FC<{
    label: string;
    subtitle: string;
    url?: string;
    darkBg?: boolean;
    onChange: () => void;
  }> = ({ label, subtitle, url, darkBg, onChange }) => (
    <div className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col">
      <div
        className={`aspect-[16/10] flex items-center justify-center overflow-hidden border-b border-[#D8C1A3] ${
          darkBg ? 'bg-[#0B4D5C]' : 'bg-[#FAF8F5]'
        }`}
      >
        {url ? (
          <img
            src={url}
            alt={label}
            className="w-full h-full object-contain p-2"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="text-center text-[#9E978B] p-4">
            <ImageIcon className="w-7 h-7 mx-auto mb-1 opacity-50" />
            <p className="text-[11px] font-mono">Sin imagen</p>
          </div>
        )}
      </div>
      <div className="p-4 flex flex-col flex-1 justify-between gap-3">
        <div>
          <p className="font-medium text-[13.5px] text-[#1A1A1A]">{label}</p>
          <p className="text-[11.5px] text-[#4F4438] mt-0.5">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onChange}
          className="w-full py-2.5 px-3 bg-[#0B4D5C] text-[#F6E8D4] text-[11px] font-mono uppercase tracking-[0.12em] flex items-center justify-center gap-2 hover:bg-[#083A45] cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Cambiar imagen
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-9">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Gestión unificada de activos · Borrador seguro
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">
            Contenido visual de mi tienda
          </h1>
          <p className="text-[13px] text-[#4F4438] mt-1">
            Cada cambio de logo, portada o banner se guarda primero en borrador hasta que autorices publicarlo. Si falla la carga, se conserva la imagen anterior.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onJumpMedia}
            className="px-4 py-2.5 border border-[#D8C1A3] text-[12px] flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Biblioteca multimedia
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublishDraft}
            className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {publishing ? 'Publicando...' : 'Publicar cambios visuales'}
          </button>
        </div>
      </div>

      {/* Logotipos & Favicon */}
      <section className="space-y-3">
        <h2 className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Logotipo y favicon
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <ImageCard
            label="Logotipo para fondos claros"
            subtitle="Encabezado y secciones claras"
            url={draftSite.theme.logoLightUrl}
            onChange={() =>
              pickFile('Logotipo (fondo claro)', draftSite.theme.logoLightUrl, async (url) => {
                await saveDraftPatch({ theme: { ...draftSite.theme, logoLightUrl: url } });
              })
            }
          />
          <ImageCard
            label="Logotipo para fondos oscuros"
            subtitle="Pie de página y panel oscuro"
            url={draftSite.theme.logoDarkUrl}
            darkBg
            onChange={() =>
              pickFile('Logotipo (fondo oscuro)', draftSite.theme.logoDarkUrl, async (url) => {
                await saveDraftPatch({ theme: { ...draftSite.theme, logoDarkUrl: url } });
              })
            }
          />
          <ImageCard
            label="Favicon de la tienda"
            subtitle="Ícono pequeño de la pestaña del navegador"
            url={draftSite.theme.faviconUrl}
            onChange={() =>
              pickFile('Favicon de la tienda', draftSite.theme.faviconUrl || '', async (url) => {
                await saveDraftPatch({ theme: { ...draftSite.theme, faviconUrl: url } });
              })
            }
          />
        </div>
      </section>

      {/* Portada */}
      <section className="space-y-3">
        <h2 className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Portada principal (escritorio y celular)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <ImageCard
            label="Portada izquierda (escritorio)"
            subtitle={draftSite.hero.leftImageTitle || 'Panel principal izquierdo'}
            url={draftSite.hero.leftImageUrl}
            onChange={() =>
              pickFile('Portada izquierda', draftSite.hero.leftImageUrl, async (url) => {
                await saveDraftPatch({ hero: { ...draftSite.hero, leftImageUrl: url } });
              })
            }
          />
          <ImageCard
            label="Portada derecha (escritorio)"
            subtitle={draftSite.hero.rightImageTitle || 'Panel principal derecho'}
            url={draftSite.hero.rightImageUrl}
            onChange={() =>
              pickFile('Portada derecha', draftSite.hero.rightImageUrl, async (url) => {
                await saveDraftPatch({ hero: { ...draftSite.hero, rightImageUrl: url } });
              })
            }
          />
          <ImageCard
            label="Portada para celular"
            subtitle="Versión optimizada para pantallas móviles"
            url={draftSite.hero.mobileImageUrl}
            onChange={() =>
              pickFile('Portada móvil', draftSite.hero.mobileImageUrl || '', async (url) => {
                await saveDraftPatch({ hero: { ...draftSite.hero, mobileImageUrl: url } });
              })
            }
          />
        </div>
      </section>

      {/* Banners */}
      <section className="space-y-3">
        <h2 className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Banners promocionales y galerías ({banners.length})
        </h2>
        {banners.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 text-[13px] text-[#4F4438]">
            No hay banners creados aún. Puedes añadir banners en «Portada y banners» y gestionarlos desde aquí.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {banners.map((sec) => (
              <ImageCard
                key={sec.id}
                label={sec.label || sec.title || 'Banner'}
                subtitle={sec.title || sec.eyebrow || sec.type}
                url={sec.imageUrl}
                onChange={() =>
                  pickFile(sec.label || 'Banner', sec.imageUrl || '', async (url) => {
                    const updatedSections = draftSite.sections.map((s) =>
                      s.id === sec.id ? { ...s, imageUrl: url } : s
                    );
                    await saveDraftPatch({ sections: updatedSections });
                  })
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Colecciones */}
      <section className="space-y-3">
        <h2 className="text-[11.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
          Portadas de colecciones ({collections.length})
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {collections.map((col) => (
            <ImageCard
              key={col.id}
              label={col.name}
              subtitle={col.active ? 'Activa en tienda' : 'Oculta'}
              url={col.coverImage}
              onChange={() =>
                pickFile(`Portada de ${col.name}`, col.coverImage, async (url) => {
                  await apiRequest(`/api/admin/collections/${col.id}`, {
                    method: 'PUT',
                    useAdminToken: true,
                    body: JSON.stringify({ coverImage: url }),
                  });
                })
              }
            />
          ))}
        </div>
      </section>

      {/* Confirmation Preview Modal */}
      {pending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/65">
          <div className="w-full max-w-2xl bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[#D8C1A3] pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#1A1A1A]">Confirmar cambio de imagen</h3>
                <p className="text-[12px] text-[#4F4438]">{pending.title} · {pending.filename}</p>
              </div>
              <button type="button" onClick={() => !saving && setPending(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-mono uppercase text-[#4F4438]">Imagen anterior</p>
                <div className="aspect-[4/3] bg-[#FAF8F5] border border-[#D8C1A3] flex items-center justify-center overflow-hidden">
                  {pending.currentUrl ? (
                    <img src={pending.currentUrl} alt="Anterior" className="w-full h-full object-contain p-2" />
                  ) : (
                    <span className="text-[11px] text-[#9E978B]">Sin imagen previa</span>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-mono uppercase text-[#1A1A1A]">Nueva imagen</p>
                <div className="aspect-[4/3] bg-[#FAF8F5] border-2 border-[#0B4D5C] flex items-center justify-center overflow-hidden">
                  <img src={pending.newDataUrl} alt="Nueva" className="w-full h-full object-contain p-2" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#D8C1A3]">
              <button
                type="button"
                disabled={saving}
                onClick={() => setPending(null)}
                className="px-4 py-2 border border-[#D8C1A3] text-[12px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={confirmReplacement}
                className="px-5 py-2 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.1em] flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Guardando...' : 'Confirmar y guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
