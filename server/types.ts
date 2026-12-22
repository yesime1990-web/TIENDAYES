export type GarmentCategory = 'camisetas' | 'tops' | 'accesorios';

export type GarmentSilhouette =
  | 'camiseta_clasica'
  | 'camiseta_oversize'
  | 'camiseta_mujer'
  | 'camiseta_masculina'
  | 'camiseta_unisex'
  | 'crop_top'
  | 'top_femenino'
  | 'tote_bag'
  | 'gorra'
  | 'bolso'
  | 'panuelo'
  | 'otra_prenda';

export type PaymentMethod = string;

export type PaymentMethodKind =
  | 'bank_transfer'
  | 'deposit'
  | 'wallet'
  | 'gateway_pse'
  | 'gateway_card'
  | 'gateway_wompi'
  | 'gateway_mercadopago'
  | 'custom';

export type OrderPaymentStatus =
  | 'pendiente_pago'
  | 'comprobante_recibido'
  | 'en_verificacion'
  | 'pago_confirmado'
  | 'pago_rechazado'
  | 'pago_vencido'
  | 'reembolso_solicitado'
  | 'reembolsado'
  | 'pendiente_pasarela'
  | 'pendiente_verificacion'
  | 'confirmado'
  | 'rechazado';

export type OrderStatus =
  | 'pendiente_pago'
  | 'confirmado'
  | 'en_preparacion'
  | 'en_produccion'
  | 'enviado'
  | 'entregado'
  | 'cancelado';

export type AdminRole = 'owner' | 'editor' | 'ops' | 'marketing';

export type AdminPermission =
  | 'dashboard'
  | 'appearance'
  | 'hero'
  | 'collections'
  | 'products'
  | 'designs'
  | 'models'
  | 'tryon'
  | 'promotions'
  | 'orders'
  | 'customers'
  | 'media'
  | 'pages'
  | 'seo'
  | 'settings'
  | 'users'
  | 'audit'
  | 'payments'
  | 'typography'
  | 'inventory'
  | 'notifications';

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [
  'dashboard',
  'appearance',
  'hero',
  'collections',
  'products',
  'designs',
  'models',
  'tryon',
  'promotions',
  'orders',
  'customers',
  'media',
  'pages',
  'seo',
  'settings',
  'users',
  'audit',
  'payments',
  'typography',
  'inventory',
  'notifications',
];

export interface ProductColor {
  name: string;
  hex: string;
  code: string;
  imageUrl?: string;
}

export interface Collection {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  coverImage: string;
  secondaryImages?: string[];
  bannerUrl?: string;
  category?: string;
  launchDate?: string;
  isLimited?: boolean;
  coverFocal?: 'male' | 'female' | 'artwork' | 'photo';
  artworkKey?: string;
  designIds?: string[];
  active: boolean;
  sortOrder: number;
  viewCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface DesignAsset {
  id: string;
  title: string;
  category: string;
  description?: string;
  collectionId?: string;
  authorNote: string;
  artworkKey: string;
  previewImageUrl?: string;
  hasPrivateMaster: boolean;
  masterFilename?: string;
  masterMimeType?: string;
  watermarkText: string;
  tags: string[];
  featured?: boolean;
  isNew?: boolean;
  maxSizePercent?: number;
  defaultPosX?: number;
  defaultPosY?: number;
  defaultRotation?: number;
  defaultAlign?: 'left' | 'center' | 'right';
  preserveOriginalColors?: boolean;
  printLocation?: 'pecho' | 'espalda' | 'manga' | 'frontal_grande' | 'bolsillo';
  activeInTryOn?: boolean;
  showInCollections?: boolean;
  featuredInTryOn?: boolean;
  sortOrder?: number;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type ModelLine = 'editorial' | 'natural';
export type ModelBodyType = 'delgada' | 'atletica' | 'media' | 'curvy';
export type ModelSkinTone = 'claro' | 'medio' | 'oliva' | 'moreno' | 'oscuro';

export interface ModelReference {
  id: string;
  code?: string;
  name: string;
  gender: 'masculino' | 'femenino' | 'unisex';
  category?: string;
  line: ModelLine;
  bodyType: ModelBodyType;
  skinTone: ModelSkinTone;
  hairStyle: string;
  heightLabel: string;
  supportedViews: Array<'front' | 'back' | 'profile'>;
  location: string;
  imageUrl: string;
  backImageUrl?: string;
  profileImageUrl?: string;
  associatedProductIds?: string[];
  defaultGarmentColor: string;
  garmentArea: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  shirtMaskUrl?: string;
  backShirtMaskUrl?: string;
  printZones?: Partial<
    Record<
      FittingPrintLocation,
      {
        top: number;
        left: number;
        width: number;
        height: number;
      }
    >
  >;
  featured?: boolean;
  sortOrder?: number;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  collectionId: string;
  category: GarmentCategory;
  subcategory: string;
  silhouette: GarmentSilhouette;
  gender?: 'hombre' | 'mujer' | 'unisex';
  shortDescription?: string;
  description: string;
  editorialStory: string;
  priceCop: number;
  promoPriceCop?: number;
  stock: number;
  variantStock?: Record<string, number>;
  available: boolean;
  customizable: boolean;
  sizes: string[];
  colors: ProductColor[];
  composition: string;
  careInstructions: string;
  sizeGuideText?: string;
  grammage?: string;
  fit: string;
  defaultColorCode: string;
  designIds: string[];
  associatedModelIds?: string[];
  featuredDesignId?: string;
  frontImageUrl?: string;
  backImageUrl?: string;
  galleryUrls?: string[];
  videoUrl?: string;
  seoTags?: string[];
  featured?: boolean;
  isLimited?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface CustomDesignConfig {
  id?: string;
  garmentLabel: string;
  silhouette: GarmentSilhouette;
  colorName: string;
  colorHex: string;
  size: string;
  placement: 'pecho' | 'espalda' | 'manga';
  artworkSource: 'library' | 'upload' | 'text_only';
  designId?: string;
  artworkKey?: string;
  uploadedDataUrl?: string;
  uploadedWidth?: number;
  uploadedHeight?: number;
  customText?: string;
  textColor?: string;
  textFont?: 'serif' | 'sans' | 'mono';
  textSize?: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  previewDataUrl?: string;
  dpiWarning?: 'optimal' | 'acceptable' | 'low';
  savedAt?: string;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unitPriceCop: number;
  quantity: number;
  size: string;
  colorName: string;
  colorHex: string;
  designId?: string;
  designTitle?: string;
  customDesign?: CustomDesignConfig;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  note: string;
  actor: string;
  at: string;
}

export interface OrderPaymentSnapshot {
  methodId: string;
  methodName: string;
  methodKind: PaymentMethodKind;
  requiresReceipt: boolean;
  instructions?: string;
  account?: {
    id: string;
    entityName: string;
    accountType: string;
    accountNumber: string;
    holderName: string;
    holderDocType: string;
    holderDocNumber: string;
    businessName?: string;
    instructions?: string;
    additionalInfo?: string;
    qrImageUrl?: string;
    kind: 'bank' | 'wallet';
  };
  capturedAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId?: string;
  customerName: string;
  customerDocument: string;
  customerEmail: string;
  customerPhone: string;
  city: string;
  department: string;
  address: string;
  notes?: string;
  items: OrderItem[];
  subtotalCop: number;
  discountCop?: number;
  promoCode?: string;
  shippingCop: number;
  totalCop: number;
  paymentMethod: PaymentMethod;
  paymentMethodId?: string;
  paymentStatus: OrderPaymentStatus;
  paymentReference: string;
  paymentSnapshot?: OrderPaymentSnapshot;
  receiptId?: string;
  receiptAccessHash?: string;
  paymentVerifiedBy?: string;
  paymentVerifiedAt?: string;
  trackingNumber?: string;
  shippingCarrier?: string;
  trackingUrl?: string;
  gatewayMessage?: string;
  status: OrderStatus;
  statusHistory?: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  phone?: string;
  city?: string;
  passwordHash: string;
  salt: string;
  role: 'customer' | 'admin';
  active?: boolean;
  notes?: string;
  createdAt: string;
}

export interface SavedCustomDesign extends CustomDesignConfig {
  id: string;
  userId: string;
  title: string;
  savedAt: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  name?: string;
  source: string;
  createdAt: string;
}

export interface CommunityPhoto {
  id: string;
  authorHandle: string;
  city: string;
  caption: string;
  imageUrl: string;
  productName: string;
  authorized: boolean;
}

export interface AdminCredentialState {
  username?: string;
  email?: string;
  passwordHash: string;
  salt: string;
  claimedAt: string;
}

export interface AdminUserRecord {
  id: string;
  username: string;
  name: string;
  email: string;
  role: AdminRole;
  permissions: AdminPermission[];
  passwordHash: string;
  salt: string;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PasswordResetRequest {
  id: string;
  identifier: string;
  tokenHash: string;
  status: 'pending' | 'used' | 'expired';
  createdAt: string;
  expiresAt: string;
}

export interface VirtualFittingSessionRecord {
  id: string;
  ownerKeyHash: string;
  mode: 'self' | 'model';
  modelId?: string;
  productId: string;
  productName: string;
  colorCode: string;
  colorName: string;
  colorHex: string;
  size: string;
  view: 'front' | 'back' | 'profile';
  designId?: string;
  designTitle?: string;
  customDesign?: CustomDesignConfig;
  consentAccepted: boolean;
  noAiTrainingAccepted: boolean;
  sourceFilename?: string;
  sourceMimeType?: string;
  resultFilename?: string;
  resultMimeType?: string;
  provider?: string;
  latencyMs?: number;
  status: 'saved_preview' | 'completed' | 'failed' | 'unconfigured';
  errorMessage?: string;
  createdAt: string;
  expiresAt: string;
}

// --- YES Administrator CMS & Config ---

export interface ThemeConfig {
  id?: string;
  name: string;
  preset: 'galeria_marfil' | 'obsidiana' | 'arena_caribe' | 'mineral_urbano';
  bgColor: string;
  surfaceColor: string;
  inkColor: string;
  mutedInkColor: string;
  accentColor: string;
  buttonBgColor: string;
  buttonTextColor: string;
  borderColor: string;
  headingFont: 'Cormorant Garamond' | 'Playfair Display' | 'Manrope';
  bodyFont: 'Manrope' | 'Inter' | 'IBM Plex Mono';
  titleScale: 'compact' | 'normal' | 'editorial';
  buttonStyle: 'sharp' | 'soft' | 'rounded';
  spacingDensity: 'compact' | 'balanced' | 'airy';
  logoDarkUrl: string;
  logoLightUrl: string;
  faviconUrl?: string;
}

export interface HeroConfig {
  layout: 'diptych' | 'full_bleed' | 'editorial_center';
  eyebrow: string;
  titleLine1: string;
  titleLine2: string;
  description: string;
  primaryCtaLabel: string;
  primaryCtaTarget: string;
  secondaryCtaLabel: string;
  secondaryCtaTarget: string;
  tertiaryLabel: string;
  tertiaryTarget: string;
  footerCaption: string;
  textPosition: 'left' | 'center';
  overlayOpacity: number;
  leftImageUrl: string;
  leftImageLabel: string;
  leftImageTitle: string;
  rightImageUrl: string;
  rightImageLabel: string;
  rightImageTitle: string;
  mobileImageUrl?: string;
  videoUrl?: string;
  promoTag?: string;
}

export type PageSectionType =
  | 'hero'
  | 'collections'
  | 'catalog'
  | 'tryon'
  | 'customizer'
  | 'story'
  | 'promo_banner'
  | 'editorial_gallery'
  | 'testimonials'
  | 'newsletter';

export interface PageSectionConfig {
  id: string;
  type: PageSectionType;
  label: string;
  visible: boolean;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  videoUrl?: string;
  ctaLabel?: string;
  ctaTarget?: string;
  bgColor?: string;
  textColor?: string;
  items?: Array<{
    title: string;
    subtitle?: string;
    imageUrl?: string;
  }>;
}

export interface NavLinkConfig {
  id: string;
  label: string;
  target: string;
  visible: boolean;
  external?: boolean;
}

export interface FooterConfig {
  aboutText: string;
  shippingLines: string[];
  legalTitle: string;
  legalText: string;
  legalSubtext: string;
  copyrightText: string;
}

export interface SeoConfig {
  title: string;
  description: string;
  keywords: string;
  ogImageUrl: string;
  canonicalUrl: string;
  robotsIndex: boolean;
  googleAnalyticsId: string;
  metaPixelId: string;
}

export interface GeneralStoreSettings {
  businessName: string;
  slogan: string;
  currency: 'COP';
  country: string;
  taxRatePercent: number;
  shippingStandardCop: number;
  freeShippingThresholdCop: number;
  coverageZones: string;
  contactEmail: string;
  whatsapp: string;
  instagramUrl: string;
  tiktokUrl: string;
  domain: string;
  wompiEnabled: boolean;
  mercadopagoEnabled: boolean;
  transferEnabled: boolean;
}

export interface SiteContentSnapshot {
  theme: ThemeConfig;
  hero: HeroConfig;
  sections: PageSectionConfig[];
  navLinks: NavLinkConfig[];
  footer: FooterConfig;
  seo: SeoConfig;
  general: GeneralStoreSettings;
}

export interface SiteVersionRecord {
  id: string;
  label: string;
  actor: string;
  createdAt: string;
  snapshot: SiteContentSnapshot;
}

export interface CustomPage {
  id: string;
  slug: string;
  title: string;
  category: 'legal' | 'info' | 'envios' | 'editorial';
  content: string;
  visible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Promotion {
  id: string;
  code: string;
  title: string;
  description: string;
  bannerLabel: string;
  type: 'percent' | 'fixed';
  value: number;
  scope: 'all' | 'collection' | 'product';
  targetId?: string;
  minSubtotalCop: number;
  minQuantity: number;
  startDate?: string;
  endDate?: string;
  active: boolean;
  showBanner: boolean;
  usageCount: number;
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  folder: string;
  type: 'image' | 'video' | 'vector';
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  isSystemAsset?: boolean;
  createdAt: string;
}

export interface TryOnSettings {
  enabled: boolean;
  maxPerHour: number;
  retentionHours: number;
  allowedProductIds: string[];
  policyNote: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  actorRole: string;
  module: string;
  action: string;
  summary: string;
  createdAt: string;
}

// --- YES Virtual Fitting Manager ---

export interface FittingColorItem {
  id: string;
  code: string;
  name: string;
  hex: string;
  fabricImageUrl?: string;
  active: boolean;
  featured?: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt?: string;
}

export type FittingPrintLocation = 'pecho' | 'espalda' | 'manga' | 'frontal_grande' | 'bolsillo';
export type FittingPrintAlign = 'left' | 'center' | 'right';

export interface FittingPrintPlacement {
  location: FittingPrintLocation;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  align: FittingPrintAlign;
}

export interface FittingModelColorPhoto {
  modelId: string;
  frontImageUrl?: string;
  backImageUrl?: string;
  active: boolean;
}

export interface FittingGarmentColorConfig {
  colorId: string;
  referenceImageUrl?: string;
  backReferenceImageUrl?: string;
  availableSizes: string[];
  active: boolean;
  printPlacement?: FittingPrintPlacement;
  modelPhotos?: FittingModelColorPhoto[];
}

export interface FittingGarmentItem {
  id: string;
  productId?: string;
  collectionId?: string;
  sku?: string;
  name: string;
  description?: string;
  category: string;
  silhouette: GarmentSilhouette;
  fitType: string;
  neckType: string;
  sleeveType: string;
  material: string;
  composition: string;
  sizes: string[];
  priceCop: number;
  defaultColorId?: string;
  frontImageUrl: string;
  backImageUrl?: string;
  detailImageUrls: string[];
  colorConfigs: FittingGarmentColorConfig[];
  allowedDesignIds: string[];
  allowedModelIds: string[];
  active: boolean;
  featured?: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt?: string;
}

export interface FittingCustomTextPreset {
  id: string;
  text: string;
  active: boolean;
}

export interface FittingTypographyConfig {
  enabledFontIds: string[];
  defaultFontFamily: string;
  defaultTextSize: number;
  defaultTextColor: string;
  defaultTextAlign: FittingPrintAlign;
  allowBold: boolean;
  allowItalic: boolean;
  presets: FittingCustomTextPreset[];
}

export interface FittingAppearanceConfig {
  title: string;
  subtitle: string;
  welcomeText: string;
  coverImageUrl?: string;
  bgColor: string;
  surfaceColor: string;
  inkColor: string;
  accentColor: string;
  buttonBgColor: string;
  buttonTextColor: string;
  headingFont: string;
  bodyFont: string;
  buttonStyle: 'sharp' | 'soft' | 'rounded';
  visibleCategories: string[];
  modelOrderIds: string[];
  garmentOrderIds: string[];
  featuredDesignIds: string[];
  featuredColorIds: string[];
  showSelfUpload: boolean;
  showModelsTab: boolean;
  showCompareMode: boolean;
  showSizeSelector: boolean;
  showFrontBackToggle: boolean;
}

export interface FittingSnapshot {
  colors: FittingColorItem[];
  garments: FittingGarmentItem[];
  appearance: FittingAppearanceConfig;
  fittingTypography?: FittingTypographyConfig;
  enabledModelIds: string[];
  enabledDesignIds: string[];
  modelCategories: string[];
  garmentCategories: string[];
  designCategories: string[];
  updatedAt: string;
}

export interface FittingChangeLogEntry {
  id: string;
  actor: string;
  actorRole: string;
  section: string;
  action: string;
  summary: string;
  createdAt: string;
}

// --- YES Payments & Accounts Manager ---

export interface BankAccountConfig {
  id: string;
  kind: 'bank' | 'wallet';
  entityName: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderDocType: string;
  holderDocNumber: string;
  businessName?: string;
  logoUrl?: string;
  qrImageUrl?: string;
  instructions?: string;
  additionalInfo?: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt?: string;
}

export interface PaymentMethodConfig {
  id: string;
  code: string;
  name: string;
  kind: PaymentMethodKind;
  provider?: 'wompi' | 'mercadopago' | 'manual' | 'custom';
  description: string;
  logoUrl?: string;
  instructions: string;
  buyerMessage: string;
  conditions: string;
  requiresReceipt: boolean;
  featured: boolean;
  active: boolean;
  sortOrder: number;
  accountIds: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface PaymentReceiptRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  paymentReference: string;
  customerName: string;
  customerEmail: string;
  methodName: string;
  amountCop: number;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  note?: string;
  status: 'comprobante_recibido' | 'en_verificacion' | 'pago_confirmado' | 'pago_rechazado';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  uploadedAt: string;
}

export interface PaymentTransactionRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  paymentReference: string;
  methodName: string;
  methodKind: PaymentMethodKind;
  amountCop: number;
  currency: 'COP';
  status: OrderPaymentStatus;
  actor: string;
  source: 'checkout' | 'receipt_upload' | 'webhook' | 'admin' | 'refund';
  detail: string;
  externalTxId?: string;
  createdAt: string;
}

// --- YES Typography & Content Studio ---

export type TypographyElementKey =
  | 'logo'
  | 'heroTitle'
  | 'subtitle'
  | 'headings'
  | 'productDesc'
  | 'collectionDesc'
  | 'infoText'
  | 'buttons'
  | 'navMenu'
  | 'prices'
  | 'promoTags'
  | 'forms'
  | 'footer'
  | 'cart'
  | 'checkout'
  | 'editorial'
  | 'newsletter';

export interface CustomFontRecord {
  id: string;
  family: string;
  label: string;
  source: 'builtin' | 'google' | 'uploaded';
  format?: 'woff' | 'woff2' | 'ttf' | 'otf';
  filename?: string;
  url?: string;
  weights?: string;
  licenseNote?: string;
  active: boolean;
  createdAt: string;
}

export interface TypographyElementStyle {
  fontFamily: string;
  sizeDesktop: number;
  sizeTablet: number;
  sizeMobile: number;
  weight: number;
  color: string;
  lineHeight: number;
  letterSpacing: number;
  textTransform: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  textAlign: 'left' | 'center' | 'right' | 'justify';
  italic: boolean;
  bold: boolean;
  underline: boolean;
  paragraphSpacing: number;
}

export interface TypographyThemePreset {
  id: string;
  name: string;
  description: string;
  isBuiltin?: boolean;
  elements: Record<TypographyElementKey, TypographyElementStyle>;
  createdAt: string;
  updatedAt?: string;
}

export type RichContentBlockType =
  | 'heading'
  | 'subheading'
  | 'paragraph'
  | 'list'
  | 'link'
  | 'image'
  | 'divider'
  | 'callout';

export interface RichContentBlock {
  id: string;
  type: RichContentBlockType;
  text?: string;
  items?: string[];
  url?: string;
  linkLabel?: string;
  alt?: string;
  fontFamily?: string;
  color?: string;
  sizePx?: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface RichContentDocument {
  id: string;
  key: string;
  title: string;
  category:
    | 'productos'
    | 'colecciones'
    | 'portada'
    | 'promociones'
    | 'historia'
    | 'materiales'
    | 'confeccion'
    | 'envios'
    | 'politicas'
    | 'bienvenida';
  targetId?: string;
  blocks: RichContentBlock[];
  updatedAt: string;
}

export interface TypographySnapshot {
  elements: Record<TypographyElementKey, TypographyElementStyle>;
  sectionOverrides: Record<string, Partial<TypographyElementStyle>>;
  richContents: RichContentDocument[];
  customTexts?: Record<string, string>;
  activeThemeId?: string;
  updatedAt: string;
}

export interface TypographyVersionRecord {
  id: string;
  label: string;
  actor: string;
  createdAt: string;
  snapshot: TypographySnapshot;
}

export interface TypographyChangeLogEntry {
  id: string;
  actor: string;
  actorRole: string;
  section: string;
  action: string;
  summary: string;
  createdAt: string;
}

// --- Inventory, Admin Notifications & Fitting Accessories ---

export interface InventoryMovementRecord {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: 'entrada' | 'salida' | 'ajuste' | 'venta' | 'cancelacion';
  quantityDelta: number;
  previousStock: number;
  nextStock: number;
  size?: string;
  colorName?: string;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface AdminNotificationRecord {
  id: string;
  type:
    | 'new_order'
    | 'payment_confirmed'
    | 'order_canceled'
    | 'new_customer'
    | 'low_stock'
    | 'out_of_stock'
    | 'system';
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  targetTab?: AdminPermission;
  targetId?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationSettings {
  lowStockThreshold: number;
  alertEmail: string;
  emailEnabled: boolean;
  whatsappPhone: string;
  whatsappEnabled: boolean;
  notifyOnNewOrder: boolean;
  notifyOnPaymentConfirmed: boolean;
  notifyOnOrderCanceled: boolean;
  notifyOnNewCustomer: boolean;
  notifyOnLowStock: boolean;
}

export type FittingAccessoryCategory =
  | 'gorras'
  | 'sombreros'
  | 'gafas'
  | 'bolsos'
  | 'carteras'
  | 'collares'
  | 'pulseras'
  | 'aretes'
  | 'otros';

export interface FittingAccessoryItem {
  id: string;
  productId?: string;
  name: string;
  category: FittingAccessoryCategory;
  imageUrl: string;
  description: string;
  priceCop: number;
  colors: string[];
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt?: string;
}

export interface StoreTextEntry {
  key: string;
  group: string;
  label: string;
  defaultValue: string;
  value: string;
  multiline?: boolean;
  style?: Partial<TypographyElementStyle>;
  previousValue?: string;
  previousStyle?: Partial<TypographyElementStyle>;
  updatedAt?: string;
}

export interface StoreAnnouncement {
  id: string;
  title: string;
  message: string;
  type: 'top_bar' | 'popup' | 'banner' | 'inline';
  fontFamily: string;
  fontSizePx: number;
  textColor: string;
  bgColor: string;
  position: 'top' | 'bottom' | 'center';
  ctaLabel: string;
  ctaUrl: string;
  startDate: string;
  endDate: string;
  devices: 'all' | 'desktop' | 'mobile';
  placement: 'all' | 'home' | 'catalog' | 'checkout';
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingZone {
  id: string;
  name: string;
  regions: string;
  rateCop: number;
  freeThresholdCop: number;
  estimatedDays: string;
  carrierHint: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoreDatabase {
  adminCredential: AdminCredentialState | null;
  adminUsers: AdminUserRecord[];
  passwordResets: PasswordResetRequest[];
  collections: Collection[];
  products: Product[];
  designs: DesignAsset[];
  models: ModelReference[];
  orders: Order[];
  users: UserRecord[];
  customDesigns: SavedCustomDesign[];
  newsletter: NewsletterSubscriber[];
  community: CommunityPhoto[];
  fittingSessions: VirtualFittingSessionRecord[];
  draftSite: SiteContentSnapshot;
  publishedSite: SiteContentSnapshot;
  publishedAt: string;
  savedThemes: ThemeConfig[];
  siteVersions: SiteVersionRecord[];
  pages: CustomPage[];
  promotions: Promotion[];
  mediaLibrary: MediaAsset[];
  tryOnSettings: TryOnSettings;
  draftFitting: FittingSnapshot;
  publishedFitting: FittingSnapshot;
  fittingPublishedAt: string;
  fittingLogs: FittingChangeLogEntry[];
  fittingAccessories?: FittingAccessoryItem[];
  // Payments & Finance
  paymentMethods: PaymentMethodConfig[];
  bankAccounts: BankAccountConfig[];
  paymentReceipts: PaymentReceiptRecord[];
  paymentTransactions: PaymentTransactionRecord[];
  wompiPreparation?: {
    enabled: boolean;
    environment: 'sandbox' | 'production';
    publicKeyPlaceholder?: string;
    redirectUrl?: string;
    updatedAt?: string;
  };
  // Typography & Content Studio
  customFonts: CustomFontRecord[];
  typographyThemes: TypographyThemePreset[];
  draftTypography: TypographySnapshot;
  publishedTypography: TypographySnapshot;
  typographyPublishedAt: string;
  typographyVersions: TypographyVersionRecord[];
  typographyLogs: TypographyChangeLogEntry[];
  // Inventory & Notifications
  inventoryMovements?: InventoryMovementRecord[];
  adminNotifications?: AdminNotificationRecord[];
  notificationSettings?: NotificationSettings;
  // Storefront Texts, Announcements & Shipping Zones
  draftTexts?: StoreTextEntry[];
  publishedTexts?: StoreTextEntry[];
  textsPublishedAt?: string;
  announcements?: StoreAnnouncement[];
  shippingZones?: ShippingZone[];
  auditLogs: AuditLogEntry[];
  nextOrderSeq: number;
}
