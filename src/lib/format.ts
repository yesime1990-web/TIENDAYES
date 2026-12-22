export function formatCop(amount: number): string {
  const formatted = new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return `$${formatted} COP`;
}

export function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

export function isSafeMediaUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/assets/') || url.startsWith('/api/media/') || url.startsWith('data:image/')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pendiente_pago: 'Pendiente de pago',
  confirmado: 'Pago confirmado',
  en_preparacion: 'En preparación',
  en_produccion: 'En producción',
  enviado: 'Enviado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getEffectivePrice(p: { priceCop: number; promoPriceCop?: number }): number {
  return p.promoPriceCop && p.promoPriceCop > 0 && p.promoPriceCop < p.priceCop
    ? p.promoPriceCop
    : p.priceCop;
}

export function isSafeLinkUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/') || url.startsWith('#')) return !url.includes('..');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pendiente_pago: 'Pendiente de pago',
  comprobante_recibido: 'Comprobante recibido',
  en_verificacion: 'En verificación',
  pago_confirmado: 'Pago confirmado',
  pago_rechazado: 'Pago rechazado',
  pago_vencido: 'Pago vencido',
  reembolso_solicitado: 'Reembolso solicitado',
  reembolsado: 'Reembolsado',
  // Legacy aliases
  pendiente_pasarela: 'Pendiente de pago',
  pendiente_verificacion: 'En verificación',
  confirmado: 'Pago confirmado',
  rechazado: 'Pago rechazado',
};

export const SIZE_GUIDE_ROWS = [
  { size: 'XS', chest: '48 cm', length: '66 cm', shoulder: '44 cm' },
  { size: 'S', chest: '51 cm', length: '69 cm', shoulder: '47 cm' },
  { size: 'M', chest: '54 cm', length: '72 cm', shoulder: '50 cm' },
  { size: 'L', chest: '58 cm', length: '75 cm', shoulder: '53 cm' },
  { size: 'XL', chest: '62 cm', length: '78 cm', shoulder: '56 cm' },
];

export const SILHOUETTE_LABELS: Record<string, string> = {
  camiseta_clasica: 'Camiseta Clásica',
  camiseta_oversize: 'Camiseta Oversize',
  camiseta_mujer: 'Camiseta Mujer',
  crop_top: 'Crop Top',
  top_femenino: 'Top Femenino',
  tote_bag: 'Tote Bag',
  gorra: 'Gorra',
  bolso: 'Bolso Atelier',
  panuelo: 'Pañuelo Textil',
};

export const COLOMBIA_DEPARTMENTS = [
  'Bogotá D.C.',
  'Bolívar',
  'Antioquia',
  'Valle del Cauca',
  'Atlántico',
  'Santander',
  'Cundinamarca',
  'Magdalena',
  'Risaralda',
  'Caldas',
  'Quindío',
  'Norte de Santander',
  'Tolima',
  'Huila',
  'Nariño',
  'Meta',
  'Córdoba',
  'Cesar',
  'Sucre',
  'Cauca',
];
