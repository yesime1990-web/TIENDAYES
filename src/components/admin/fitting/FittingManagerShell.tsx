import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  History,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Link2,
  Palette,
  RotateCcw,
  Save,
  Scan,
  Send,
  Shirt,
  ShoppingBag,
  Sparkles,
  Type,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api';
import type { FittingValidationIssue } from '../../../types';
import {
  FittingColorsTab,
  FittingDesignsTab,
  FittingGarmentsTab,
  FittingModelsTab,
} from './FittingCatalogTabs';
import { FittingAccessoriesTab } from './FittingAccessoriesTab';
import {
  FittingAiConfigTab,
  FittingAssociationsTab,
  FittingAppearanceTab,
  FittingHistoryTab,
  FittingPreviewTab,
} from './FittingConfigTabs';
import { FittingMasksZonesTab } from './FittingMasksZonesTab';
import { FittingTypographyTab } from './FittingTypographyTab';
import { SimpleFittingManager } from './SimpleFittingManager';
import type { FittingManagerState, FittingSubTab } from './fittingTypes';

interface FittingManagerShellProps {
  isOwner?: boolean;
  onReloadGlobal: () => Promise<void>;
  onNotify: (msg: string) => void;
  onStoreChanged: () => void;
}

const SUB_TABS: Array<{ id: FittingSubTab; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard del probador', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: 'models', label: 'Mis modelos', icon: <Users className="w-3.5 h-3.5" /> },
  { id: 'masks', label: 'Zonas y máscaras', icon: <Scan className="w-3.5 h-3.5" /> },
  { id: 'garments', label: 'Mis prendas', icon: <Shirt className="w-3.5 h-3.5" /> },
  { id: 'accessories', label: 'Mis accesorios', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { id: 'colors', label: 'Mis colores', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'designs', label: 'Mis diseños', icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { id: 'typography', label: 'Tipografías y textos', icon: <Type className="w-3.5 h-3.5" /> },
  { id: 'associations', label: 'Asociaciones', icon: <Link2 className="w-3.5 h-3.5" /> },
  { id: 'appearance', label: 'Apariencia', icon: <Palette className="w-3.5 h-3.5" /> },
  { id: 'preview', label: 'Previsualización', icon: <Eye className="w-3.5 h-3.5" /> },
  { id: 'ai', label: 'Configuración de IA', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'history', label: 'Historial de cambios', icon: <History className="w-3.5 h-3.5" /> },
];

export const FittingManagerShell: React.FC<FittingManagerShellProps> = ({
  isOwner = false,
  onReloadGlobal,
  onNotify,
  onStoreChanged,
}) => {
  const [viewMode, setViewMode] = useState<'simple' | 'advanced'>('simple');
  const [subTab, setSubTab] = useState<FittingSubTab>('dashboard');
  const [state, setState] = useState<FittingManagerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'save' | 'publish' | 'discard' | 'backup' | null>(null);
  const [publishErrors, setPublishErrors] = useState<FittingValidationIssue[] | null>(null);
  const [confirmModal, setConfirmModal] = useState<'publish' | 'discard' | null>(null);

  const loadState = useCallback(async () => {
    try {
      const next = await apiRequest<FittingManagerState>('/api/admin/fitting/state', {
        useAdminToken: true,
      });
      setState(next);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cargar el administrador del probador.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleSaveDraft = async () => {
    setBusyAction('save');
    try {
      await apiRequest('/api/admin/fitting/draft/save', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({}),
      });
      await loadState();
      onNotify('Borrador del probador guardado correctamente.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando borrador.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscardDraft = async () => {
    setConfirmModal(null);
    setBusyAction('discard');
    setPublishErrors(null);
    try {
      await apiRequest('/api/admin/fitting/discard-draft', {
        method: 'POST',
        useAdminToken: true,
      });
      await loadState();
      onNotify('Borrador descartado; se restauró la versión publicada.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error descartando borrador.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateBackup = async () => {
    setBusyAction('backup');
    try {
      const res = await apiRequest<{ ok: boolean; filename?: string }>(
        '/api/admin/fitting/backup',
        { method: 'POST', useAdminToken: true }
      );
      await loadState();
      onNotify(
        res.filename
          ? `Respaldo de seguridad creado: ${res.filename}`
          : 'Respaldo de seguridad creado correctamente.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo crear el respaldo.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublish = async () => {
    setConfirmModal(null);
    setBusyAction('publish');
    setPublishErrors(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        warnings?: FittingValidationIssue[];
        backupFilename?: string;
      }>('/api/admin/fitting/publish', { method: 'POST', useAdminToken: true });
      await loadState();
      await onReloadGlobal();
      onStoreChanged();
      onNotify(
        res.warnings && res.warnings.length > 0
          ? `Cambios publicados (con respaldo automático) y ${res.warnings.length} advertencia(s) menor(es).`
          : 'Cambios publicados en el probador virtual con respaldo automático.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo publicar.';
      onNotify(msg);
      await loadState();
    } finally {
      setBusyAction(null);
    }
  };

  if (loading || !state) {
    return (
      <div className="p-10 bg-[#FFFFFF] border border-[#D8C1A3] text-[13px] text-[#4F4438]">
        Cargando YES Virtual Fitting Manager...
      </div>
    );
  }

  const errorIssues = state.validationIssues.filter((i) => i.level === 'error');
  const warningIssues = state.validationIssues.filter((i) => i.level === 'warning');
  const activeDraftGarments = state.draft.garments.filter((g) => g.active).length;
  const activeDraftColors = state.draft.colors.filter((c) => c.active).length;
  const activeDraftModels = state.draft.enabledModelIds.length;
  const activeDraftDesigns = state.draft.enabledDesignIds.length;

  return (
    <div className="space-y-6">
      {/* Header & Draft/Publish Action Bar */}
      <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
              Administración independiente
            </p>
            <h1 className="font-serif text-3xl text-[#1A1A1A]">
              YES Virtual Fitting Manager
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[12px]">
              {state.hasUnpublishedChanges ? (
                <span className="inline-flex items-center gap-1.5 text-[#7A2D16] font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Cambios pendientes en borrador
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#4B5046] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Sincronizado con tienda pública
                </span>
              )}
              {state.publishedAt && (
                <span className="text-[#4F4438] font-mono text-[11px]">
                  Publicado: {new Date(state.publishedAt).toLocaleString('es-CO')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            {/* Simple vs Advanced view toggle (preserves all existing modules) */}
            <div className="flex border border-[#0B4D5C] text-[11.5px] mr-1">
              <button
                type="button"
                onClick={() => setViewMode('simple')}
                className={`px-3.5 py-2 uppercase tracking-[0.08em] cursor-pointer ${
                  viewMode === 'simple' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'bg-[#FFFFFF] text-[#1A1A1A]'
                }`}
              >
                Modo sencillo
              </button>
              <button
                type="button"
                onClick={() => setViewMode('advanced')}
                className={`px-3.5 py-2 uppercase tracking-[0.08em] cursor-pointer ${
                  viewMode === 'advanced' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'bg-[#FFFFFF] text-[#1A1A1A]'
                }`}
              >
                Modo avanzado
              </button>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSaveDraft}
              className="px-4 py-2.5 border border-[#D8C1A3] text-[11.5px] uppercase tracking-[0.1em] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Guardar
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('advanced');
                setSubTab('preview');
              }}
              className="px-4 py-2.5 border border-[#0B4D5C] text-[11.5px] uppercase tracking-[0.1em] hover:bg-[#FAF8F5] flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              Previsualizar probador
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleCreateBackup}
              className="px-4 py-2.5 border border-[#D8C1A3] text-[11.5px] uppercase tracking-[0.1em] hover:border-[#0B4D5C] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              {busyAction === 'backup' ? 'Respaldando...' : 'Crear respaldo'}
            </button>
            {state.hasUnpublishedChanges && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setConfirmModal('discard')}
                className="px-4 py-2.5 border border-[#C99B79] text-[#C4512E] text-[11.5px] uppercase tracking-[0.1em] flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Descartar
              </button>
            )}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmModal('publish')}
              className="px-5 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11.5px] uppercase tracking-[0.12em] font-medium hover:bg-[#083A45] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {busyAction === 'publish' ? 'Publicando...' : 'Publicar cambios'}
            </button>
          </div>
        </div>

        {/* Inline Confirmation Dialog for Publish / Discard */}
        {confirmModal && (
          <div className="p-4 bg-[#FAF8F5] border border-[#0B4D5C] flex flex-wrap items-center justify-between gap-4 text-[12.5px]">
            <div className="space-y-0.5">
              <p className="font-medium text-[#1A1A1A]">
                {confirmModal === 'publish'
                  ? '¿Confirmas publicar los cambios del borrador en el probador público?'
                  : '¿Confirmas descartar todos los cambios pendientes del borrador?'}
              </p>
              <p className="text-[11.5px] text-[#4F4438]">
                {confirmModal === 'publish'
                  ? 'Se creará un respaldo automático previo antes de actualizar el probador visible para tus clientes.'
                  : 'Se restaurará la última versión publicada y perderás los ajustes sin publicar.'}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={confirmModal === 'publish' ? handlePublish : handleDiscardDraft}
                className={`px-4 py-2 text-[11.5px] uppercase tracking-[0.08em] cursor-pointer ${
                  confirmModal === 'publish'
                    ? 'bg-[#0B4D5C] text-[#F6E8D4]'
                    : 'bg-[#C4512E] text-[#F6E8D4]'
                }`}
              >
                {confirmModal === 'publish' ? 'Sí, publicar ahora' : 'Sí, descartar'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 border border-[#D8C1A3] bg-[#FFFFFF] text-[11.5px] uppercase cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Validation Feedback */}
        {(errorIssues.length > 0 || warningIssues.length > 0 || publishErrors) && (
          <div className={`p-4 border text-[12px] space-y-1 ${errorIssues.length > 0 ? 'bg-[#FBF3ED] border-[#C99B79] text-[#5C3016]' : 'bg-[#FAF8F5] border-[#D8C1A3] text-[#4F4438]'}`}>
            <p className="font-medium">
              {errorIssues.length > 0
                ? `${errorIssues.length} error(es) bloquean la publicación y ${warningIssues.length} advertencia(s).`
                : `${warningIssues.length} advertencia(s) informativas antes de publicar.`}
            </p>
            <ul className="list-disc list-inside space-y-0.5">
              {(publishErrors || state.validationIssues).slice(0, 8).map((iss, idx) => (
                <li key={idx}>
                  <span className="uppercase font-mono text-[10px] mr-1">[{iss.level}]</span>
                  {iss.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {viewMode === 'simple' ? (
        <SimpleFittingManager
          state={state}
          isOwner={isOwner}
          onRefresh={loadState}
          onNotify={onNotify}
          onRequestPublish={() => setConfirmModal('publish')}
          busyPublish={busyAction === 'publish'}
        />
      ) : (
        <>
          {/* Existing Submenu Bar (preserved intact) */}
          <div className="flex flex-wrap gap-1.5 border-b border-[#D8C1A3] pb-3">
            {SUB_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3.5 py-2 text-[11.5px] flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                    : 'bg-[#FFFFFF] text-[#4F4438] border-[#D8C1A3] hover:border-[#0B4D5C]'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {/* Submenu 1: Dashboard del probador */}
          {subTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
              <p className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Modelos activos</p>
              <p className="font-serif text-4xl text-[#1A1A1A] mt-2">{activeDraftModels}</p>
              <p className="text-[11.5px] text-[#4F4438] mt-1">de {state.models.length} registrados</p>
            </div>
            <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
              <p className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Prendas activas</p>
              <p className="font-serif text-4xl text-[#1A1A1A] mt-2">{activeDraftGarments}</p>
              <p className="text-[11.5px] text-[#4F4438] mt-1">de {state.draft.garments.length} configuradas</p>
            </div>
            <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
              <p className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Colores globales</p>
              <p className="font-serif text-4xl text-[#1A1A1A] mt-2">{activeDraftColors}</p>
              <p className="text-[11.5px] text-[#4F4438] mt-1">de {state.draft.colors.length} creados</p>
            </div>
            <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-5">
              <p className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Diseños YES</p>
              <p className="font-serif text-4xl text-[#1A1A1A] mt-2">{activeDraftDesigns}</p>
              <p className="text-[11.5px] text-[#4F4438] mt-1">de {state.designs.length} protegidos</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-3">
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Accesos rápidos</p>
              <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                <button type="button" onClick={() => setSubTab('models')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">+ Gestionar modelos</button>
                <button type="button" onClick={() => setSubTab('masks')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">Zonas y máscaras</button>
                <button type="button" onClick={() => setSubTab('garments')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">+ Gestionar prendas</button>
                <button type="button" onClick={() => setSubTab('colors')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">+ Paleta de colores</button>
                <button type="button" onClick={() => setSubTab('designs')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">+ Diseños de autor</button>
                <button type="button" onClick={() => setSubTab('typography')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">Tipografías y textos</button>
                <button type="button" onClick={() => setSubTab('associations')} className="p-3 bg-[#FAF8F5] border border-[#D8C1A3] text-left hover:border-[#0B4D5C] cursor-pointer">Matriz de asociaciones</button>
                <button type="button" onClick={() => setSubTab('preview')} className="p-3 bg-[#0B4D5C] text-[#F6E8D4] text-left cursor-pointer">Previsualizar borrador</button>
              </div>
              <div className="pt-3 border-t border-[#D8C1A3] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#4F4438]">
                <span>
                  Respaldos automáticos: <strong className="text-[#1A1A1A]">{state.backups?.length || 0}</strong>
                  {state.backups && state.backups[0]
                    ? ` · Último: ${new Date(state.backups[0].createdAt).toLocaleString('es-CO')}`
                    : ''}
                </span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCreateBackup}
                  className="underline text-[#1A1A1A] cursor-pointer"
                >
                  Respaldar ahora
                </button>
              </div>
            </div>

            <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-6 space-y-3">
              <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">Últimos cambios</p>
              {state.fittingLogs.length === 0 ? (
                <p className="text-[13px] text-[#4F4438]">Aún no hay cambios registrados.</p>
              ) : (
                <div className="space-y-2 text-[12px]">
                  {state.fittingLogs.slice(0, 5).map((log) => (
                    <div key={log.id} className="pb-2 border-b border-[#D8C1A3] last:border-b-0">
                      <p className="text-[#1A1A1A]">{log.summary}</p>
                      <p className="text-[10.5px] font-mono text-[#4F4438]">
                        {log.section} · {log.actor} · {new Date(log.createdAt).toLocaleString('es-CO')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'models' && <FittingModelsTab state={state} isOwner={isOwner} onRefresh={loadState} onNotify={onNotify} />}
      {subTab === 'masks' && <FittingMasksZonesTab state={state} onRefresh={loadState} onNotify={onNotify} />}
      {subTab === 'garments' && <FittingGarmentsTab state={state} isOwner={isOwner} onRefresh={loadState} onNotify={onNotify} />}
      {subTab === 'accessories' && <FittingAccessoriesTab state={state} isOwner={isOwner} onNotify={onNotify} />}
      {subTab === 'colors' && <FittingColorsTab state={state} isOwner={isOwner} onRefresh={loadState} onNotify={onNotify} />}
      {subTab === 'designs' && <FittingDesignsTab state={state} isOwner={isOwner} onRefresh={loadState} onNotify={onNotify} />}
      {subTab === 'typography' && <FittingTypographyTab state={state} onRefresh={loadState} onNotify={onNotify} />}
      {subTab === 'associations' && <FittingAssociationsTab state={state} onRefresh={loadState} onNotify={onNotify} onStoreChanged={onStoreChanged} />}
      {subTab === 'appearance' && <FittingAppearanceTab state={state} onRefresh={loadState} onNotify={onNotify} onStoreChanged={onStoreChanged} />}
      {subTab === 'preview' && <FittingPreviewTab state={state} />}
          {subTab === 'ai' && <FittingAiConfigTab state={state} onRefresh={loadState} onNotify={onNotify} onStoreChanged={onStoreChanged} />}
          {subTab === 'history' && <FittingHistoryTab state={state} />}
        </>
      )}
    </div>
  );
};
