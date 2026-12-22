import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  Boxes,
  CreditCard,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogOut,
  Menu,
  Package,
  Palette,
  SearchCheck,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tag,
  Type,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AdminPermission } from '../../types';
import { apiRequest, getAdminToken, setAdminSessionExpiredHandler, setAdminToken } from '../../lib/api';
import { canAccess, type AdminOverviewData } from './adminTypes';
import { DashboardTab } from './DashboardTab';
import { AppearanceEditorTab, HeroSectionsTab } from './AppearanceHeroTabs';
import { CollectionsTab, DesignsTab, ModelsTab, ProductsTab } from './CatalogTabs';
import { CustomersTab, OrdersTab, PromotionsTab } from './OperationsTabs';
import { FittingManagerShell } from './fitting/FittingManagerShell';
import { PaymentsStudio } from './payments/PaymentsStudio';
import { TypographyStudio } from './typography/TypographyStudio';
import { InventoryTab } from './inventory/InventoryTab';
import { NotificationsTab } from './notifications/NotificationsTab';
import { VisualContentTab } from './visual/VisualContentTab';
import { StoreTextsTab } from './texts/StoreTextsTab';
import { AnnouncementsTab } from './announcements/AnnouncementsTab';
import { ShippingTab } from './shipping/ShippingTab';
import {
  AuditLogTab,
  MediaLibraryTab,
  MenusPagesTab,
  SeoMarketingTab,
  SettingsBackupsTab,
  UsersPermissionsTab,
} from './SystemTabs';

interface AdminShellProps {
  onExit: () => void;
  onDataChanged: () => void;
}

type AdminTabId = AdminPermission | 'visual_content' | 'store_texts' | 'announcements' | 'shipping';

const SIDEBAR_GROUPS: Array<{
  title?: string;
  items: Array<{ id: AdminTabId; label: string; icon: React.ReactNode }>;
}> = [
  {
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'collections', label: 'Colecciones', icon: <FolderOpen className="w-4 h-4" /> },
      { id: 'products', label: 'Productos', icon: <Package className="w-4 h-4" /> },
      { id: 'designs', label: 'Diseños de autor', icon: <ImageIcon className="w-4 h-4" /> },
      { id: 'models', label: 'Modelos virtuales', icon: <Users className="w-4 h-4" /> },
      { id: 'tryon', label: 'YES Virtual Fitting Manager', icon: <Sparkles className="w-4 h-4" /> },
      { id: 'promotions', label: 'Promociones', icon: <Tag className="w-4 h-4" /> },
      { id: 'announcements', label: 'Avisos y anuncios', icon: <Bell className="w-4 h-4" /> },
      { id: 'orders', label: 'Pedidos', icon: <ShoppingCart className="w-4 h-4" /> },
      { id: 'inventory', label: 'Inventario', icon: <Boxes className="w-4 h-4" /> },
      { id: 'notifications', label: 'Notificaciones', icon: <Bell className="w-4 h-4" /> },
      { id: 'customers', label: 'Clientes', icon: <Users className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Pagos y Finanzas',
    items: [
      { id: 'payments', label: 'Medios de pago y cuentas', icon: <CreditCard className="w-4 h-4" /> },
      { id: 'shipping', label: 'Envíos y zonas', icon: <Package className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Diseño y Contenido',
    items: [
      { id: 'visual_content', label: 'Contenido visual', icon: <ImageIcon className="w-4 h-4" /> },
      { id: 'store_texts', label: 'Textos de mi tienda', icon: <Type className="w-4 h-4" /> },
      { id: 'typography', label: 'Editor tipográfico y contenido', icon: <Type className="w-4 h-4" /> },
      { id: 'appearance', label: 'Apariencia de la tienda', icon: <Palette className="w-4 h-4" /> },
      { id: 'hero', label: 'Portada y banners', icon: <LayoutTemplate className="w-4 h-4" /> },
      { id: 'media', label: 'Biblioteca de medios', icon: <HardDrive className="w-4 h-4" /> },
      { id: 'pages', label: 'Menús y páginas', icon: <LayoutTemplate className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { id: 'seo', label: 'SEO y marketing', icon: <SearchCheck className="w-4 h-4" /> },
      { id: 'settings', label: 'Configuración', icon: <Settings className="w-4 h-4" /> },
      { id: 'users', label: 'Usuarios y permisos', icon: <UserCog className="w-4 h-4" /> },
      { id: 'audit', label: 'Historial de actividad', icon: <Activity className="w-4 h-4" /> },
    ],
  },
];

export const AdminShell: React.FC<AdminShellProps> = ({ onExit, onDataChanged }) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [authenticated, setAuthenticated] = useState(Boolean(getAdminToken()));

  const [authView, setAuthView] = useState<'login' | 'reset'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<AdminTabId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const overview = await apiRequest<AdminOverviewData>('/api/admin/overview', {
        useAdminToken: true,
      });
      setData(overview);
    } catch {
      setAdminToken(null);
      setAuthenticated(false);
    }
  }, []);

  useEffect(() => {
    setAdminSessionExpiredHandler((msg) => {
      setAuthenticated(false);
      setData(null);
      setAuthError(msg || 'Tu sesión de administrador expiró. Inicia sesión nuevamente.');
    });
    apiRequest<{ envPasscodeConfigured: boolean; claimed: boolean }>('/api/admin/status')
      .then((res) => {
        setEnvPasscodeConfigured(res.envPasscodeConfigured);
        setClaimed(res.claimed);
        if (getAdminToken()) {
          setAuthenticated(true);
          loadOverview();
        }
      })
      .finally(() => setStatusLoading(false));
    return () => {
      setAdminSessionExpiredHandler(null);
    };
  }, [loadOverview]);

  const notify = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError(null);
    setAuthMessage(null);
    try {
      if (authView === 'reset') {
        const res = await apiRequest<{ message: string }>('/api/admin/password-reset/request', {
          method: 'POST',
          body: JSON.stringify({ identifier: authUsername }),
        });
        setAuthMessage(res.message);
        return;
      }

      const isClaimFlow = !envPasscodeConfigured && !claimed;
      const endpoint = isClaimFlow ? '/api/admin/claim' : '/api/admin/login';
      const payload = isClaimFlow
        ? { username: authUsername, email: authEmail, password: authPassword }
        : { identifier: authUsername, password: authPassword };
      const res = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAdminToken(res.token);
      setAuthenticated(true);
      setClaimed(true);
      setAuthPassword('');
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo autenticar.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/admin/logout', { method: 'POST', useAdminToken: true });
    } catch {
      // ignore expired token
    }
    setAdminToken(null);
    setAuthenticated(false);
    setData(null);
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-[#EFE0C9] flex items-center justify-center">
        <p className="font-mono text-[12px] tracking-[0.14em] uppercase text-[#4F4438]">
          Cargando YES Administrator...
        </p>
      </div>
    );
  }

  if (!authenticated) {
    const isClaimFlow = !envPasscodeConfigured && !claimed && authView === 'login';
    return (
      <div className="min-h-screen bg-[#EFE0C9] flex flex-col justify-center items-center px-5 py-12">
        <div className="w-full max-w-md bg-[#F6E8D4] border border-[#D8C1A3] p-8 md:p-10">
          <button
            type="button"
            onClick={onExit}
            className="mb-7 flex items-center gap-2 text-[12px] text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a la tienda
          </button>

          <img
            src="/assets/aistudio/yes_logo_cebcaf10.png"
            alt="YES"
            className="h-10 w-auto object-contain invert mix-blend-multiply mb-5"
          />

          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438] mb-2">
            <Lock className="w-3.5 h-3.5" />
            YES Administrator · /admin
          </div>

          <h1 className="font-serif text-3xl text-[#1A1A1A]">
            {authView === 'reset'
              ? 'Recuperar acceso'
              : isClaimFlow
              ? 'Configurar cuenta principal'
              : 'Acceso privado'}
          </h1>

          <p className="mt-2 text-[13px] leading-relaxed text-[#4F4438]">
            {authView === 'reset'
              ? 'Ingresa tu usuario o correo registrado para iniciar la solicitud de recuperación.'
              : isClaimFlow
              ? 'Crea por única vez tu usuario y contraseña de administrador principal. Se almacena cifrada en el servidor y este formulario quedará bloqueado.'
              : 'Ingresa tu usuario o correo y contraseña para administrar YES.'}
          </p>

          <form onSubmit={handleAdminAuth} className="mt-6 space-y-3.5">
            <input
              type="text"
              required
              autoComplete="username"
              value={authUsername}
              onChange={(e) => setAuthUsername(e.target.value)}
              placeholder={isClaimFlow ? 'Usuario principal' : 'Usuario o correo'}
              className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
            />
            {isClaimFlow && (
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Correo del propietario"
                className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
              />
            )}
            {authView !== 'reset' && (
              <input
                type="password"
                required
                autoComplete={isClaimFlow ? 'new-password' : 'current-password'}
                minLength={isClaimFlow ? 8 : 1}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder={isClaimFlow ? 'Contraseña segura (mín. 8 caracteres)' : 'Contraseña'}
                className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-4 py-3 text-[13px]"
              />
            )}

            {authError && (
              <p className="p-3 bg-[#FBF3ED] border border-[#C99B79] text-[12px] text-[#7A2D16]">
                {authError}
              </p>
            )}
            {authMessage && (
              <p className="p-3 bg-[#EFE0C9] border border-[#D8C1A3] text-[12px] text-[#1A1A1A]">
                {authMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] cursor-pointer"
            >
              {authSubmitting
                ? 'Verificando...'
                : authView === 'reset'
                ? 'Solicitar recuperación'
                : isClaimFlow
                ? 'Registrar administrador principal'
                : 'Entrar a YES Administrator'}
            </button>
          </form>

          {!isClaimFlow && (
            <button
              type="button"
              onClick={() => {
                setAuthView(authView === 'login' ? 'reset' : 'login');
                setAuthError(null);
                setAuthMessage(null);
              }}
              className="mt-5 text-[12px] text-[#4F4438] hover:text-[#0B4D5C] underline underline-offset-4 cursor-pointer"
            >
              {authView === 'login' ? '¿Olvidaste tu contraseña?' : 'Volver al inicio de sesión'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const visibleGroups = SIDEBAR_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((it) => {
      if (!data) return true;
      const perm: AdminPermission =
        it.id === 'visual_content'
          ? 'appearance'
          : it.id === 'store_texts'
          ? 'typography'
          : it.id === 'announcements'
          ? 'promotions'
          : it.id === 'shipping'
          ? 'settings'
          : it.id;
      return canAccess(data.admin, perm);
    }),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="min-h-screen bg-[#EFE0C9] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <div className="lg:hidden bg-[#0B4D5C] text-[#F6E8D4] px-4 py-3 flex items-center justify-between">
        <span className="font-mono text-[11px] tracking-[0.14em] uppercase">YES Administrator</span>
        <button type="button" onClick={() => setMobileNavOpen(!mobileNavOpen)} className="p-1.5">
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'flex' : 'hidden'
        } lg:flex lg:w-64 bg-[#0B4D5C] text-[#F6E8D4] flex-col justify-between p-5 shrink-0 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto`}
      >
        <div>
          <img src="/assets/aistudio/yes_logo_cebcaf10.png" alt="YES" className="h-8 w-auto object-contain mb-1.5" />
          <p className="text-[10.5px] font-mono tracking-[0.14em] uppercase text-[#D9A21B] mb-6 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {data?.admin.role === 'owner' ? 'Propietario' : data?.admin.role || 'Admin'}
          </p>

          <nav className="space-y-4">
            {visibleGroups.map((group, gIdx) => (
              <div key={gIdx} className="space-y-0.5">
                {group.title && (
                  <p className="px-3 pb-1 text-[10px] font-mono uppercase tracking-[0.14em] text-[#D9A21B]/85">
                    {group.title}
                  </p>
                )}
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-[12.5px] flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                      tab === item.id
                        ? 'bg-[#F6E8D4] text-[#1A1A1A] font-medium'
                        : 'text-[#F6E8D4]/85 hover:bg-[#083A45] hover:text-[#F6E8D4]'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </div>

        <div className="pt-5 border-t border-[#D8C1A3]/25 mt-6 space-y-2">
          <p className="text-[11px] font-mono text-[#D8C1A3] truncate px-1">
            @{data?.admin.username || 'admin'}
          </p>
          <button
            type="button"
            onClick={onExit}
            className="w-full py-2 px-3 border border-[#D8C1A3]/40 text-[12px] text-[#F6E8D4] hover:border-[#D9A21B] hover:text-[#D9A21B] transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Ver tienda pública
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 text-[12px] text-[#D8C1A3] hover:text-[#F6E8D4] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 p-5 md:p-9 overflow-y-auto min-w-0">
        {notice && (
          <div className="mb-6 p-3.5 bg-[#0B4D5C] text-[#F6E8D4] text-[13px] flex items-center justify-between gap-4">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-[#9E978B] hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!data ? (
          <p className="text-[13px] text-[#4F4438]">Sincronizando base de datos...</p>
        ) : (
          <>
            {tab === 'dashboard' && <DashboardTab data={data} onJump={(t) => setTab(t)} />}
            {tab === 'appearance' && <AppearanceEditorTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'hero' && <HeroSectionsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'collections' && <CollectionsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'products' && <ProductsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'designs' && <DesignsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'models' && <ModelsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'tryon' && (
              <FittingManagerShell
                isOwner={data.admin.role === 'owner'}
                onReloadGlobal={loadOverview}
                onNotify={notify}
                onStoreChanged={onDataChanged}
              />
            )}
            {tab === 'promotions' && <PromotionsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'orders' && <OrdersTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'inventory' && <InventoryTab onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'notifications' && <NotificationsTab onNotify={notify} onJump={(t) => setTab(t)} />}
            {tab === 'payments' && <PaymentsStudio onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'visual_content' && (
              <VisualContentTab
                data={data}
                onReload={loadOverview}
                onNotify={notify}
                onStoreChanged={onDataChanged}
                onJumpMedia={() => setTab('media')}
              />
            )}
            {tab === 'store_texts' && <StoreTextsTab onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'announcements' && <AnnouncementsTab onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'shipping' && <ShippingTab onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'typography' && <TypographyStudio onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'customers' && <CustomersTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'media' && <MediaLibraryTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'pages' && <MenusPagesTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'seo' && <SeoMarketingTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'settings' && <SettingsBackupsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'users' && <UsersPermissionsTab data={data} onReload={loadOverview} onNotify={notify} onStoreChanged={onDataChanged} />}
            {tab === 'audit' && <AuditLogTab data={data} />}
          </>
        )}
      </main>
    </div>
  );
};
