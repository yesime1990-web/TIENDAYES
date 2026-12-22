import type {
  CustomFontRecord,
  DesignAsset,
  FittingCatalogPayload,
  FittingChangeLogEntry,
  FittingConfigSummary,
  FittingSnapshot,
  FittingValidationIssue,
  GarmentSilhouette,
  ModelBodyType,
  ModelReference,
  ModelSkinTone,
  TryOnSettings,
} from '../../../types';

export type FittingSubTab =
  | 'dashboard'
  | 'models'
  | 'masks'
  | 'garments'
  | 'accessories'
  | 'colors'
  | 'designs'
  | 'typography'
  | 'associations'
  | 'appearance'
  | 'preview'
  | 'ai'
  | 'history';

export interface FittingManagerState {
  draft: FittingSnapshot;
  published: FittingSnapshot;
  draftCatalog: FittingCatalogPayload;
  publishedCatalog: FittingCatalogPayload;
  publishedAt?: string;
  hasUnpublishedChanges: boolean;
  validationIssues: FittingValidationIssue[];
  models: ModelReference[];
  designs: DesignAsset[];
  fonts?: CustomFontRecord[];
  backups?: Array<{ filename: string; sizeBytes: number; createdAt: string }>;
  products: Array<{
    id: string;
    sku: string;
    name: string;
    category: string;
    silhouette: GarmentSilhouette;
    priceCop: number;
    promoPriceCop?: number;
    sizes: string[];
    available: boolean;
  }>;
  collections: Array<{ id: string; name: string }>;
  tryOnSettings: TryOnSettings;
  providerSummary: FittingConfigSummary;
  fittingLogs: FittingChangeLogEntry[];
  sessions: Array<{
    id: string;
    mode: 'self' | 'model';
    productName: string;
    colorName: string;
    size: string;
    view: string;
    status: string;
    provider?: string;
    latencyMs?: number;
    errorMessage?: string;
    createdAt: string;
    expiresAt: string;
  }>;
}

export const SILHOUETTE_OPTIONS: Array<{ value: GarmentSilhouette; label: string }> = [
  { value: 'camiseta_oversize', label: 'Camiseta oversize' },
  { value: 'camiseta_clasica', label: 'Camiseta clásica' },
  { value: 'camiseta_mujer', label: 'Camiseta femenina' },
  { value: 'crop_top', label: 'Crop top' },
  { value: 'top_femenino', label: 'Top femenino' },
  { value: 'tote_bag', label: 'Tote bag' },
  { value: 'gorra', label: 'Gorra' },
  { value: 'bolso', label: 'Bolso' },
  { value: 'panuelo', label: 'Pañuelo' },
];

export const BODY_TYPE_OPTIONS: Array<{ value: ModelBodyType; label: string }> = [
  { value: 'delgada', label: 'Delgada' },
  { value: 'atletica', label: 'Atlética' },
  { value: 'media', label: 'Media' },
  { value: 'curvy', label: 'Curvy' },
];

export const SKIN_TONE_OPTIONS: Array<{ value: ModelSkinTone; label: string }> = [
  { value: 'claro', label: 'Claro' },
  { value: 'medio', label: 'Medio' },
  { value: 'oliva', label: 'Oliva' },
  { value: 'moreno', label: 'Moreno' },
  { value: 'oscuro', label: 'Oscuro' },
];

export const PRINT_LOCATION_OPTIONS: Array<{
  value: NonNullable<DesignAsset['printLocation']>;
  label: string;
}> = [
  { value: 'pecho', label: 'Pecho centrado' },
  { value: 'frontal_grande', label: 'Frontal grande' },
  { value: 'bolsillo', label: 'Bolsillo / Pecho izq.' },
  { value: 'espalda', label: 'Espalda' },
  { value: 'manga', label: 'Manga' },
];

export function parseCommaList(val: string): string[] {
  return Array.from(
    new Set(
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}
