import React, { useState } from 'react';
import {
  AlertTriangle,
  DatabaseBackup,
  Download,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ALL_ADMIN_PERMISSIONS,
  type AdminPermission,
  type AdminRole,
  type CustomPage,
  type FooterConfig,
  type GeneralStoreSettings,
  type MediaAsset,
  type NavLinkConfig,
  type SeoConfig,
} from '../../types';
import { apiRequest, getAdminToken, resolveApiUrl } from '../../lib/api';
import { formatBytes } from '../../lib/format';
import { PERMISSION_LABELS, readFileAsDataUrl, type AdminOverviewData } from './adminTypes';

interface SysProps {
  data: AdminOverviewData;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

export const MediaLibraryTab: React.FC<SysProps> = ({ data, onReload, onNotify }) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'video' | 'vector'>('all');
  const [folder, setFolder] = useState('General');
  const [conflictAsset, setConflictAsset] = useState<{ asset: MediaAsset; usages: string[] } | null>(null);

  const filtered = data.mediaLibrary.filter((m) => {
    if (typeFilter !== 'all' && m.type !== typeFilter) return false;
    if (search.trim() && !`${m.originalName} ${m.folder}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const handleUpload = async (file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await apiRequest('/api/admin/media', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ dataUrl, originalName: file.name, folder }),
      });
      await onReload();
      onNotify(`Archivo "${file.name}" cargado en biblioteca.`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Error cargando archivo.');
    }
  };

  const handleDelete = async (asset: MediaAsset, force = false) => {
    try {
      await apiRequest(`/api/admin/media/${asset.id}${force ? '?force=true' : ''}`, {
        method: 'DELETE',
        useAdminToken: true,
      });
      setConflictAsset(null);
      await onReload();
      onNotify('Archivo eliminado de la biblioteca.');
    } catch (err) {
      const typed = err as Error & { status?: number; payload?: { usages?: string[] } };
      if (typed.status === 409 && typed.payload?.usages) {
        setConflictAsset({ asset, usages: typed.payload.usages });
      } else {
        onNotify(typed.message);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Biblioteca de medios ({data.mediaLibrary.length})</h1>
      </div>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar archivo o carpeta..." className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[12.5px]" />
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | 'image' | 'video' | 'vector')} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[12.5px]">
            <option value="all">Todos</option>
            <option value="image">Imágenes</option>
            <option value="video">Videos</option>
            <option value="vector">Vectores SVG</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Carpeta" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[12px] w-32" />
          <label className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Subir archivo
            <input type="file" accept="image/*,video/mp4,video/webm" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])} className="hidden" />
          </label>
        </div>
      </div>

      {conflictAsset && (
        <div className="bg-[#FBF3ED] border border-[#C99B79] p-5 space-y-3 text-[13px] text-[#5C3016]">
          <p className="font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            Advertencia: "{conflictAsset.asset.originalName}" está en uso en:
          </p>
          <ul className="list-disc pl-5 text-[12px]">
            {conflictAsset.usages.map((u, i) => <li key={i}>{u}</li>)}
          </ul>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConflictAsset(null)} className="px-4 py-1.5 border border-[#C99B79] text-[12px] cursor-pointer">Cancelar</button>
            <button type="button" onClick={() => handleDelete(conflictAsset.asset, true)} className="px-4 py-1.5 bg-[#C4512E] text-white text-[12px] cursor-pointer">Eliminar de todas formas</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {filtered.map((m) => (
          <div key={m.id} className="bg-[#FFFFFF] border border-[#D8C1A3] flex flex-col justify-between overflow-hidden">
            <div className="aspect-square bg-[#F2ECE3] overflow-hidden flex items-center justify-center">
              {m.type === 'video' ? (
                <video src={m.url} className="w-full h-full object-cover" muted />
              ) : (
                <img src={m.url} alt={m.originalName} className="w-full h-full object-cover" />
              )}
            </div>
            <div className="p-3 space-y-1 text-[11.5px]">
              <p className="font-medium text-[#1A1A1A] truncate">{m.originalName}</p>
              <p className="text-[#4F4438] font-mono text-[10px]">{m.folder} · {formatBytes(m.sizeBytes)}</p>
              <p className="text-[#4F4438] font-mono text-[10px]">En uso: {m.usageCount || 0} sitios</p>
              <div className="flex items-center justify-between pt-1.5 border-t border-[#D8C1A3]">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(m.url);
                    onNotify('URL copiada al portapapeles.');
                  }}
                  className="text-[10.5px] underline cursor-pointer"
                >
                  Copiar URL
                </button>
                {!m.isSystemAsset && (
                  <button type="button" onClick={() => handleDelete(m)} className="text-[#C4512E] cursor-pointer" aria-label="Eliminar">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const MenusPagesTab: React.FC<SysProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const [navLinks, setNavLinks] = useState<NavLinkConfig[]>(data.draftSite.navLinks);
  const [footer, setFooter] = useState<FooterConfig>(data.draftSite.footer);
  const [pageForm, setPageForm] = useState({ title: '', category: 'info' as CustomPage['category'], content: '' });

  const saveMenuFooter = async () => {
    await apiRequest('/api/admin/site/draft', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ navLinks, footer }),
    });
    await apiRequest('/api/admin/site/publish', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ label: 'Menú y pie de página actualizados' }),
    });
    await onReload();
    onStoreChanged();
    onNotify('Menú y pie de página publicados.');
  };

  const createPage = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/admin/pages', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(pageForm),
    });
    setPageForm({ title: '', category: 'info', content: '' });
    await onReload();
    onStoreChanged();
    onNotify('Nueva página informativa publicada.');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Menús, pie de página y páginas</h1>
        <button type="button" onClick={saveMenuFooter} className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer">
          <Save className="w-3.5 h-3.5" /> Publicar menú y pie
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438]">Navegación principal</p>
            <button type="button" onClick={() => setNavLinks((p) => [...p, { id: `nav-${Date.now()}`, label: 'Nuevo enlace', target: 'catalogo', visible: true }])} className="text-[11px] underline flex items-center gap-1 cursor-pointer">
              <Plus className="w-3 h-3" /> Añadir enlace
            </button>
          </div>
          {navLinks.map((lnk, idx) => (
            <div key={lnk.id} className="flex items-center gap-2">
              <input value={lnk.label} onChange={(e) => setNavLinks((p) => p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} className="flex-1 bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-1.5 text-[12.5px]" />
              <input value={lnk.target} onChange={(e) => setNavLinks((p) => p.map((x, i) => (i === idx ? { ...x, target: e.target.value } : x)))} className="w-28 bg-[#FAF8F5] border border-[#D8C1A3] px-2.5 py-1.5 text-[12px] font-mono" />
              <button type="button" onClick={() => setNavLinks((p) => p.map((x, i) => (i === idx ? { ...x, visible: !x.visible } : x)))} className="text-[11px] underline cursor-pointer">
                {lnk.visible ? 'Sí' : 'No'}
              </button>
              <button type="button" onClick={() => setNavLinks((p) => p.filter((_, i) => i !== idx))} className="text-[#C4512E] cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>

        <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-3 text-[12.5px]">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438]">Textos del pie de página</p>
          <textarea value={footer.aboutText} onChange={(e) => setFooter((f) => ({ ...f, aboutText: e.target.value }))} rows={2} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" placeholder="Descripción de marca" />
          <textarea value={footer.legalText} onChange={(e) => setFooter((f) => ({ ...f, legalText: e.target.value }))} rows={2} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" placeholder="Texto legal / propiedad" />
          <input value={footer.copyrightText} onChange={(e) => setFooter((f) => ({ ...f, copyrightText: e.target.value }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2" placeholder="Copyright" />
        </div>
      </div>

      <form onSubmit={createPage} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-3">
        <p className="text-[11px] uppercase tracking-[0.12em] text-[#4F4438]">Crear nueva página informativa / política</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input required value={pageForm.title} onChange={(e) => setPageForm((p) => ({ ...p, title: e.target.value }))} placeholder="Título (ej: Guía de cuidado)" className="md:col-span-2 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
          <select value={pageForm.category} onChange={(e) => setPageForm((p) => ({ ...p, category: e.target.value as CustomPage['category'] }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
            <option value="info">Información</option>
            <option value="legal">Política / Legal</option>
            <option value="envios">Envíos</option>
            <option value="editorial">Editorial</option>
          </select>
        </div>
        <textarea required value={pageForm.content} onChange={(e) => setPageForm((p) => ({ ...p, content: e.target.value }))} rows={4} placeholder="Contenido de la página..." className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <button type="submit" className="px-5 py-2 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.1em] cursor-pointer">
          Publicar página
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.pages.map((pg) => (
          <div key={pg.id} className="bg-[#FFFFFF] border border-[#D8C1A3] p-5 flex justify-between gap-4">
            <div>
              <p className="text-[10.5px] font-mono uppercase text-[#4F4438]">{pg.category} · /{pg.slug}</p>
              <p className="font-medium text-[#1A1A1A]">{pg.title}</p>
              <p className="text-[12px] text-[#4F4438] mt-1 line-clamp-2">{pg.content}</p>
            </div>
            <button type="button" onClick={async () => { await apiRequest(`/api/admin/pages/${pg.id}`, { method: 'DELETE', useAdminToken: true }); await onReload(); onStoreChanged(); }} className="text-[#C4512E] shrink-0 cursor-pointer">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SeoMarketingTab: React.FC<SysProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const [seo, setSeo] = useState<SeoConfig>(data.draftSite.seo);

  const handleSave = async () => {
    await apiRequest('/api/admin/site/draft', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ seo }),
    });
    await apiRequest('/api/admin/site/publish', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ label: 'Configuración SEO actualizada' }),
    });
    await onReload();
    onStoreChanged();
    onNotify('Configuración SEO y analítica publicada.');
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">SEO y marketing</h1>
      </div>
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <input value={seo.title} onChange={(e) => setSeo((s) => ({ ...s, title: e.target.value }))} placeholder="Título SEO principal" className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
        <textarea value={seo.description} onChange={(e) => setSeo((s) => ({ ...s, description: e.target.value }))} rows={3} placeholder="Descripción meta SEO" className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
        <input value={seo.keywords} onChange={(e) => setSeo((s) => ({ ...s, keywords: e.target.value }))} placeholder="Palabras clave separadas por comas" className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <input value={seo.googleAnalyticsId} onChange={(e) => setSeo((s) => ({ ...s, googleAnalyticsId: e.target.value }))} placeholder="Google Analytics ID (ej: G-XXXXXXX)" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] font-mono" />
          <input value={seo.metaPixelId} onChange={(e) => setSeo((s) => ({ ...s, metaPixelId: e.target.value }))} placeholder="Meta Pixel ID" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] font-mono" />
          <input value={seo.ogImageUrl} onChange={(e) => setSeo((s) => ({ ...s, ogImageUrl: e.target.value }))} placeholder="URL imagen para compartir (OG)" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
          <input value={seo.canonicalUrl} onChange={(e) => setSeo((s) => ({ ...s, canonicalUrl: e.target.value }))} placeholder="URL canónica" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px]" />
        </div>
        <label className="flex items-center gap-2 text-[13px] cursor-pointer">
          <input type="checkbox" checked={seo.robotsIndex} onChange={(e) => setSeo((s) => ({ ...s, robotsIndex: e.target.checked }))} />
          Permitir indexación en motores de búsqueda
        </label>
        <button type="button" onClick={handleSave} className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
          Publicar SEO
        </button>
      </div>
    </div>
  );
};

export const SettingsBackupsTab: React.FC<SysProps> = ({ data, onReload, onNotify, onStoreChanged }) => {
  const [gen, setGen] = useState<GeneralStoreSettings>(data.draftSite.general);

  const handleSaveSettings = async () => {
    await apiRequest('/api/admin/site/draft', {
      method: 'PUT',
      useAdminToken: true,
      body: JSON.stringify({ general: gen }),
    });
    await apiRequest('/api/admin/site/publish', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ label: 'Configuración general actualizada' }),
    });
    await onReload();
    onStoreChanged();
    onNotify('Configuración general publicada.');
  };

  const handleCreateBackup = async () => {
    await apiRequest('/api/admin/backups', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ label: 'manual' }),
    });
    await onReload();
    onNotify('Copia de seguridad creada correctamente.');
  };

  const handleDownloadBackup = async (filename: string) => {
    const token = getAdminToken();
    if (!token) return;
    const res = await fetch(resolveApiUrl(`/api/admin/backups/${encodeURIComponent(filename)}/download`), {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestore = async (filename: string) => {
    await apiRequest(`/api/admin/backups/${encodeURIComponent(filename)}/restore`, {
      method: 'POST',
      useAdminToken: true,
    });
    await onReload();
    onStoreChanged();
    onNotify(`Base de datos restaurada desde ${filename}.`);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Configuración general y respaldos</h1>
      </div>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <input value={gen.businessName} onChange={(e) => setGen((g) => ({ ...g, businessName: e.target.value }))} placeholder="Nombre comercial" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={gen.slogan} onChange={(e) => setGen((g) => ({ ...g, slogan: e.target.value }))} placeholder="Slogan" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={gen.contactEmail} onChange={(e) => setGen((g) => ({ ...g, contactEmail: e.target.value }))} placeholder="Correo contacto" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={gen.whatsapp} onChange={(e) => setGen((g) => ({ ...g, whatsapp: e.target.value }))} placeholder="WhatsApp (ej: +57300...)" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <label className="text-[11px] text-[#4F4438]">
          Envío estándar COP
          <input type="number" value={gen.shippingStandardCop} onChange={(e) => setGen((g) => ({ ...g, shippingStandardCop: Number(e.target.value) }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px] text-[#1A1A1A]" />
        </label>
        <label className="text-[11px] text-[#4F4438]">
          Envío gratis desde COP
          <input type="number" value={gen.freeShippingThresholdCop} onChange={(e) => setGen((g) => ({ ...g, freeShippingThresholdCop: Number(e.target.value) }))} className="w-full bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 font-mono text-[13px] text-[#1A1A1A]" />
        </label>
        <input value={gen.coverageZones} onChange={(e) => setGen((g) => ({ ...g, coverageZones: e.target.value }))} placeholder="Zonas de cobertura" className="md:col-span-2 bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <input value={gen.domain} onChange={(e) => setGen((g) => ({ ...g, domain: e.target.value }))} placeholder="Dominio" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
        <div className="md:col-span-3 flex justify-end">
          <button type="button" onClick={handleSaveSettings} className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
            Publicar configuración
          </button>
        </div>
      </div>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-[#4F4438]">
            <DatabaseBackup className="w-4 h-4" /> Copias de seguridad persistentes
          </div>
          <button type="button" onClick={handleCreateBackup} className="px-4 py-2 border border-[#0B4D5C] text-[12px] cursor-pointer">
            Crear respaldo ahora
          </button>
        </div>
        {data.backups.length === 0 ? (
          <p className="text-[13px] text-[#4F4438]">Aún no se han generado respaldos.</p>
        ) : (
          <div className="divide-y divide-[#D8C1A3] text-[12.5px]">
            {data.backups.map((b) => (
              <div key={b.filename} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[#1A1A1A]">{b.filename}</p>
                  <p className="text-[11px] text-[#4F4438]">{formatBytes(b.sizeBytes)} · {new Date(b.createdAt).toLocaleString('es-CO')}</p>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => handleDownloadBackup(b.filename)} className="text-[12px] underline flex items-center gap-1 cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> Descargar
                  </button>
                  <button type="button" onClick={() => handleRestore(b.filename)} className="text-[12px] underline flex items-center gap-1 text-[#C4512E] cursor-pointer">
                    <RotateCcw className="w-3.5 h-3.5" /> Restaurar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const UsersPermissionsTab: React.FC<SysProps> = ({ data, onReload, onNotify }) => {
  const [form, setForm] = useState({
    username: '',
    name: '',
    email: '',
    password: '',
    role: 'editor' as AdminRole,
    permissions: ['dashboard', 'products', 'collections', 'media'] as AdminPermission[],
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify(form),
      });
      setForm({ username: '', name: '', email: '', password: '', role: 'editor', permissions: ['dashboard', 'products', 'collections', 'media'] });
      await onReload();
      onNotify('Colaborador creado con permisos asignados.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error creando colaborador.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Usuarios y permisos ({data.adminUsers.length})</h1>
      </div>

      <form onSubmit={handleCreate} className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input required value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} placeholder="Usuario *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
          <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nombre completo *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
          <input required type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="Correo *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
          <input required type="password" minLength={8} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} placeholder="Contraseña (mín. 8 caracteres) *" className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]" />
          <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as AdminRole }))} className="bg-[#FAF8F5] border border-[#D8C1A3] px-3 py-2 text-[13px]">
            <option value="editor">Colaborador / Editor</option>
            <option value="ops">Operaciones / Pedidos</option>
            <option value="marketing">Marketing y Promos</option>
            <option value="owner">Administrador Principal</option>
          </select>
        </div>
        {form.role !== 'owner' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px] pt-2 border-t border-[#D8C1A3]">
            {ALL_ADMIN_PERMISSIONS.map((perm) => (
              <label key={perm} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.permissions.includes(perm)}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      permissions: e.target.checked
                        ? [...f.permissions, perm]
                        : f.permissions.filter((x) => x !== perm),
                    }))
                  }
                />
                {PERMISSION_LABELS[perm]}
              </label>
            ))}
          </div>
        )}
        <button type="submit" className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] cursor-pointer">
          Agregar colaborador
        </button>
      </form>

      <div className="bg-[#FFFFFF] border border-[#D8C1A3] divide-y divide-[#D8C1A3]">
        {data.adminUsers.map((u) => (
          <div key={u.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
            <div>
              <p className="font-medium text-[#1A1A1A]">{u.name} <span className="font-mono text-[11.5px] text-[#4F4438]">@{u.username}</span></p>
              <p className="text-[12px] text-[#4F4438]">{u.email} · Rol: {u.role} · {u.active ? 'Activo' : 'Suspendido'}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE', useAdminToken: true });
                  await onReload();
                } catch (e) {
                  onNotify(e instanceof Error ? e.message : 'No se pudo eliminar.');
                }
              }}
              className="text-[#C4512E] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AuditLogTab: React.FC<{ data: AdminOverviewData }> = ({ data }) => {
  const [filter, setFilter] = useState('');
  const list = data.auditLogs.filter((l) => !filter.trim() || `${l.module} ${l.summary} ${l.actor}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <h1 className="font-serif text-3xl text-[#1A1A1A]">Historial de actividad ({list.length})</h1>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar por módulo o usuario..." className="bg-[#FFFFFF] border border-[#D8C1A3] px-3.5 py-2 text-[12.5px]" />
      </div>
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] divide-y divide-[#D8C1A3] text-[12.5px]">
        {list.length === 0 ? (
          <p className="p-8 text-center text-[#4F4438]">Sin eventos registrados.</p>
        ) : (
          list.map((l) => (
            <div key={l.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[10.5px] uppercase text-[#4F4438] mr-2">[{l.module}]</span>
                <span className="text-[#1A1A1A]">{l.summary}</span>
              </div>
              <span className="font-mono text-[11px] text-[#4F4438]">
                {l.actor} ({l.actorRole}) · {new Date(l.createdAt).toLocaleString('es-CO')}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
