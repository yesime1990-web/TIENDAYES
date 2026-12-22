import type {
  CustomFontRecord,
  DesignAsset,
  FittingAppearanceConfig,
  FittingColorItem,
  FittingGarmentItem,
  FittingSnapshot,
  FittingTypographyConfig,
  ModelReference,
  Product,
  StoreDatabase,
} from './types.ts';

export function createDefaultFittingTypography(fonts: CustomFontRecord[] = []): FittingTypographyConfig {
  const activeIds = fonts.filter((f) => f.active).map((f) => f.id);
  return {
    enabledFontIds: activeIds,
    defaultFontFamily: 'Cormorant Garamond',
    defaultTextSize: 16,
    defaultTextColor: '#141413',
    defaultTextAlign: 'center',
    allowBold: true,
    allowItalic: true,
    presets: [
      { id: 'txt-yes', text: 'Want It, Own It.', active: true },
      { id: 'txt-limited', text: 'Edición Limitada YES', active: true },
      { id: 'txt-cartagena', text: 'Cartagena · Colombia', active: true },
    ],
  };
}

export const DEFAULT_GARMENT_CATEGORIES = [
  'Camisetas',
  'Camisas',
  'Camisetas oversize',
  'Camisetas clásicas',
  'Camisetas femeninas',
  'Tops',
  'Crop tops',
  'Blusas',
  'Pantalones',
  'Jeans',
  'Faldas',
  'Vestidos',
  'Chaquetas',
  'Sudaderas',
  'Hoodies',
  'Buzos',
  'Gorras',
  'Sombreros',
  'Accesorios',
  'Otras prendas',
];

export const DEFAULT_MODEL_CATEGORIES = ['Editorial', 'Natural y diverso', 'Urbano', 'Cápsula'];

export function createDefaultFittingAppearance(
  modelIds: string[],
  garmentIds: string[],
  designIds: string[],
  colorIds: string[],
  categories: string[]
): FittingAppearanceConfig {
  return {
    title: 'YES Virtual Fitting',
    subtitle: 'Your style. Your identity. Your YES.',
    welcomeText: 'Descubre cómo luce cada prenda antes de hacerla tuya. Selecciona solo los elementos disponibles en nuestro catálogo publicado.',
    coverImageUrl: '/assets/aistudio/Gemini_Generated_Image_ta9l6nta9l6nta9l_220a8877.jpeg',
    bgColor: '#F6E8D4',
    surfaceColor: '#EFE0C9',
    inkColor: '#1A1A1A',
    accentColor: '#C4512E',
    buttonBgColor: '#0B4D5C',
    buttonTextColor: '#F6E8D4',
    headingFont: 'Cormorant Garamond',
    bodyFont: 'Manrope',
    buttonStyle: 'sharp',
    visibleCategories: categories,
    modelOrderIds: modelIds,
    garmentOrderIds: garmentIds,
    featuredDesignIds: designIds.slice(0, 4),
    featuredColorIds: colorIds.slice(0, 4),
    showSelfUpload: true,
    showModelsTab: true,
    showCompareMode: true,
    showSizeSelector: true,
    showFrontBackToggle: true,
  };
}

function mapProductToFittingCategory(p: Product): string {
  if (p.silhouette === 'camiseta_oversize') return 'Camisetas oversize';
  if (p.silhouette === 'camiseta_clasica') return 'Camisetas clásicas';
  if (p.silhouette === 'camiseta_mujer') return 'Camisetas femeninas';
  if (p.silhouette === 'crop_top') return 'Crop tops';
  if (p.silhouette === 'top_femenino') return 'Tops';
  if (p.category === 'camisetas') return 'Camisetas';
  if (p.category === 'tops') return 'Tops';
  return 'Otras prendas';
}

export function createInitialFittingSnapshot(source: {
  models: ModelReference[];
  products: Product[];
  designs: DesignAsset[];
}): FittingSnapshot {
  const now = new Date().toISOString();

  // Derive unique color palette dynamically from existing products
  const colorMap = new Map<string, FittingColorItem>();
  let cOrder = 1;
  for (const prod of source.products) {
    for (const c of prod.colors || []) {
      const code = (c.code || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 40);
      if (!colorMap.has(code)) {
        colorMap.set(code, {
          id: `fcol-${code}`,
          code,
          name: c.name,
          hex: /^#[0-9a-fA-F]{6}$/.test(c.hex) ? c.hex : '#F3EFE7',
          fabricImageUrl: '',
          active: true,
          featured: cOrder <= 4,
          sortOrder: cOrder++,
          createdAt: now,
        });
      }
    }
  }
  const colors = Array.from(colorMap.values());

  const enabledModelIds = source.models.filter((m) => m.active).map((m) => m.id);
  const enabledDesignIds = source.designs.filter((d) => d.active).map((d) => d.id);

  // Derive initial fitting garments from existing try-on compatible catalog products
  const garments: FittingGarmentItem[] = source.products
    .filter((p) => p.category !== 'accesorios' || p.silhouette === 'tote_bag')
    .map((p, idx) => {
      const colorConfigs = (p.colors || [])
        .map((c) => {
          const code = (c.code || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 40);
          const colItem = colorMap.get(code);
          if (!colItem) return null;
          return {
            colorId: colItem.id,
            referenceImageUrl: '',
            backReferenceImageUrl: '',
            availableSizes: [...(p.sizes || ['S', 'M', 'L'])],
            active: true,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      return {
        id: `fgar-${p.id}`,
        productId: p.id,
        sku: p.sku,
        name: p.name,
        category: mapProductToFittingCategory(p),
        silhouette: p.silhouette,
        fitType: p.fit || 'Regular',
        neckType: p.category === 'tops' ? 'Redondo suave' : 'Cuello rib reforzado',
        sleeveType: p.silhouette === 'crop_top' || p.silhouette === 'top_femenino' ? 'Corta ajustada' : 'Corta estructurada',
        material: p.grammage ? `Algodón ${p.grammage}` : 'Algodón premium',
        composition: p.composition || '100% Algodón orgánico',
        sizes: [...(p.sizes || ['XS', 'S', 'M', 'L', 'XL'])],
        priceCop: p.promoPriceCop && p.promoPriceCop > 0 && p.promoPriceCop < p.priceCop
          ? p.promoPriceCop
          : p.priceCop,
        frontImageUrl: p.frontImageUrl || '',
        backImageUrl: p.backImageUrl || '',
        detailImageUrls: Array.isArray(p.galleryUrls) ? [...p.galleryUrls] : [],
        colorConfigs,
        allowedDesignIds: (p.designIds || []).filter((id) => enabledDesignIds.includes(id)),
        allowedModelIds: [...enabledModelIds],
        active: p.available,
        featured: Boolean(p.featured) || idx < 3,
        sortOrder: idx + 1,
        createdAt: now,
      };
    });

  const designCategories = Array.from(
    new Set(source.designs.map((d) => d.category).filter(Boolean))
  );
  const garmentCategories = Array.from(
    new Set([...DEFAULT_GARMENT_CATEGORIES, ...garments.map((g) => g.category)])
  );
  const modelCategories = Array.from(
    new Set([
      ...DEFAULT_MODEL_CATEGORIES,
      ...source.models.map((m) => m.category).filter((x): x is string => Boolean(x)),
    ])
  );

  return {
    colors,
    garments,
    appearance: createDefaultFittingAppearance(
      enabledModelIds,
      garments.map((g) => g.id),
      enabledDesignIds,
      colors.map((c) => c.id),
      garmentCategories
    ),
    enabledModelIds,
    enabledDesignIds,
    modelCategories,
    garmentCategories,
    designCategories: designCategories.length > 0 ? designCategories : ['Ilustración de Autor'],
    updatedAt: now,
  };
}

export interface FittingValidationIssue {
  level: 'error' | 'warning';
  entity: 'garment' | 'color' | 'model' | 'design' | 'general';
  id?: string;
  message: string;
}

export function validateFittingSnapshotForPublish(
  snapshot: FittingSnapshot,
  store: StoreDatabase
): FittingValidationIssue[] {
  const issues: FittingValidationIssue[] = [];
  const activeColors = snapshot.colors.filter((c) => c.active);
  const activeColorMap = new Map(activeColors.map((c) => [c.id, c]));

  for (const c of activeColors) {
    if (!c.name.trim()) {
      issues.push({ level: 'error', entity: 'color', id: c.id, message: 'Un color activo no tiene nombre.' });
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(c.hex)) {
      issues.push({
        level: 'error',
        entity: 'color',
        id: c.id,
        message: `El color "${c.name || c.code}" tiene un código HEX inválido (${c.hex}).`,
      });
    }
  }

  const activeGarments = snapshot.garments.filter((g) => g.active);
  for (const g of activeGarments) {
    if (!g.name.trim()) {
      issues.push({ level: 'error', entity: 'garment', id: g.id, message: 'Hay una prenda activa sin nombre.' });
    }
    if (!Array.isArray(g.sizes) || g.sizes.length === 0) {
      issues.push({
        level: 'error',
        entity: 'garment',
        id: g.id,
        message: `La prenda "${g.name}" debe tener al menos una talla configurada.`,
      });
    }
    const enabledColorConfigs = (g.colorConfigs || []).filter(
      (cc) => cc.active && activeColorMap.has(cc.colorId)
    );
    if (enabledColorConfigs.length === 0) {
      issues.push({
        level: 'error',
        entity: 'garment',
        id: g.id,
        message: `La prenda "${g.name}" no tiene colores activos asociados.`,
      });
    }
    const hasAnyPhoto = Boolean(
      g.frontImageUrl || enabledColorConfigs.some((cc) => Boolean(cc.referenceImageUrl))
    );
    if (!hasAnyPhoto && !g.productId) {
      issues.push({
        level: 'error',
        entity: 'garment',
        id: g.id,
        message: `La prenda "${g.name}" no tiene fotografía frontal ni imagen de referencia por color.`,
      });
    } else if (!hasAnyPhoto && g.productId) {
      issues.push({
        level: 'warning',
        entity: 'garment',
        id: g.id,
        message: `La prenda "${g.name}" usa vista base del catálogo porque aún no tiene fotografía real subida.`,
      });
    }
  }

  for (const modelId of snapshot.enabledModelIds) {
    const model = store.models.find((m) => m.id === modelId);
    if (!model) continue;
    if (!model.imageUrl) {
      issues.push({
        level: 'error',
        entity: 'model',
        id: model.id,
        message: `El modelo "${model.name}" no tiene fotografía frontal cargada.`,
      });
    }
  }

  if (snapshot.enabledModelIds.length === 0 && !snapshot.appearance.showSelfUpload) {
    issues.push({
      level: 'warning',
      entity: 'general',
      message: 'No hay modelos habilitados ni carga de foto propia activa en el probador.',
    });
  }

  return issues;
}

export function buildFittingCatalogPayload(
  store: StoreDatabase,
  source: 'published' | 'draft' = 'published'
) {
  const snap = source === 'draft' ? store.draftFitting : store.publishedFitting;

  const modelOrderMap = new Map<string, number>();
  (snap.appearance.modelOrderIds || []).forEach((id, idx) => modelOrderMap.set(id, idx));

  const models = store.models
    .filter((m) => m.active && snap.enabledModelIds.includes(m.id))
    .sort((a, b) => {
      const fa = a.featured ? -1 : 0;
      const fb = b.featured ? -1 : 0;
      if (fa !== fb) return fa - fb;
      const oa = modelOrderMap.has(a.id) ? modelOrderMap.get(a.id)! : a.sortOrder ?? 999;
      const ob = modelOrderMap.has(b.id) ? modelOrderMap.get(b.id)! : b.sortOrder ?? 999;
      return oa - ob;
    });

  const colors = [...snap.colors]
    .filter((c) => c.active)
    .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  const activeColorIds = new Set(colors.map((c) => c.id));

  const designs = store.designs
    .filter((d) => d.active && d.activeInTryOn !== false && snap.enabledDesignIds.includes(d.id))
    .map(({ masterFilename: _mf, masterMimeType: _mm, ...safe }) => safe)
    .sort((a, b) => {
      const fa = a.featuredInTryOn ? -1 : 0;
      const fb = b.featuredInTryOn ? -1 : 0;
      if (fa !== fb) return fa - fb;
      return (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
    });
  const activeDesignIds = new Set(designs.map((d) => d.id));
  const activeModelIds = new Set(models.map((m) => m.id));

  const garmentOrderMap = new Map<string, number>();
  (snap.appearance.garmentOrderIds || []).forEach((id, idx) => garmentOrderMap.set(id, idx));

  const garments = [...snap.garments]
    .filter((g) => g.active)
    .map((g) => ({
      ...g,
      colorConfigs: (g.colorConfigs || [])
        .filter((cc) => cc.active && activeColorIds.has(cc.colorId))
        .map((cc) => ({
          ...cc,
          modelPhotos: (cc.modelPhotos || []).filter(
            (mp) => mp.active !== false && activeModelIds.has(mp.modelId)
          ),
        })),
      allowedDesignIds: (g.allowedDesignIds || []).filter((id) => activeDesignIds.has(id)),
      allowedModelIds: (g.allowedModelIds || []).filter((id) => activeModelIds.has(id)),
    }))
    .sort((a, b) => {
      const oa = garmentOrderMap.has(a.id) ? garmentOrderMap.get(a.id)! : a.sortOrder ?? 999;
      const ob = garmentOrderMap.has(b.id) ? garmentOrderMap.get(b.id)! : b.sortOrder ?? 999;
      return oa - ob;
    });

  const safeFonts = (store.customFonts || [])
    .filter((f) => f.active)
    .map(({ filename: _fn, ...safe }) => safe);
  const fittingTypography =
    snap.fittingTypography || createDefaultFittingTypography(store.customFonts || []);

  return {
    source,
    appearance: snap.appearance,
    fittingTypography,
    fonts: safeFonts,
    colors,
    garments,
    models,
    designs,
    modelCategories: snap.modelCategories,
    garmentCategories: Array.from(
      new Set([...(snap.garmentCategories || []), ...DEFAULT_GARMENT_CATEGORIES])
    ),
    designCategories: snap.designCategories,
    updatedAt: snap.updatedAt,
    publishedAt: store.fittingPublishedAt,
  };
}
