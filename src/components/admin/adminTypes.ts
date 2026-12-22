import type {
  AdminPermission,
  AdminProfile,
  AdminRole,
  AuditLogEntry,
  Collection,
  CustomPage,
  DesignAsset,
  FittingConfigSummary,
  IntegrationStatus,
  MediaAsset,
  ModelReference,
  Order,
  Product,
  Promotion,
  SiteContentSnapshot,
  ThemeConfig,
  TryOnSettings,
} from '../../types';

export interface AdminUserSummary {
  id: string;
  username: string;
  name: string;
  email: string;
  role: AdminRole;
  permissions: AdminPermission[];
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface CustomerSummary {
  id: string;
  name: string;
  email: string;
  phone?: string;
  city?: string;
  active: boolean;
  notes: string;
  createdAt: string;
  ordersCount: number;
  totalSpentCop: number;
}

export interface SalesPoint {
  label: string;
  totalCop: number;
  count: number;
}

export interface AdminOverviewData {
  admin: AdminProfile;
  stats: {
    productsCount: number;
    publishedProductsCount: number;
    outOfStockCount: number;
    lowStockCount?: number;
    lowStockThreshold?: number;
    collectionsCount: number;
    activeCollectionsCount: number;
    designsCount: number;
    modelsCount: number;
    activePromotionsCount: number;
    ordersCount: number;
    pendingOrdersCount: number;
    customersCount: number;
    newsletterCount: number;
    confirmedRevenueCop: number;
    totalSalesCop: number;
    pendingRevenueCop: number;
  };
  salesSeries: {
    daily: SalesPoint[];
    weekly: SalesPoint[];
    monthly: SalesPoint[];
  };
  topProducts: Array<{
    name: string;
    sku: string;
    qty: number;
    revenueCop: number;
  }>;
  topCollections?: Array<{
    id: string;
    name: string;
    slug: string;
    viewCount: number;
    productsCount: number;
  }>;
  collections: Collection[];
  products: Product[];
  designs: DesignAsset[];
  fittingDesignPublishState?: {
    draftEnabledIds: string[];
    publishedEnabledIds: string[];
    activeGarmentsCount: number;
  };
  models: ModelReference[];
  orders: Order[];
  customers: CustomerSummary[];
  newsletter: Array<{
    id: string;
    email: string;
    name?: string;
    createdAt: string;
  }>;
  draftSite: SiteContentSnapshot;
  publishedSite: SiteContentSnapshot;
  publishedAt: string;
  savedThemes: ThemeConfig[];
  siteVersions: Array<{
    id: string;
    label: string;
    actor: string;
    createdAt: string;
  }>;
  pages: CustomPage[];
  promotions: Promotion[];
  mediaLibrary: MediaAsset[];
  tryOnSettings: TryOnSettings;
  tryOnConfig: FittingConfigSummary;
  fittingSessions: Array<{
    id: string;
    mode: 'self' | 'model';
    productName: string;
    status: string;
    provider?: string;
    latencyMs?: number;
    errorMessage?: string;
    createdAt: string;
    expiresAt: string;
  }>;
  adminUsers: AdminUserSummary[];
  auditLogs: AuditLogEntry[];
  backups: Array<{
    filename: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  integrations: IntegrationStatus;
}

export function canAccess(admin: AdminProfile | null | undefined, perm: AdminPermission): boolean {
  if (!admin) return false;
  if (admin.role === 'owner') return true;
  return Array.isArray(admin.permissions) && admin.permissions.includes(perm);
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export const PERMISSION_LABELS: Record<AdminPermission, string> = {
  dashboard: 'Dashboard',
  appearance: 'Apariencia',
  hero: 'Portada y banners',
  collections: 'Colecciones',
  products: 'Productos',
  designs: 'Diseños de autor',
  models: 'Modelos virtuales',
  tryon: 'Probador virtual',
  promotions: 'Promociones',
  orders: 'Pedidos',
  customers: 'Clientes',
  media: 'Biblioteca de medios',
  pages: 'Menús y páginas',
  seo: 'SEO y marketing',
  settings: 'Configuración y respaldos',
  users: 'Usuarios y permisos',
  audit: 'Historial de actividad',
  payments: 'Pagos y cuentas',
  typography: 'Tipografía y contenido',
  inventory: 'Inventario',
  notifications: 'Notificaciones',
};
