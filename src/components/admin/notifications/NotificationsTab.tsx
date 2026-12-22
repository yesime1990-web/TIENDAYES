import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Mail,
  MessageCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AdminNotificationRecord,
  AdminPermission,
  NotificationSettings,
} from '../../../types';
import { apiRequest } from '../../../lib/api';

interface NotificationsTabProps {
  onNotify: (msg: string) => void;
  onJump: (tab: AdminPermission) => void;
}

interface NotificationsState {
  unreadCount: number;
  notifications: AdminNotificationRecord[];
  settings: NotificationSettings;
  channels: {
    emailConfigured: boolean;
    whatsappConfigured: boolean;
  };
}

export const NotificationsTab: React.FC<NotificationsTabProps> = ({ onNotify, onJump }) => {
  const [state, setState] = useState<NotificationsState | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<NotificationSettings | null>(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const data = await apiRequest<NotificationsState>('/api/admin/notifications/state', {
        useAdminToken: true,
      });
      setState(data);
      setSettingsDraft(data.settings);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron cargar las notificaciones.');
    }
  }, [onNotify]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setSaving(true);
    try {
      await apiRequest('/api/admin/notifications/settings', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify(settingsDraft),
      });
      onNotify('Preferencias de notificaciones guardadas.');
      await loadState();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error guardando preferencias.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkRead = async (payload: { id?: string; all?: boolean }) => {
    await apiRequest('/api/admin/notifications/mark-read', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
    await loadState();
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/api/admin/notifications/${id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    await loadState();
  };

  if (!state || !settingsDraft) {
    return <p className="text-[13px] text-[#4F4438]">Cargando notificaciones administrativas...</p>;
  }

  const visible = state.notifications.filter((n) => !onlyUnread || !n.read);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8C1A3] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Eventos reales del sistema · {state.unreadCount} sin leer
          </p>
          <h1 className="font-serif text-3xl text-[#1A1A1A] mt-1">Notificaciones y alertas</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleMarkRead({ all: true })}
            className="px-3.5 py-2 border border-[#0B4D5C] text-[12px] flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Marcar todas leídas
          </button>
          <button
            type="button"
            onClick={loadState}
            className="px-3.5 py-2 border border-[#D8C1A3] text-[12px] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Actualizar
          </button>
        </div>
      </div>

      {/* Real channel readiness */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] flex items-start gap-3">
          <Mail className="w-4 h-4 mt-1 text-[#1A1A1A] shrink-0" />
          <div className="text-[12.5px]">
            <p className="font-medium text-[#1A1A1A] flex items-center gap-2">
              Correo electrónico
              <span
                className={`text-[10px] font-mono uppercase px-1.5 py-0.5 ${
                  state.channels.emailConfigured
                    ? 'bg-[#E8F3EC] text-[#1D5B37]'
                    : 'bg-[#FBF3ED] text-[#C4512E]'
                }`}
              >
                {state.channels.emailConfigured ? 'Configurado' : 'Pendiente Secret'}
              </span>
            </p>
            <p className="text-[#4F4438] mt-0.5">
              Variables en servidor: <span className="font-mono">RESEND_API_KEY</span> o <span className="font-mono">SMTP_HOST</span>.
            </p>
          </div>
        </div>
        <div className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] flex items-start gap-3">
          <MessageCircle className="w-4 h-4 mt-1 text-[#1A1A1A] shrink-0" />
          <div className="text-[12.5px]">
            <p className="font-medium text-[#1A1A1A] flex items-center gap-2">
              WhatsApp Business (preparado)
              <span
                className={`text-[10px] font-mono uppercase px-1.5 py-0.5 ${
                  state.channels.whatsappConfigured
                    ? 'bg-[#E8F3EC] text-[#1D5B37]'
                    : 'bg-[#FBF3ED] text-[#C4512E]'
                }`}
              >
                {state.channels.whatsappConfigured ? 'Configurado' : 'Pendiente Secret'}
              </span>
            </p>
            <p className="text-[#4F4438] mt-0.5">
              Variables en servidor: <span className="font-mono">WHATSAPP_WEBHOOK_URL</span> y <span className="font-mono">WHATSAPP_ACCESS_TOKEN</span>.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Notifications Feed */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
              Bandeja interna ({visible.length})
            </p>
            <label className="flex items-center gap-2 text-[12px] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUnread}
                onChange={(e) => setOnlyUnread(e.target.checked)}
              />
              Solo sin leer
            </label>
          </div>

          {visible.length === 0 ? (
            <div className="p-8 bg-[#FFFFFF] border border-dashed border-[#D8C1A3] text-center text-[13px] text-[#4F4438]">
              Sin notificaciones en este filtro. Las alertas aparecerán automáticamente ante pedidos, pagos, registros o stock bajo.
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 border bg-[#FFFFFF] flex items-start justify-between gap-3 ${
                    n.read ? 'border-[#D8C1A3] opacity-75' : 'border-[#0B4D5C]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {n.severity === 'critical' || n.severity === 'warning' ? (
                      <AlertTriangle
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          n.severity === 'critical' ? 'text-[#C4512E]' : 'text-[#8A5A1A]'
                        }`}
                      />
                    ) : n.severity === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#1D5B37]" />
                    ) : (
                      <Bell className="w-4 h-4 mt-0.5 shrink-0 text-[#1A1A1A]" />
                    )}
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#1A1A1A]">{n.title}</p>
                      <p className="text-[12px] text-[#4F4438] mt-0.5">{n.message}</p>
                      <p className="text-[10.5px] font-mono text-[#4F4438] mt-1">
                        {new Date(n.createdAt).toLocaleString('es-CO')}
                      </p>
                      <div className="flex gap-3 mt-2 text-[11.5px]">
                        {n.targetTab && (
                          <button
                            type="button"
                            onClick={() => onJump(n.targetTab!)}
                            className="underline cursor-pointer"
                          >
                            Ir al módulo
                          </button>
                        )}
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead({ id: n.id })}
                            className="text-[#4F4438] underline cursor-pointer"
                          >
                            Marcar leída
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(n.id)}
                    className="p-1 text-[#C4512E] hover:opacity-70 cursor-pointer"
                    title="Descartar"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Settings Form */}
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-5 bg-[#FFFFFF] border border-[#D8C1A3] p-5 space-y-4 self-start"
        >
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
            Configuración de alertas
          </p>

          <label className="block text-[12px] space-y-1">
            <span className="text-[#4F4438]">Umbral de stock bajo (unidades)</span>
            <input
              type="number"
              min={1}
              max={500}
              value={settingsDraft.lowStockThreshold}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, lowStockThreshold: Number(e.target.value) })
              }
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 font-mono"
            />
          </label>

          <label className="block text-[12px] space-y-1">
            <span className="text-[#4F4438]">Correo para recibir avisos</span>
            <input
              type="email"
              value={settingsDraft.alertEmail}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, alertEmail: e.target.value })}
              placeholder="tu-correo@marca.com"
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2"
            />
          </label>

          <label className="block text-[12px] space-y-1">
            <span className="text-[#4F4438]">Número WhatsApp de alertas (opcional)</span>
            <input
              type="text"
              value={settingsDraft.whatsappPhone}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, whatsappPhone: e.target.value })
              }
              placeholder="+57 300 000 0000"
              className="w-full bg-white border border-[#D8C1A3] px-3 py-2 font-mono"
            />
          </label>

          <div className="space-y-2 pt-2 border-t border-[#D8C1A3] text-[12.5px]">
            {(
              [
                ['notifyOnNewOrder', 'Nuevo pedido recibido'],
                ['notifyOnPaymentConfirmed', 'Pago confirmado'],
                ['notifyOnOrderCanceled', 'Pedido cancelado'],
                ['notifyOnNewCustomer', 'Nuevo cliente registrado'],
                ['notifyOnLowStock', 'Stock bajo o producto agotado'],
                ['emailEnabled', 'Preparar envío por correo (requiere Secret)'],
                ['whatsappEnabled', 'Preparar envío por WhatsApp (requiere Secret)'],
              ] as Array<[keyof NotificationSettings, string]>
            ).map(([field, label]) => (
              <label key={field} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsDraft[field])}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, [field]: e.target.checked })
                  }
                />
                {label}
              </label>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 bg-[#0B4D5C] text-white text-[12px] uppercase tracking-[0.12em] cursor-pointer"
          >
            {saving ? 'Guardando...' : 'Guardar preferencias'}
          </button>
        </form>
      </div>
    </div>
  );
};
