import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Columns2,
  Download,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CustomDesignConfig,
  DesignAsset,
  FittingAppearanceConfig,
  FittingCatalogPayload,
  FittingColorItem,
  FittingConfigSummary,
  FittingGarmentItem,
  FittingPrintAlign,
  FittingPrintLocation,
  IntegrationStatus,
  ModelReference,
  Product,
  ProductColor,
  VirtualFittingSession,
} from '../types';
import { formatCop, isLightHex } from '../lib/format';
import { apiRequest, getAuthToken, getFittingClientId, resolveApiUrl } from '../lib/api';
import { AuthorArtworkSvg } from './AuthorArtworks';
import { GarmentVisual } from './GarmentVisual';
import { FabricPrintCanvas, MaskedShirtLayer } from './fitting/FabricPrintCanvas';
import { useStoreTexts } from '../lib/storeTexts';

interface VirtualTryOnSectionProps {
  fittingCatalog?: FittingCatalogPayload | null;
  products: Product[];
  designs: DesignAsset[];
  models: ModelReference[];
  integrations: IntegrationStatus;
  initialProduct?: Product | null;
  initialDesign?: DesignAsset | null;
  initialColor?: ProductColor | null;
  initialCustomDesign?: CustomDesignConfig | null;
  isAdminPreview?: boolean;
  onClearCustomDesign?: () => void;
  onAddToCart: (args: {
    product: Product;
    color: ProductColor;
    size: string;
    quantity: number;
    design?: DesignAsset;
    customDesign?: CustomDesignConfig;
  }) => void;
}

const DEFAULT_APPEARANCE: FittingAppearanceConfig = {
  title: 'YES Virtual Fitting',
  subtitle: 'Your style. Your identity. Your YES.',
  welcomeText: 'Descubre cómo luce cada prenda antes de hacerla tuya.',
  coverImageUrl: '',
  bgColor: '#FAFAFA',
  surfaceColor: '#F4F1EC',
  inkColor: '#0E0E0D',
  accentColor: '#8A765F',
  buttonBgColor: '#0E0E0D',
  buttonTextColor: '#FAFAFA',
  headingFont: 'Cormorant Garamond',
  bodyFont: 'Manrope',
  buttonStyle: 'sharp',
  visibleCategories: [],
  modelOrderIds: [],
  garmentOrderIds: [],
  featuredDesignIds: [],
  featuredColorIds: [],
  showSelfUpload: true,
  showModelsTab: true,
  showCompareMode: true,
  showSizeSelector: true,
  showFrontBackToggle: true,
};

function getButtonRadius(style: FittingAppearanceConfig['buttonStyle']): string {
  if (style === 'rounded') return '999px';
  if (style === 'soft') return '6px';
  return '0px';
}

function getPrintLocationPosition(location?: DesignAsset['printLocation'], view: 'front' | 'back' | 'profile' = 'front') {
  if (view === 'profile') {
    return { top: 44, left: 38, width: 24, height: 24 };
  }
  switch (location) {
    case 'bolsillo':
      return { top: 38, left: 53, width: 16, height: 16 };
    case 'manga':
      return { top: 40, left: 16, width: 16, height: 16 };
    case 'frontal_grande':
      return { top: 38, left: 26, width: 48, height: 44 };
    case 'espalda':
      return { top: 40, left: 28, width: 44, height: 42 };
    default:
      return { top: 44, left: 30, width: 40, height: 38 };
  }
}

export const VirtualTryOnSection: React.FC<VirtualTryOnSectionProps> = ({
  fittingCatalog,
  products,
  integrations,
  initialProduct,
  initialDesign,
  initialColor,
  initialCustomDesign,
  isAdminPreview = false,
  onClearCustomDesign,
  onAddToCart,
}) => {
  const { tx, tAttr } = useStoreTexts();
  // Strictly source all items from the published fittingCatalog (or draft catalog in admin preview)
  const appearance = fittingCatalog?.appearance || DEFAULT_APPEARANCE;
  const catalogGarments = useMemo(
    () => fittingCatalog?.garments || [],
    [fittingCatalog]
  );
  const catalogModels = useMemo(
    () => fittingCatalog?.models || [],
    [fittingCatalog]
  );
  const catalogColors = useMemo(
    () => fittingCatalog?.colors || [],
    [fittingCatalog]
  );
  const catalogDesigns = useMemo(
    () => fittingCatalog?.designs || [],
    [fittingCatalog]
  );
  const visibleCategorySet = useMemo(() => {
    const list = appearance.visibleCategories || [];
    return list.length > 0 ? new Set(list) : null;
  }, [appearance.visibleCategories]);

  const availableGarments = useMemo(() => {
    if (!visibleCategorySet) return catalogGarments;
    const filtered = catalogGarments.filter((g) => visibleCategorySet.has(g.category));
    return filtered.length > 0 ? filtered : catalogGarments;
  }, [catalogGarments, visibleCategorySet]);

  const garmentCategories = useMemo(
    () => Array.from(new Set(availableGarments.map((g) => g.category).filter(Boolean))),
    [availableGarments]
  );

  // Primary Modalities: A (self photo) vs B (YES virtual models)
  const [mode, setMode] = useState<'self' | 'model'>(() =>
    appearance.showModelsTab ? 'model' : 'self'
  );

  useEffect(() => {
    if (mode === 'model' && !appearance.showModelsTab && appearance.showSelfUpload) {
      setMode('self');
    } else if (mode === 'self' && !appearance.showSelfUpload && appearance.showModelsTab) {
      setMode('model');
    }
  }, [appearance.showModelsTab, appearance.showSelfUpload, mode]);

  // Selection state
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedGarmentId, setSelectedGarmentId] = useState<string>('');
  const [selectedDesignId, setSelectedDesignId] = useState<string>('');
  const [selectedColorId, setSelectedColorId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [view, setView] = useState<'front' | 'back' | 'profile'>('front');
  const [customDesign, setCustomDesign] = useState<CustomDesignConfig | null>(
    initialCustomDesign || null
  );

  // Modalidad B — Model Filters
  const [modelCategoryFilter, setModelCategoryFilter] = useState<string>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'femenino' | 'masculino' | 'unisex'>('all');
  const [bodyFilter, setBodyFilter] = useState<string>('all');
  const [skinFilter, setSkinFilter] = useState<string>('all');
  const [hairFilter, setHairFilter] = useState<string>('all');
  const [selectedModelId, setSelectedModelId] = useState<string>('');

  // Modalidad A — Own Photo Upload & Privacy Consent
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [uploadedPhotoError, setUploadedPhotoError] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);
  const [noAiTrainingAccepted, setNoAiTrainingAccepted] = useState<boolean>(true);
  const [showPrivacyInfo, setShowPrivacyInfo] = useState<boolean>(false);

  // Stage / View state
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [compareDesignId, setCompareDesignId] = useState<string>('');
  const [showResultTab, setShowResultTab] = useState<'preview' | 'ai_result'>('preview');

  // Interactive calibration (for studio reference preview only)
  const [overlayScale, setOverlayScale] = useState<number>(1);
  const [overlayOffsetX, setOverlayOffsetX] = useState<number>(0);
  const [overlayOffsetY, setOverlayOffsetY] = useState<number>(0);
  const [overlayRotation, setOverlayRotation] = useState<number>(0);
  const [overlayAlign, setOverlayAlign] = useState<FittingPrintAlign>('center');
  const [overlayLocation, setOverlayLocation] = useState<FittingPrintLocation | 'default'>('default');

  // Optional quick custom text driven by administrable fittingTypography config
  const fittingTypography = fittingCatalog?.fittingTypography;
  const activeCustomFonts = useMemo(
    () => (fittingCatalog?.fonts || []).filter((f) => f.active),
    [fittingCatalog?.fonts]
  );
  const [quickText, setQuickText] = useState<string>('');
  const [quickTextFont, setQuickTextFont] = useState<string>('');
  const [quickTextSize, setQuickTextSize] = useState<number>(16);
  const [quickTextColor, setQuickTextColor] = useState<string>('');
  const [quickTextAlign, setQuickTextAlign] = useState<FittingPrintAlign>('center');
  const [quickTextBold, setQuickTextBold] = useState<boolean>(false);
  const [quickTextItalic, setQuickTextItalic] = useState<boolean>(false);

  useEffect(() => {
    if (!fittingTypography) return;
    setQuickTextFont((prev) => prev || fittingTypography.defaultFontFamily || 'Cormorant Garamond');
    setQuickTextSize(fittingTypography.defaultTextSize || 16);
    setQuickTextColor((prev) => prev || fittingTypography.defaultTextColor || '#0E0E0D');
    setQuickTextAlign(fittingTypography.defaultTextAlign || 'center');
  }, [
    fittingTypography?.defaultFontFamily,
    fittingTypography?.defaultTextSize,
    fittingTypography?.defaultTextColor,
    fittingTypography?.defaultTextAlign,
  ]);

  // Inject uploaded WOFF2/WOFF/TTF/OTF fonts dynamically for live preview & storefront
  useEffect(() => {
    const styleId = 'fitting-custom-fonts-live';
    const uploadFonts = activeCustomFonts.filter((f) => f.source === 'uploaded' && f.url);
    if (uploadFonts.length === 0) return;
    let el = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = uploadFonts
      .filter((f) => typeof f.url === 'string' && /^\/api\/fonts\/[a-zA-Z0-9._\-]+$/.test(f.url))
      .map((f) => {
        const format =
          f.format === 'woff2'
            ? 'woff2'
            : f.format === 'woff'
            ? 'woff'
            : f.format === 'otf'
            ? 'opentype'
            : 'truetype';
        const safeFamily = f.family.replace(/[^a-zA-Z0-9\s\-]/g, '');
        return `@font-face { font-family: "${safeFamily}"; src: url("${f.url}") format("${format}"); font-display: swap; }`;
      })
      .join('\n');
  }, [activeCustomFonts]);

  // Backend config, generation status & private history
  const [config, setConfig] = useState<FittingConfigSummary | null>(null);
  const [history, setHistory] = useState<VirtualFittingSession[]>([]);
  const [generating, setGenerating] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [genError, setGenError] = useState<string | null>(null);
  const [genNotice, setGenNotice] = useState<string | null>(null);
  const [activeAiSession, setActiveAiSession] = useState<VirtualFittingSession | null>(null);
  const [activeAiBlobUrl, setActiveAiBlobUrl] = useState<string | null>(null);
  const [savingLook, setSavingLook] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const garmentSelectRef = useRef<HTMLSelectElement>(null);

  const categoryFilteredGarments = useMemo(() => {
    if (categoryFilter === 'all') return availableGarments;
    return availableGarments.filter((g) => g.category === categoryFilter);
  }, [availableGarments, categoryFilter]);

  const activeGarment: FittingGarmentItem | null = useMemo(() => {
    return (
      categoryFilteredGarments.find((g) => g.id === selectedGarmentId) ||
      availableGarments.find((g) => g.id === selectedGarmentId) ||
      categoryFilteredGarments[0] ||
      availableGarments[0] ||
      null
    );
  }, [categoryFilteredGarments, availableGarments, selectedGarmentId]);

  // Colors strictly associated with the selected garment
  const colorById = useMemo(() => {
    const map = new Map<string, FittingColorItem>();
    for (const c of catalogColors) map.set(c.id, c);
    return map;
  }, [catalogColors]);

  const garmentColorOptions = useMemo(() => {
    if (!activeGarment) return [];
    const featuredIds = new Set(appearance.featuredColorIds || []);
    return (activeGarment.colorConfigs || [])
      .filter((cc) => cc.active && colorById.has(cc.colorId))
      .map((cc) => ({ config: cc, color: colorById.get(cc.colorId)! }))
      .sort((a, b) => {
        const fa = featuredIds.has(a.color.id) ? -1 : 0;
        const fb = featuredIds.has(b.color.id) ? -1 : 0;
        if (fa !== fb) return fa - fb;
        return (a.color.sortOrder ?? 999) - (b.color.sortOrder ?? 999);
      });
  }, [activeGarment, colorById, appearance.featuredColorIds]);

  const activeColorOption = useMemo(() => {
    return (
      garmentColorOptions.find((opt) => opt.color.id === selectedColorId) ||
      (activeGarment?.defaultColorId
        ? garmentColorOptions.find((opt) => opt.color.id === activeGarment.defaultColorId)
        : undefined) ||
      garmentColorOptions[0] ||
      null
    );
  }, [garmentColorOptions, selectedColorId, activeGarment?.defaultColorId]);

  const activeColor: ProductColor | null = customDesign
    ? {
        name: customDesign.colorName,
        hex: customDesign.colorHex,
        code: customDesign.colorName.toLowerCase().replace(/\s+/g, '-'),
      }
    : activeColorOption
    ? {
        name: activeColorOption.color.name,
        hex: activeColorOption.color.hex,
        code: activeColorOption.color.code,
      }
    : null;

  // Sizes strictly derived from the selected garment color configuration (or garment sizes)
  const availableSizes = useMemo(() => {
    if (activeColorOption && activeColorOption.config.availableSizes.length > 0) {
      return activeColorOption.config.availableSizes;
    }
    return activeGarment?.sizes || [];
  }, [activeColorOption, activeGarment]);

  useEffect(() => {
    if (availableSizes.length > 0 && !availableSizes.includes(selectedSize)) {
      setSelectedSize(availableSizes[0]);
    } else if (availableSizes.length === 0) {
      setSelectedSize('');
    }
  }, [availableSizes, selectedSize]);

  // Designs strictly allowed for the selected garment (manual association!)
  const allowedDesigns = useMemo(() => {
    if (!activeGarment) return [];
    const allowedSet = new Set(activeGarment.allowedDesignIds || []);
    const featuredSet = new Set(appearance.featuredDesignIds || []);
    return catalogDesigns
      .filter((d) => allowedSet.has(d.id))
      .sort((a, b) => {
        const fa = featuredSet.has(a.id) || a.featuredInTryOn ? -1 : 0;
        const fb = featuredSet.has(b.id) || b.featuredInTryOn ? -1 : 0;
        if (fa !== fb) return fa - fb;
        return (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
      });
  }, [activeGarment, catalogDesigns, appearance.featuredDesignIds]);

  const activeDesign: DesignAsset | null = useMemo(() => {
    if (selectedDesignId === 'none') return null;
    return allowedDesigns.find((d) => d.id === selectedDesignId) || allowedDesigns[0] || null;
  }, [allowedDesigns, selectedDesignId]);

  const secondaryDesign: DesignAsset | null = useMemo(() => {
    return (
      allowedDesigns.find((d) => d.id === compareDesignId) ||
      allowedDesigns.find((d) => d.id !== activeDesign?.id) ||
      allowedDesigns[0] ||
      null
    );
  }, [allowedDesigns, compareDesignId, activeDesign]);

  // Models strictly allowed for the selected garment (manual association!)
  const compatibleModels = useMemo(() => {
    if (!activeGarment) return catalogModels;
    const allowedSet = new Set(activeGarment.allowedModelIds || []);
    return catalogModels.filter((m) => allowedSet.has(m.id));
  }, [activeGarment, catalogModels]);

  const availableModelCategories = useMemo(
    () =>
      Array.from(
        new Set(
          compatibleModels
            .map((m) => m.category || (m.line === 'editorial' ? 'Editorial' : 'Natural y diverso'))
            .filter(Boolean)
        )
      ),
    [compatibleModels]
  );

  const availableHairStyles = useMemo(
    () => Array.from(new Set(compatibleModels.map((m) => m.hairStyle).filter(Boolean))),
    [compatibleModels]
  );

  const availableBodyTypes = useMemo(
    () => Array.from(new Set(compatibleModels.map((m) => m.bodyType).filter(Boolean))),
    [compatibleModels]
  );

  const availableSkinTones = useMemo(
    () => Array.from(new Set(compatibleModels.map((m) => m.skinTone).filter(Boolean))),
    [compatibleModels]
  );

  const filteredModels = useMemo(
    () =>
      compatibleModels.filter((m) => {
        const mCat = m.category || (m.line === 'editorial' ? 'Editorial' : 'Natural y diverso');
        if (modelCategoryFilter !== 'all' && mCat !== modelCategoryFilter) return false;
        if (genderFilter !== 'all' && m.gender !== genderFilter) return false;
        if (bodyFilter !== 'all' && m.bodyType !== bodyFilter) return false;
        if (skinFilter !== 'all' && m.skinTone !== skinFilter) return false;
        if (hairFilter !== 'all' && m.hairStyle !== hairFilter) return false;
        return true;
      }),
    [compatibleModels, modelCategoryFilter, genderFilter, bodyFilter, skinFilter, hairFilter]
  );

  const activeModel: ModelReference | null = useMemo(() => {
    return (
      filteredModels.find((m) => m.id === selectedModelId) ||
      compatibleModels.find((m) => m.id === selectedModelId) ||
      filteredModels[0] ||
      compatibleModels[0] ||
      null
    );
  }, [filteredModels, compatibleModels, selectedModelId]);

  // Linked catalog product (when this fitting garment corresponds to a store product)
  const linkedProduct: Product | null = useMemo(() => {
    if (!activeGarment?.productId) return null;
    return products.find((p) => p.id === activeGarment.productId) || null;
  }, [activeGarment, products]);

  // Apply saved garment+color placement or design placement defaults when switching garment, color, or design
  useEffect(() => {
    if (customDesign) return;
    const saved = activeColorOption?.config.printPlacement;
    if (saved) {
      setOverlayLocation(saved.location);
      setOverlayAlign(saved.align);
      setOverlayScale(saved.scale);
      setOverlayOffsetX(saved.offsetX);
      setOverlayOffsetY(saved.offsetY);
      setOverlayRotation(saved.rotation);
      return;
    }
    setOverlayLocation('default');
    setOverlayAlign(activeDesign?.defaultAlign || 'center');
    setOverlayRotation(activeDesign?.defaultRotation || 0);
    if (!activeDesign) {
      setOverlayScale(1);
      setOverlayOffsetX(0);
      setOverlayOffsetY(0);
      return;
    }
    const maxRatio = Math.max(0.35, Math.min(1.25, (activeDesign.maxSizePercent || 72) / 72));
    setOverlayScale(Number(Math.min(1, maxRatio).toFixed(2)));
    setOverlayOffsetX(activeDesign.defaultPosX || 0);
    setOverlayOffsetY(activeDesign.defaultPosY || 0);
  }, [
    activeGarment?.id,
    activeColorOption?.color.id,
    activeColorOption?.config.printPlacement,
    activeDesign?.id,
    activeDesign?.defaultPosX,
    activeDesign?.defaultPosY,
    activeDesign?.defaultRotation,
    activeDesign?.defaultAlign,
    activeDesign?.maxSizePercent,
    customDesign,
  ]);

  const handleResetPlacement = () => {
    const saved = activeColorOption?.config.printPlacement;
    if (saved) {
      setOverlayLocation(saved.location);
      setOverlayAlign(saved.align);
      setOverlayScale(saved.scale);
      setOverlayOffsetX(saved.offsetX);
      setOverlayOffsetY(saved.offsetY);
      setOverlayRotation(saved.rotation);
      return;
    }
    setOverlayLocation('default');
    setOverlayAlign(activeDesign?.defaultAlign || 'center');
    setOverlayRotation(activeDesign?.defaultRotation || 0);
    const maxRatio = activeDesign?.maxSizePercent
      ? Math.max(0.35, Math.min(1.25, activeDesign.maxSizePercent / 72))
      : 1;
    setOverlayScale(Number(Math.min(1, maxRatio).toFixed(2)));
    setOverlayOffsetX(activeDesign?.defaultPosX || 0);
    setOverlayOffsetY(activeDesign?.defaultPosY || 0);
  };

  // Sync external navigation triggers (PDP or Customizer)
  useEffect(() => {
    if (!initialProduct) return;
    const match = availableGarments.find((g) => g.productId === initialProduct.id);
    if (match) {
      setSelectedGarmentId(match.id);
      setCategoryFilter('all');
    }
  }, [initialProduct, availableGarments]);

  useEffect(() => {
    if (initialDesign) setSelectedDesignId(initialDesign.id);
  }, [initialDesign]);

  useEffect(() => {
    if (!initialColor) return;
    const match = catalogColors.find(
      (c) =>
        c.code.toLowerCase() === initialColor.code.toLowerCase() ||
        c.hex.toLowerCase() === initialColor.hex.toLowerCase()
    );
    if (match) setSelectedColorId(match.id);
  }, [initialColor, catalogColors]);

  useEffect(() => {
    if (initialCustomDesign) {
      setCustomDesign(initialCustomDesign);
      setView(initialCustomDesign.placement === 'espalda' ? 'back' : 'front');
      if (initialCustomDesign.size) setSelectedSize(initialCustomDesign.size);
      if (initialCustomDesign.designId) setSelectedDesignId(initialCustomDesign.designId);
      setOverlayScale(Math.max(0.5, Math.min(1.35, initialCustomDesign.scale || 1)));
      setOverlayOffsetY(
        Math.max(-20, Math.min(20, Math.round((initialCustomDesign.offsetY || 0) * 0.35)))
      );
      setGenNotice('Diseño personalizado cargado desde el estudio. Selecciona modelo o sube tu foto.');
    }
  }, [initialCustomDesign]);

  // Reset view if selected model does not have profile/back view
  useEffect(() => {
    if (!appearance.showFrontBackToggle && view !== 'front') {
      setView('front');
    }
  }, [appearance.showFrontBackToggle, view]);

  // Load fitting config & private session history
  const refreshFittingState = useCallback(async () => {
    if (isAdminPreview) return;
    try {
      const [cfg, hist] = await Promise.all([
        apiRequest<FittingConfigSummary>('/api/fitting/config'),
        apiRequest<{ sessions: VirtualFittingSession[] }>('/api/fitting/history'),
      ]);
      setConfig(cfg);
      setHistory(hist.sessions || []);
    } catch {
      // ignore silent fetch failures
    }
  }, [isAdminPreview]);

  useEffect(() => {
    refreshFittingState();
  }, [refreshFittingState]);

  // Processing timer
  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [generating]);

  useEffect(() => {
    return () => {
      if (activeAiBlobUrl) URL.revokeObjectURL(activeAiBlobUrl);
    };
  }, [activeAiBlobUrl]);

  const handleUploadPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedPhotoError(null);
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      setUploadedPhotoError('Formato no soportado. Usa JPG, JPEG, PNG o WEBP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setUploadedPhotoError('La fotografía supera el máximo permitido de 8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedPhotoUrl(reader.result);
        setMode('self');
        setActiveAiSession(null);
        setActiveAiBlobUrl(null);
        setShowResultTab('preview');
        setGenError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const loadPrivateResultAsset = async (sessionId: string) => {
    const headers: Record<string, string> = {
      'X-Fitting-Client': getFittingClientId(),
    };
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const resp = await fetch(resolveApiUrl(`/api/fitting/asset/${encodeURIComponent(sessionId)}/result`), {
      headers,
    });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return URL.createObjectURL(blob);
  };

  const handleGenerateAiTryOn = async () => {
    if (isAdminPreview) {
      setGenNotice('Vista previa del borrador activa: publica los cambios para ejecutar pruebas IA con clientes.');
      return;
    }
    setGenError(null);
    setGenNotice(null);

    if (!activeGarment || !activeColor) {
      setGenError('Selecciona una prenda y color válidos para continuar.');
      return;
    }
    if (mode === 'self' && !uploadedPhotoUrl) {
      setGenError('Sube primero tu fotografía (JPG, JPEG, PNG o WEBP) para probar la prenda en ti.');
      return;
    }
    if (mode === 'model' && !activeModel) {
      setGenError('No hay ningún modelo compatible asignado a esta prenda.');
      return;
    }
    if (!consentAccepted) {
      setGenError('Marca la autorización de privacidad para procesar la imagen de forma segura.');
      return;
    }

    setGenerating(true);
    try {
      const res = await apiRequest<{
        configured: boolean;
        session: VirtualFittingSession;
        remainingQuota?: number;
      }>('/api/fitting/generate', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          modelId: mode === 'model' ? activeModel?.id : undefined,
          personImageDataUrl: mode === 'self' ? uploadedPhotoUrl : undefined,
          garmentId: activeGarment.id,
          productId: activeGarment.productId || undefined,
          colorId: activeColorOption?.color.id || undefined,
          colorCode: activeColor.code,
          colorName: activeColor.name,
          colorHex: activeColor.hex,
          size: selectedSize || activeGarment.sizes[0] || 'M',
          view,
          designId: customDesign?.artworkSource === 'library' ? customDesign.designId : activeDesign?.id,
          customDesign: customDesign || undefined,
          consentAccepted: true,
          noAiTrainingAccepted,
        }),
      });

      setActiveAiSession(res.session);
      if (res.session.hasResultPhoto) {
        const blobUrl = await loadPrivateResultAsset(res.session.id);
        if (blobUrl) {
          if (activeAiBlobUrl) URL.revokeObjectURL(activeAiBlobUrl);
          setActiveAiBlobUrl(blobUrl);
          setShowResultTab('ai_result');
        }
      }
      setGenNotice(`Resultado generado con éxito (${res.session.provider?.toUpperCase() || 'IA'}).`);
      await refreshFittingState();
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : 'La generación con IA falló. Verifica tu conexión y vuelve a intentarlo.'
      );
      await refreshFittingState();
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveVisualization = async () => {
    if (isAdminPreview || !activeGarment || !activeColor) return;
    setSavingLook(true);
    setGenNotice(null);
    setGenError(null);
    try {
      await apiRequest('/api/fitting/save-look', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          modelId: mode === 'model' ? activeModel?.id : undefined,
          garmentId: activeGarment.id,
          productId: activeGarment.productId || activeGarment.id,
          colorCode: activeColor.code,
          colorName: activeColor.name,
          colorHex: activeColor.hex,
          size: selectedSize || activeGarment.sizes[0] || 'M',
          view,
          designId: activeDesign?.id,
          customDesign: customDesign || undefined,
          consentAccepted,
          noAiTrainingAccepted,
        }),
      });
      setGenNotice('Visualización guardada en tu historial privado.');
      await refreshFittingState();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'No se pudo guardar la visualización.');
    } finally {
      setSavingLook(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await apiRequest(`/api/fitting/session/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (activeAiSession?.id === id) {
        setActiveAiSession(null);
        setActiveAiBlobUrl(null);
        setShowResultTab('preview');
      }
      await refreshFittingState();
      setGenNotice('Fotografía y registro eliminados definitivamente.');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    }
  };

  const handleDeleteAllMyPhotos = async () => {
    try {
      await apiRequest('/api/fitting/history', { method: 'DELETE' });
      setUploadedPhotoUrl(null);
      setActiveAiSession(null);
      setActiveAiBlobUrl(null);
      setShowResultTab('preview');
      await refreshFittingState();
      setGenNotice('Todas tus fotografías personales y resultados fueron eliminados del servidor.');
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'No se pudieron eliminar las fotografías.');
    }
  };

  const handleDownloadSnapshot = () => {
    const sourceUrl =
      activeAiBlobUrl ||
      (mode === 'self' ? uploadedPhotoUrl : activeModel?.imageUrl) ||
      activeColorOption?.config.referenceImageUrl ||
      activeGarment?.frontImageUrl;
    if (!sourceUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 900;
      canvas.height = img.naturalHeight || 1200;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const barHeight = Math.round(canvas.height * 0.055);
      ctx.fillStyle = 'rgba(14,14,13,0.8)';
      ctx.fillRect(0, canvas.height - barHeight, canvas.width, barHeight);
      ctx.fillStyle = '#FAFAFA';
      ctx.font = `${Math.max(15, Math.round(canvas.width * 0.022))}px serif`;
      ctx.fillText(
        `${appearance.title.toUpperCase()} · ${activeGarment?.name || ''} · ${activeColor?.name || ''}`,
        24,
        canvas.height - barHeight * 0.36
      );

      const link = document.createElement('a');
      link.download = `YES_virtual_fitting_${activeGarment?.sku || 'look'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = sourceUrl;
  };

  const buttonRadius = getButtonRadius(appearance.buttonStyle);
  const sectionStyle: React.CSSProperties = {
    backgroundColor: appearance.bgColor || '#FFFFFF',
    color: appearance.inkColor || '#1A1A1A',
    fontFamily: `"${appearance.bodyFont || 'Manrope'}", sans-serif`,
  };
  const headingStyle: React.CSSProperties = {
    fontFamily: `"${appearance.headingFont || 'Cormorant Garamond'}", Georgia, serif`,
    color: appearance.inkColor || '#0E0E0D',
  };
  const primaryButtonStyle: React.CSSProperties = {
    backgroundColor: appearance.buttonBgColor || '#0E0E0D',
    color: appearance.buttonTextColor || '#FAFAFA',
    borderRadius: buttonRadius,
  };
  const surfaceStyle: React.CSSProperties = {
    backgroundColor: appearance.surfaceColor || '#F4F1EC',
  };

  // Resolve exact manual photo for [model + garment + color] — NEVER tinted automatically
  const activeModelColorPhoto = useMemo(() => {
    if (mode !== 'model' || !activeModel || !activeColorOption) return null;
    return (
      (activeColorOption.config.modelPhotos || []).find(
        (mp) => mp.modelId === activeModel.id && mp.active !== false
      ) || null
    );
  }, [mode, activeModel, activeColorOption]);

  // Resolve real garment photo for selected view/color
  const realGarmentFrontPhoto =
    activeColorOption?.config.referenceImageUrl || activeGarment?.frontImageUrl || '';
  const realGarmentBackPhoto =
    activeColorOption?.config.backReferenceImageUrl || activeGarment?.backImageUrl || '';
  const activeRealGarmentPhoto = view === 'back' && realGarmentBackPhoto ? realGarmentBackPhoto : realGarmentFrontPhoto;

  const isSelfModeMissingPhoto = mode === 'self' && !uploadedPhotoUrl;
  const isModelMissing = mode === 'model' && !activeModel;

  const hasExactModelColorPhoto =
    mode === 'model' &&
    Boolean(
      view === 'back'
        ? activeModelColorPhoto?.backImageUrl
        : activeModelColorPhoto?.frontImageUrl
    );

  const stagePhotoUrl =
    mode === 'self'
      ? uploadedPhotoUrl
      : view === 'back'
      ? activeModelColorPhoto?.backImageUrl || activeModel?.backImageUrl || null
      : view === 'profile'
      ? activeModel?.profileImageUrl || activeModelColorPhoto?.frontImageUrl || activeModel?.imageUrl || null
      : activeModelColorPhoto?.frontImageUrl || activeModel?.imageUrl || null;

  const surfaceHex = activeColor?.hex || '#F3EFE7';
  const isGarmentSurfaceLight = isLightHex(surfaceHex);
  const useLightTextBlend =
    mode === 'self'
      ? isGarmentSurfaceLight
      : activeModel?.defaultGarmentColor
      ? isLightHex(activeModel.defaultGarmentColor)
      : isGarmentSurfaceLight;

  const maxAllowedScale = activeDesign?.maxSizePercent
    ? Math.max(0.5, Math.min(1.4, activeDesign.maxSizePercent / 72))
    : 1.35;

  const renderLookCanvas = (design: DesignAsset | null, label?: string) => {
    const showAiImage = showResultTab === 'ai_result' && activeAiBlobUrl && !label;
    const isCustomUpload = Boolean(
      customDesign?.artworkSource === 'upload' && customDesign.uploadedDataUrl && !label
    );

    const resolvedLocation =
      overlayLocation !== 'default'
        ? overlayLocation
        : activeColorOption?.config.printPlacement?.location || design?.printLocation;
    const basePlacement =
      mode === 'model' && resolvedLocation && activeModel?.printZones?.[resolvedLocation]
        ? activeModel.printZones[resolvedLocation]!
        : getPrintLocationPosition(resolvedLocation, view);
    const garmentArea =
      mode === 'model' &&
      activeModel?.garmentArea &&
      view === 'front' &&
      overlayLocation === 'default' &&
      !resolvedLocation
        ? activeModel.garmentArea
        : basePlacement;

    const activeMaskUrl =
      mode === 'model' && !hasExactModelColorPhoto && view !== 'profile'
        ? view === 'back'
          ? activeModel?.backShirtMaskUrl || null
          : activeModel?.shirtMaskUrl || null
        : null;
    const enableMaskRecolor = Boolean(activeMaskUrl && activeColor?.hex && stagePhotoUrl);
    const effectiveText = customDesign?.customText || quickText.trim() || undefined;
    const effectiveTextColor = customDesign?.textColor || quickTextColor || undefined;
    const effectiveTextFontFamily = customDesign?.customText ? undefined : quickTextFont || undefined;
    const preserveOriginal = isCustomUpload ? true : design?.preserveOriginalColors !== false;

    return (
      <div className="relative aspect-[3/4] w-full bg-[#FAF8F5] border border-[#D8C1A3] overflow-hidden">
        {generating && !label ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#FFFFFF]">
            <Loader2 className="w-7 h-7 animate-spin text-[#1A1A1A] mb-4" strokeWidth={1.5} />
            <p className="text-2xl text-[#1A1A1A]" style={headingStyle}>
              Generando prueba virtual
            </p>
            <p className="mt-2 text-[12.5px] text-[#4F4438] max-w-[28ch]">
              Preservando identidad, caída de la tela, pliegues e ilustración original YES.
            </p>
            <span className="mt-4 font-mono text-[12px] text-[#4F4438] tabular-nums">
              {elapsedSec}s transcurridos
            </span>
          </div>
        ) : showAiImage ? (
          <img
            src={activeAiBlobUrl!}
            alt="Resultado real generado por IA en YES Virtual Fitting"
            className="w-full h-full object-cover object-top"
          />
        ) : isSelfModeMissingPhoto ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#FFFFFF]">
            <Camera className="w-8 h-8 mb-4" style={{ color: appearance.accentColor }} strokeWidth={1.4} />
            <p className="text-2xl" style={headingStyle}>
              Sube tu fotografía
            </p>
            <p className="mt-2 text-[13px] text-[#4F4438] max-w-[30ch] leading-relaxed">
              Para mejores resultados usa luz frontal natural, fondo sencillo y encuadre de cuerpo completo o desde la cintura.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={primaryButtonStyle}
              className="mt-6 px-6 py-3 text-[11.5px] tracking-[0.14em] uppercase cursor-pointer"
            >
              Subir mi foto
            </button>
          </div>
        ) : isModelMissing ? (
          activeRealGarmentPhoto ? (
            <div className="relative w-full h-full bg-[#FFFFFF]">
              <img
                src={activeRealGarmentPhoto}
                alt={activeGarment?.name || 'Prenda YES'}
                className="w-full h-full object-contain p-4"
              />
              <p className="absolute top-3 left-3 right-3 bg-[#FFFFFF]/92 border border-[#D8C1A3] px-3 py-1.5 text-[11px] text-[#4F4438] text-center">
                Esta prenda aún no tiene modelos compatibles asignados. Mostrando fotografía real de la prenda.
              </p>
            </div>
          ) : activeGarment?.productId ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#FFFFFF]">
              <GarmentVisual
                silhouette={activeGarment.silhouette}
                colorHex={surfaceHex}
                view={view === 'back' ? 'back' : 'front'}
                artworkKey={design?.artworkKey}
                externalPhotoUrl={activeRealGarmentPhoto || undefined}
                watermarked
              />
              <p className="mt-2 text-[11px] font-mono text-[#4F4438] text-center">
                Sin modelos compatibles asignados a esta prenda todavía.
              </p>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#FFFFFF]">
              <p className="text-xl" style={headingStyle}>
                Sin modelo compatible
              </p>
              <p className="mt-2 text-[12.5px] text-[#4F4438] max-w-[30ch]">
                Asigna al menos un modelo a esta prenda desde el administrador del probador o sube tu propia foto.
              </p>
            </div>
          )
        ) : view === 'back' && (mode === 'self' || !activeModel?.backImageUrl) ? (
          realGarmentBackPhoto ? (
            <div className="relative w-full h-full bg-[#FFFFFF]">
              <img
                src={realGarmentBackPhoto}
                alt={`Vista posterior ${activeGarment?.name || ''}`}
                className="w-full h-full object-contain p-4"
              />
              {(isCustomUpload || design || customDesign?.customText) && (
                <FabricPrintCanvas
                  baseImageUrl={realGarmentBackPhoto}
                  baseFitMode="contain"
                  artworkUrl={
                    isCustomUpload
                      ? customDesign?.uploadedDataUrl
                      : design && customDesign?.artworkSource !== 'text_only'
                      ? design.previewImageUrl
                      : null
                  }
                  artworkKey={
                    !isCustomUpload && design && customDesign?.artworkSource !== 'text_only'
                      ? design.artworkKey
                      : undefined
                  }
                  artworkTitle={isCustomUpload ? 'Ilustración personalizada' : design?.title}
                  onDark={!isGarmentSurfaceLight}
                  watermarked={!isCustomUpload}
                  box={basePlacement}
                  offsetX={overlayOffsetX}
                  offsetY={overlayOffsetY}
                  scale={overlayScale}
                  rotation={overlayRotation}
                  align={overlayAlign}
                  blendOnLight={isGarmentSurfaceLight}
                  customText={customDesign?.customText}
                  textColor={customDesign?.textColor}
                  textFont={customDesign?.textFont}
                  showText={!label}
                />
              )}
              <p className="absolute top-3 left-3 right-3 bg-[#FFFFFF]/92 border border-[#D8C1A3] px-3 py-1 text-[10.5px] font-mono text-[#4F4438] text-center">
                Fotografía posterior real de la prenda
              </p>
            </div>
          ) : activeGarment?.productId ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#FFFFFF]">
              <GarmentVisual
                silhouette={customDesign?.silhouette || activeGarment.silhouette}
                colorHex={surfaceHex}
                view="back"
                artworkKey={customDesign?.artworkSource === 'library' ? customDesign.artworkKey : design?.artworkKey}
                uploadedArtworkUrl={isCustomUpload ? customDesign?.uploadedDataUrl : undefined}
                customText={customDesign?.customText}
                textColor={customDesign?.textColor}
                textFont={customDesign?.textFont}
                watermarked
              />
              <p className="mt-2 text-[11px] font-mono text-[#4F4438] text-center">
                Vista posterior de referencia (sin fotografía trasera cargada para este modelo)
              </p>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#FFFFFF]">
              <p className="text-xl" style={headingStyle}>
                Vista posterior no cargada
              </p>
              <p className="mt-2 text-[12.5px] text-[#4F4438] max-w-[30ch]">
                Sube una foto posterior en el modelo o en la ficha de la prenda desde el administrador del probador.
              </p>
            </div>
          )
        ) : (
          <div className="relative w-full h-full">
            {stagePhotoUrl && (
              <img
                src={stagePhotoUrl}
                alt={mode === 'self' ? 'Tu fotografía privada' : `Modelo ${activeModel?.name || ''}${activeColor ? ` · ${activeColor.name}` : ''}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
            )}

            {/* Shirt-only masked fabric recoloring layer (runs even when plain / no design is selected) */}
            {enableMaskRecolor && (
              <MaskedShirtLayer
                baseImageUrl={stagePhotoUrl}
                maskUrl={activeMaskUrl}
                recolorHex={activeColor?.hex}
                baseFitMode="cover-top"
                enabled
              />
            )}

            {/* Exact unmodified garment photo inset when no per-model+color photo or mask is assigned yet */}
            {!hasExactModelColorPhoto &&
              !enableMaskRecolor &&
              view !== 'back' &&
              activeColorOption?.config.referenceImageUrl &&
              !label && (
                <div className="absolute top-3 right-3 w-[28%] max-w-[132px] bg-[#FFFFFF] border border-[#D8C1A3] shadow-sm p-1.5">
                  <div className="aspect-[3/4] bg-[#FAF8F5] overflow-hidden">
                    <img
                      src={activeColorOption.config.referenceImageUrl}
                      alt={`${activeGarment?.name || 'Prenda'} - ${activeColor?.name || ''}`}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <p className="mt-1 text-[9.5px] font-mono uppercase tracking-[0.06em] text-[#1A1A1A] text-center truncate">
                    {activeColor?.name}
                  </p>
                </div>
              )}

            {(isCustomUpload || design || effectiveText) && (
              <FabricPrintCanvas
                baseImageUrl={stagePhotoUrl}
                baseFitMode="cover-top"
                artworkUrl={
                  isCustomUpload
                    ? customDesign?.uploadedDataUrl
                    : design && customDesign?.artworkSource !== 'text_only'
                    ? design.previewImageUrl
                    : null
                }
                artworkKey={
                  !isCustomUpload && design && customDesign?.artworkSource !== 'text_only'
                    ? design.artworkKey
                    : undefined
                }
                artworkTitle={isCustomUpload ? 'Ilustración personalizada' : design?.title}
                onDark={!useLightTextBlend}
                watermarked={!isCustomUpload}
                preserveOriginalColors={preserveOriginal}
                box={garmentArea}
                offsetX={overlayOffsetX}
                offsetY={overlayOffsetY}
                scale={overlayScale}
                rotation={overlayRotation}
                align={overlayAlign}
                blendOnLight={useLightTextBlend}
                customText={effectiveText}
                textColor={effectiveTextColor}
                textFont={customDesign?.textFont}
                customTextFontFamily={effectiveTextFontFamily}
                customTextSize={quickTextSize}
                customTextAlign={quickTextAlign}
                customTextBold={quickTextBold}
                customTextItalic={quickTextItalic}
                showText={!label}
              />
            )}
          </div>
        )}

        {label && (
          <div className="absolute top-3 left-3 bg-[#FFFFFF]/95 px-2.5 py-1 border border-[#D8C1A3] text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#1A1A1A]">
            {label}
          </div>
        )}

        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.12em] bg-[#1A1A1A]/76 text-[#F6E8D4] px-3 py-1.5">
          <span>
            {showAiImage
              ? `IA · ${activeAiSession?.provider || 'VTON'}`
              : hasExactModelColorPhoto
              ? `Foto real · ${activeColor?.name || ''}`
              : enableMaskRecolor
              ? `Tela por máscara · ${activeColor?.name || ''}`
              : 'Vista previa exacta'}
          </span>
          <span className="truncate ml-2">
            {customDesign && !label ? 'Diseño personalizado' : design?.title || activeGarment?.name || 'YES'}
          </span>
        </div>
      </div>
    );
  };

  const hasPublishedGarments = availableGarments.length > 0;
  const noModeAvailable = !appearance.showSelfUpload && !appearance.showModelsTab;

  return (
    <section
      id={isAdminPreview ? undefined : 'probador'}
      style={sectionStyle}
      className={`${isAdminPreview ? 'py-8' : 'py-20 md:py-28'} border-b border-[#D8C1A3]`}
    >
      <div className="max-w-[1440px] mx-auto px-5 md:px-10">
        {isAdminPreview && (
          <div className="mb-6 px-4 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] flex flex-wrap items-center justify-between gap-2">
            <span>
              Vista previa del borrador — Los cambios todavía no son visibles para los clientes hasta presionar{' '}
              <strong>PUBLICAR CAMBIOS</strong>.
            </span>
            <span className="font-mono text-[11px] text-[#C8B8A2]">
              {availableGarments.length} prendas · {catalogModels.length} modelos · {catalogColors.length} colores · {catalogDesigns.length} diseños
            </span>
          </div>
        )}

        {/* Editorial Heading */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#D8C1A3]">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            {appearance.coverImageUrl && (
              <div className="w-20 h-24 shrink-0 overflow-hidden border border-[#D8C1A3] bg-[#F2ECE3]">
                <img
                  src={appearance.coverImageUrl}
                  alt={appearance.title}
                  className="w-full h-full object-cover object-top"
                />
              </div>
            )}
            <div>
              <p className="text-[11px] font-mono tracking-[0.2em] uppercase text-[#4F4438] mb-2">
                Probador virtual inteligente
              </p>
              <h2
                className="text-4xl md:text-5xl font-medium leading-[1.03]"
                style={headingStyle}
              >
                {appearance.title}
              </h2>
              {appearance.subtitle && (
                <p className="mt-2 italic text-xl" style={{ color: appearance.accentColor, fontFamily: headingStyle.fontFamily }}>
                  {appearance.subtitle}
                </p>
              )}
              {appearance.welcomeText && (
                <p className="mt-1 text-[14px] text-[#4F4438] max-w-[60ch]">
                  {appearance.welcomeText}
                </p>
              )}
            </div>
          </div>

          {/* Primary Modality Switcher */}
          {!noModeAvailable && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center p-1 border border-[#D8C1A3]" style={surfaceStyle}>
                {appearance.showSelfUpload && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('self');
                      setGenError(null);
                      setShowResultTab('preview');
                    }}
                    style={mode === 'self' ? primaryButtonStyle : { borderRadius: buttonRadius }}
                    className={`px-5 py-2.5 text-[11.5px] tracking-[0.12em] uppercase transition-colors cursor-pointer ${
                      mode === 'self' ? '' : 'text-[#4F4438] hover:text-[#0B4D5C]'
                    }`}
                  >
                    Probar en mí
                  </button>
                )}
                {appearance.showModelsTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('model');
                      setGenError(null);
                      setShowResultTab('preview');
                    }}
                    style={mode === 'model' ? primaryButtonStyle : { borderRadius: buttonRadius }}
                    className={`px-5 py-2.5 text-[11.5px] tracking-[0.12em] uppercase transition-colors cursor-pointer ${
                      mode === 'model' ? '' : 'text-[#4F4438] hover:text-[#0B4D5C]'
                    }`}
                  >
                    Elegir modelo
                  </button>
                )}
              </div>

              {appearance.showCompareMode && allowedDesigns.length > 1 && (
                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  style={
                    compareMode
                      ? primaryButtonStyle
                      : { borderRadius: buttonRadius, borderColor: '#D4CEC3' }
                  }
                  className="px-4 py-2.5 text-[11.5px] tracking-[0.1em] uppercase border transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Columns2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Comparar looks
                </button>
              )}
            </div>
          )}
        </div>

        {/* Empty state when owner hasn't published any fitting garments yet */}
        {!hasPublishedGarments ? (
          <div className="mt-10 p-12 border border-[#D8C1A3] text-center space-y-3" style={surfaceStyle}>
            <h3 className="text-2xl" style={headingStyle}>
              Probador virtual en preparación
            </h3>
            <p className="text-[14px] text-[#4F4438] max-w-lg mx-auto">
              Aún no hay prendas activas y publicadas en el probador virtual. Cuando el propietario habilite prendas, modelos, colores y diseños, aparecerán automáticamente aquí.
            </p>
          </div>
        ) : (
          <>
            {/* Garment category filter pills */}
            {garmentCategories.length > 1 && (
              <div className="mt-6 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  style={
                    categoryFilter === 'all'
                      ? primaryButtonStyle
                      : { borderRadius: buttonRadius }
                  }
                  className={`px-3.5 py-1.5 text-[11px] uppercase tracking-[0.1em] border cursor-pointer ${
                    categoryFilter === 'all' ? 'border-transparent' : 'border-[#D8C1A3] text-[#4F4438]'
                  }`}
                >
                  Todas ({availableGarments.length})
                </button>
                {garmentCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    style={
                      categoryFilter === cat
                        ? primaryButtonStyle
                        : { borderRadius: buttonRadius }
                    }
                    className={`px-3.5 py-1.5 text-[11px] uppercase tracking-[0.1em] border cursor-pointer ${
                      categoryFilter === cat ? 'border-transparent' : 'border-[#D8C1A3] text-[#4F4438]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {/* Customizer handoff banner */}
            {customDesign && (
              <div
                className="mt-6 p-4 border border-[#C9C1B3] flex flex-wrap items-center justify-between gap-4 text-[13px]"
                style={surfaceStyle}
              >
                <div>
                  <p className="font-medium">
                    Probando diseño personalizado: {customDesign.garmentLabel} · {customDesign.colorName}
                  </p>
                  <p className="text-[12px] text-[#4F4438]">
                    Ubicación: {customDesign.placement}
                    {customDesign.customText ? ` · Texto: "${customDesign.customText}"` : ''}
                    {' · '}Al añadir al carrito se conservará toda tu configuración.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCustomDesign(null);
                    onClearCustomDesign?.();
                  }}
                  className="px-3 py-1.5 border border-[#B6B0A6] text-[11px] uppercase tracking-[0.1em] flex items-center gap-1.5 hover:border-[#0B4D5C] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Quitar personalización
                </button>
              </div>
            )}

            {/* Hidden photo upload input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp"
              onChange={handleUploadPhoto}
              className="hidden"
            />

            {/* 3-Column Boutique Fitting Studio */}
            <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT: Modality-specific Selection Panel */}
              <div className="lg:col-span-3 space-y-5">
                {mode === 'self' ? (
                  <div className="border border-[#D8C1A3] p-5 space-y-4" style={surfaceStyle}>
                    <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
                      Modalidad A · Tu fotografía
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={{ borderRadius: buttonRadius }}
                      className="w-full py-4 border border-dashed border-[#8E887D] bg-[#FFFFFF] hover:border-[#0B4D5C] transition-colors flex flex-col items-center justify-center gap-1.5 text-[12px] tracking-[0.08em] uppercase cursor-pointer"
                    >
                      <Upload className="w-4 h-4" strokeWidth={1.6} />
                      {uploadedPhotoUrl ? 'Cambiar mi foto' : 'Subir mi foto'}
                    </button>
                    <p className="text-[11px] text-[#4F4438]">
                      Formatos permitidos: JPG, JPEG, PNG o WEBP (máx. 8 MB).
                    </p>

                    {uploadedPhotoError && (
                      <p className="text-[12px] text-[#C4512E] bg-[#FBF3ED] border border-[#C99B79] p-2.5">
                        {uploadedPhotoError}
                      </p>
                    )}

                    <div className="pt-3 border-t border-[#D8C1A3] space-y-2 text-[12px] text-[#4F4438]">
                      {tx('tryon.guideTitle', 'Guía para mejor resultado:') && (
                        <p {...tAttr('tryon.guideTitle')} className="font-medium text-[#1A1A1A]">{tx('tryon.guideTitle', 'Guía para mejor resultado:')}</p>
                      )}
                      {tx('tryon.guideLine1', '· Encuadre de cuerpo completo o desde la cintura.') && (
                        <p {...tAttr('tryon.guideLine1')}>{tx('tryon.guideLine1', '· Encuadre de cuerpo completo o desde la cintura.')}</p>
                      )}
                      {tx('tryon.guideLine2', '· Iluminación frontal natural y uniforme.') && (
                        <p {...tAttr('tryon.guideLine2')}>{tx('tryon.guideLine2', '· Iluminación frontal natural y uniforme.')}</p>
                      )}
                      {tx('tryon.guideLine3', '· Postura relajada con brazos ligeramente separados.') && (
                        <p {...tAttr('tryon.guideLine3')}>{tx('tryon.guideLine3', '· Postura relajada con brazos ligeramente separados.')}</p>
                      )}
                      {tx('tryon.guideLine4', '· Fondo sencillo para preservar contornos.') && (
                        <p {...tAttr('tryon.guideLine4')}>{tx('tryon.guideLine4', '· Fondo sencillo para preservar contornos.')}</p>
                      )}
                    </div>

                    {uploadedPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedPhotoUrl(null);
                          setActiveAiBlobUrl(null);
                          setActiveAiSession(null);
                          setShowResultTab('preview');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="w-full py-2 text-[11.5px] text-[#C4512E] border border-[#D8C1A3] hover:border-[#C4512E] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Eliminar foto cargada
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="border border-[#D8C1A3] p-5 space-y-4" style={surfaceStyle}>
                    <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
                      Modalidad B · Modelos compatibles ({compatibleModels.length})
                    </p>

                    {compatibleModels.length > 1 && (
                      <div className="grid grid-cols-2 gap-2 text-[12px]">
                        <select
                          aria-label="Categoría de modelo"
                          value={modelCategoryFilter}
                          onChange={(e) => setModelCategoryFilter(e.target.value)}
                          className="bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2"
                        >
                          <option value="all">Todas las categorías</option>
                          {availableModelCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Género de modelo"
                          value={genderFilter}
                          onChange={(e) =>
                            setGenderFilter(
                              e.target.value as 'all' | 'femenino' | 'masculino' | 'unisex'
                            )
                          }
                          className="bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2"
                        >
                          <option value="all">Todos</option>
                          <option value="femenino">Femenino</option>
                          <option value="masculino">Masculino</option>
                          <option value="unisex">Unisex</option>
                        </select>
                        {availableBodyTypes.length > 1 && (
                          <select
                            aria-label="Tipo de cuerpo"
                            value={bodyFilter}
                            onChange={(e) => setBodyFilter(e.target.value)}
                            className="bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2"
                          >
                            <option value="all">Complexión</option>
                            {availableBodyTypes.map((bt) => (
                              <option key={bt} value={bt}>
                                {bt}
                              </option>
                            ))}
                          </select>
                        )}
                        {availableSkinTones.length > 1 && (
                          <select
                            aria-label="Tono de piel"
                            value={skinFilter}
                            onChange={(e) => setSkinFilter(e.target.value)}
                            className="bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2"
                          >
                            <option value="all">Tono de piel</option>
                            {availableSkinTones.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        )}
                        {availableHairStyles.length > 1 && (
                          <select
                            aria-label="Estilo de cabello"
                            value={hairFilter}
                            onChange={(e) => setHairFilter(e.target.value)}
                            className="col-span-2 bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-2"
                          >
                            <option value="all">Todos los estilos de cabello</option>
                            {availableHairStyles.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    {compatibleModels.length === 0 ? (
                      <div className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] text-[12px] text-[#4F4438]">
                        Esta prenda no tiene modelos compatibles asignados todavía. Puedes probar subiendo tu propia fotografía.
                      </div>
                    ) : filteredModels.length === 0 ? (
                      <div className="p-4 bg-[#FFFFFF] border border-[#D8C1A3] text-[12px] text-[#4F4438] space-y-2">
                        <p {...tAttr('tryon.emptyModels')}>{tx('tryon.emptyModels', 'No hay modelos compatibles con ese filtro.')}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setModelCategoryFilter('all');
                            setGenderFilter('all');
                            setBodyFilter('all');
                            setSkinFilter('all');
                            setHairFilter('all');
                          }}
                          className="underline text-[#1A1A1A] cursor-pointer"
                        >
                          Limpiar filtros
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        {filteredModels.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedModelId(m.id);
                              setActiveAiBlobUrl(null);
                              setShowResultTab('preview');
                            }}
                            className={`text-left bg-[#FFFFFF] border transition-all cursor-pointer overflow-hidden ${
                              activeModel?.id === m.id
                                ? 'border-[#0B4D5C] ring-1 ring-[#0B4D5C]'
                                : 'border-[#D8C1A3] hover:border-[#C4512E]'
                            }`}
                          >
                            <div className="aspect-[3/4] overflow-hidden">
                              <img
                                src={m.imageUrl}
                                alt={m.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-top"
                              />
                            </div>
                            <div className="p-2.5">
                              <p className="text-[12.5px] font-medium text-[#1A1A1A] truncate">{m.name}</p>
                              <p className="text-[10.5px] text-[#4F4438] capitalize truncate">
                                {m.category || m.line} · {m.heightLabel}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Author Artwork Selector — strictly filtered by garment associations */}
                <div className="bg-[#FFFFFF] border border-[#D8C1A3] p-4 space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                    <span {...tAttr('tryon.designsLabel')}>{tx('tryon.designsLabel', 'Diseños YES compatibles')}</span>
                    <span>{allowedDesigns.length}</span>
                  </div>
                  {allowedDesigns.length === 0 ? (
                    <p className="text-[12px] text-[#4F4438]">
                      Esta prenda no tiene diseños asociados (se muestra lisa).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDesignId('none');
                          setCustomDesign(null);
                          setActiveAiBlobUrl(null);
                          setShowResultTab('preview');
                        }}
                        className={`w-full py-1.5 px-2.5 text-[11px] border text-left cursor-pointer ${
                          selectedDesignId === 'none'
                            ? 'border-[#0B4D5C] bg-[#FAF8F5] font-medium'
                            : 'border-[#D8C1A3] text-[#4F4438]'
                        }`}
                      >
                        Sin estampado (prenda lisa)
                      </button>
                      <div className="grid grid-cols-4 gap-2">
                        {allowedDesigns.map((d) => {
                          const isPrimary = activeDesign?.id === d.id;
                          const isSecondary = compareMode && secondaryDesign?.id === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              title={d.title}
                              onClick={() => {
                                if (compareMode && d.id !== activeDesign?.id) {
                                  setCompareDesignId(d.id);
                                } else {
                                  setSelectedDesignId(d.id);
                                  setCustomDesign(null);
                                }
                                setActiveAiBlobUrl(null);
                                setShowResultTab('preview');
                              }}
                              className={`p-1 bg-[#FAF8F5] border aspect-square cursor-pointer ${
                                isPrimary
                                  ? 'border-[#0B4D5C] ring-1 ring-[#0B4D5C]'
                                  : isSecondary
                                  ? 'border-[#C4512E] ring-1 ring-[#C4512E]'
                                  : 'border-[#D8C1A3]'
                              }`}
                            >
                              <AuthorArtworkSvg
                                artworkKey={d.artworkKey}
                                previewImageUrl={d.previewImageUrl}
                                title={d.title}
                              />
                            </button>
                          );
                        })}
                      </div>
                      {activeDesign && (
                        <p className="text-[11px] text-[#4F4438]">
                          {activeDesign.title}
                          {activeDesign.printLocation ? ` · Ubicación: ${activeDesign.printLocation.replace('_', ' ')}` : ''}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* CENTER: Main High-Fashion Fitting Stage */}
              <div className="lg:col-span-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {appearance.showFrontBackToggle && (
                    <div className="flex items-center p-1 border border-[#D8C1A3]" style={surfaceStyle}>
                      <button
                        type="button"
                        onClick={() => setView('front')}
                        style={view === 'front' ? primaryButtonStyle : { borderRadius: buttonRadius }}
                        className="px-3.5 py-1.5 text-[11px] uppercase tracking-[0.1em] cursor-pointer"
                      >
                        Frontal
                      </button>
                      {(mode === 'self' || activeModel?.profileImageUrl) && (
                        <button
                          type="button"
                          onClick={() => setView('profile')}
                          style={view === 'profile' ? primaryButtonStyle : { borderRadius: buttonRadius }}
                          className="px-3.5 py-1.5 text-[11px] uppercase tracking-[0.1em] cursor-pointer"
                        >
                          Perfil
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setView('back')}
                        style={view === 'back' ? primaryButtonStyle : { borderRadius: buttonRadius }}
                        className="px-3.5 py-1.5 text-[11px] uppercase tracking-[0.1em] cursor-pointer"
                      >
                        Posterior
                      </button>
                    </div>
                  )}

                  <div className="flex items-center p-1 border border-[#D8C1A3]" style={surfaceStyle}>
                    <button
                      type="button"
                      onClick={() => setShowResultTab('preview')}
                      className={`px-3 py-1.5 text-[11px] uppercase tracking-[0.08em] cursor-pointer ${
                        showResultTab === 'preview' ? 'bg-[#FFFFFF] text-[#1A1A1A]' : 'text-[#4F4438]'
                      }`}
                    >
                      Referencia
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowResultTab('ai_result')}
                      style={showResultTab === 'ai_result' ? primaryButtonStyle : undefined}
                      className="px-3 py-1.5 text-[11px] uppercase tracking-[0.08em] cursor-pointer"
                    >
                      Ver resultado
                    </button>
                  </div>
                </div>

                {compareMode && allowedDesigns.length > 1 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {renderLookCanvas(activeDesign, 'Look A')}
                    {renderLookCanvas(secondaryDesign, 'Look B')}
                  </div>
                ) : (
                  renderLookCanvas(activeDesign)
                )}

                {/* Real garment reference thumbnails when uploaded */}
                {activeGarment && (activeGarment.frontImageUrl || activeGarment.detailImageUrls.length > 0) && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {[
                      activeColorOption?.config.referenceImageUrl || activeGarment.frontImageUrl,
                      activeColorOption?.config.backReferenceImageUrl || activeGarment.backImageUrl,
                      ...(activeGarment.detailImageUrls || []),
                    ]
                      .filter((u): u is string => Boolean(u))
                      .slice(0, 6)
                      .map((url, idx) => (
                        <img
                          key={`${url}-${idx}`}
                          src={url}
                          alt={`Referencia ${idx + 1} de ${activeGarment.name}`}
                          className="w-16 h-16 object-contain border border-[#D8C1A3] bg-[#FAF8F5] shrink-0"
                        />
                      ))}
                  </div>
                )}

                {genError && (
                  <div className="p-4 bg-[#FBF3ED] border border-[#C99B79] text-[12.5px] text-[#5C3016] space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">{genError}</p>
                    </div>
                    {!isAdminPreview && (
                      <button
                        type="button"
                        onClick={handleGenerateAiTryOn}
                        className="px-4 py-2 border border-[#5C3016] text-[11px] uppercase tracking-[0.1em] flex items-center gap-1.5 hover:bg-[#5C3016] hover:text-[#F6E8D4] transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Reintentar
                      </button>
                    )}
                  </div>
                )}

                {genNotice && (
                  <div
                    className="p-3.5 border border-[#D8C1A3] text-[12.5px] flex items-start gap-2"
                    style={surfaceStyle}
                  >
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{genNotice}</span>
                  </div>
                )}

                {/* Honest AI Provider Status Line */}
                <div
                  className={`p-3.5 border flex flex-wrap items-center justify-between gap-2 text-[11.5px] ${
                    config?.configured || integrations.tryOnAiConfigured
                      ? 'border-[#0B4D5C]/40 text-[#0B4D5C] bg-[#F2F7F8]'
                      : 'border-[#C99B79] text-[#5C3016] bg-[#FBF3ED]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    {config?.configured || integrations.tryOnAiConfigured
                      ? `Proveedor IA activo: ${(config?.activeProvider || integrations.activeTryOnProvider || 'externo').toUpperCase()}`
                      : 'Proveedor IA pendiente de configurar (TRYON_PROVIDER / TRYON_API_KEY)'}
                  </span>
                  {!isAdminPreview && (
                    <span className="font-mono tabular-nums">
                      Cupo: {config ? `${config.remainingQuota}/${config.maxPerHour} por hora` : '—'}
                    </span>
                  )}
                </div>

                {showResultTab === 'ai_result' && activeAiBlobUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowResultTab('preview');
                      setGenNotice('Tu fotografía sigue cargada. Elige otra prenda y presiona "Ver resultado IA".');
                      garmentSelectRef.current?.focus();
                    }}
                    style={{ borderRadius: buttonRadius }}
                    className="w-full py-2.5 border border-[#0B4D5C] bg-[#FFFFFF] text-[#0B4D5C] text-[11.5px] tracking-[0.12em] uppercase hover:bg-[#0B4D5C] hover:text-[#F6E8D4] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Probar otra prenda con esta foto
                  </button>
                )}
              </div>

              {/* RIGHT: Garment, Colors, Sizes, Privacy & Actions */}
              <div className="lg:col-span-4 border border-[#D8C1A3] p-6 space-y-5" style={surfaceStyle}>
                {/* Garment Selector */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
                      Prenda disponible
                    </span>
                    <button
                      type="button"
                      onClick={() => garmentSelectRef.current?.focus()}
                      className="text-[11px] underline underline-offset-4 cursor-pointer"
                    >
                      Cambiar prenda
                    </button>
                  </div>
                  <select
                    ref={garmentSelectRef}
                    value={activeGarment?.id || ''}
                    onChange={(e) => {
                      setSelectedGarmentId(e.target.value);
                      setSelectedColorId('');
                      setSelectedDesignId('');
                      setSelectedSize('');
                      setCustomDesign(null);
                      setActiveAiBlobUrl(null);
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-3.5 py-2.5 text-[13px] text-[#1A1A1A]"
                  >
                    {categoryFilteredGarments.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.category}){g.priceCop > 0 ? ` — ${formatCop(g.priceCop)}` : ''}
                      </option>
                    ))}
                  </select>
                  {activeGarment && (
                    <p className="mt-2 text-[11.5px] text-[#4F4438]">
                      {activeGarment.fitType} · {activeGarment.neckType} · {activeGarment.sleeveType} · {activeGarment.material}
                    </p>
                  )}
                </div>

                {/* Color Selector — strictly from garment's configured colors */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438]">
                      Color {activeColor ? `(${activeColor.name})` : ''}
                    </span>
                    {garmentColorOptions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const idx = garmentColorOptions.findIndex(
                            (o) => o.color.id === activeColorOption?.color.id
                          );
                          const next = garmentColorOptions[(idx + 1) % garmentColorOptions.length];
                          setSelectedColorId(next.color.id);
                          setActiveAiBlobUrl(null);
                        }}
                        className="text-[11px] underline underline-offset-4 cursor-pointer"
                      >
                        Cambiar color
                      </button>
                    )}
                  </div>
                  {garmentColorOptions.length === 0 ? (
                    <p className="text-[12px] text-[#4F4438]">
                      Esta prenda no tiene colores activos asignados.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {garmentColorOptions.map(({ color, config: colorCfg }) => {
                        const isSelected = activeColorOption?.color.id === color.id;
                        const hasExactPhoto = Boolean(
                          colorCfg.referenceImageUrl ||
                            colorCfg.backReferenceImageUrl ||
                            (activeModel &&
                              (colorCfg.modelPhotos || []).some(
                                (mp) =>
                                  mp.modelId === activeModel.id &&
                                  mp.active !== false &&
                                  (mp.frontImageUrl || mp.backImageUrl)
                              ))
                        );
                        return (
                          <button
                            key={color.id}
                            type="button"
                            title={color.name}
                            onClick={() => {
                              setSelectedColorId(color.id);
                              if (customDesign) {
                                setCustomDesign({
                                  ...customDesign,
                                  colorName: color.name,
                                  colorHex: color.hex,
                                });
                              }
                              setActiveAiBlobUrl(null);
                            }}
                            style={{ borderRadius: buttonRadius }}
                            className={`inline-flex items-center gap-2 px-2.5 py-1.5 border text-[11.5px] transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[#0B4D5C] bg-[#0B4D5C] text-[#F6E8D4]'
                                : 'border-[#D8C1A3] bg-[#FFFFFF] text-[#1A1A1A] hover:border-[#0B4D5C]'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full border shrink-0 overflow-hidden ${
                                isSelected ? 'border-[#FAFAFA]/70' : 'border-[#D8C1A3]'
                              }`}
                              style={{ backgroundColor: color.hex }}
                            >
                              {color.fabricImageUrl && (
                                <img
                                  src={color.fabricImageUrl}
                                  alt={color.name}
                                  className="w-full h-full object-cover"
                                />
                              )}
                            </span>
                            <span className="leading-none">{color.name}</span>
                            {hasExactPhoto && (
                              <span
                                aria-label="Foto real asignada"
                                title="Variante con fotografía real asignada"
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isSelected ? 'bg-[#C8B8A2]' : 'bg-[#4B5046]'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Size Selector */}
                {appearance.showSizeSelector && (
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4F4438] mb-2">
                      Talla
                    </p>
                    {availableSizes.length === 0 ? (
                      <p className="text-[12px] text-[#4F4438]">Sin tallas disponibles para este color.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {availableSizes.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setSelectedSize(s);
                              if (customDesign) setCustomDesign({ ...customDesign, size: s });
                            }}
                            style={
                              selectedSize === s
                                ? primaryButtonStyle
                                : { borderRadius: buttonRadius }
                            }
                            className={`min-w-[44px] h-9 px-2.5 border font-mono text-[12px] cursor-pointer ${
                              selectedSize === s
                                ? 'border-transparent'
                                : 'bg-[#FFFFFF] border-[#D8C1A3] text-[#1A1A1A]'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Fine fabric-integrated print placement calibration */}
                {(activeDesign || customDesign) && (
                  <div className="pt-3 border-t border-[#D8C1A3] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                        Ajuste del estampado en tela
                      </span>
                      <button
                        type="button"
                        onClick={handleResetPlacement}
                        className="inline-flex items-center gap-1 text-[10.5px] text-[#4F4438] hover:text-[#0B4D5C] underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" strokeWidth={1.6} />
                        Restablecer
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <span className="block text-[10.5px] text-[#4F4438] mb-1">Ubicación</span>
                        <select
                          value={overlayLocation}
                          onChange={(e) => {
                            const val = e.target.value as FittingPrintLocation | 'default';
                            setOverlayLocation(val);
                            if (val === 'espalda' && appearance.showFrontBackToggle) {
                              setView('back');
                            } else if ((val === 'pecho' || val === 'frontal_grande' || val === 'bolsillo') && view === 'back') {
                              setView('front');
                            }
                          }}
                          className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1.5 text-[11.5px] text-[#1A1A1A]"
                        >
                          <option value="default">Automática</option>
                          <option value="pecho">Pecho</option>
                          <option value="frontal_grande">Frontal grande</option>
                          <option value="bolsillo">Bolsillo</option>
                          <option value="espalda">Espalda</option>
                          <option value="manga">Manga</option>
                        </select>
                      </div>
                      <div>
                        <span className="block text-[10.5px] text-[#4F4438] mb-1">Alineación</span>
                        <div className="grid grid-cols-3 border border-[#D8C1A3] bg-[#FFFFFF]">
                          {(
                            [
                              ['left', 'Izq.'],
                              ['center', 'Centro'],
                              ['right', 'Der.'],
                            ] as Array<[FittingPrintAlign, string]>
                          ).map(([val, lbl]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setOverlayAlign(val)}
                              className={`py-1.5 text-[10.5px] cursor-pointer ${
                                overlayAlign === val
                                  ? 'bg-[#0B4D5C] text-[#F6E8D4]'
                                  : 'text-[#4F4438] hover:bg-[#F2ECE3]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-[10.5px] text-[#4F4438] mb-1">
                          <span>Tamaño</span>
                          <span className="font-mono">{Math.round(overlayScale * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.35}
                          max={maxAllowedScale}
                          step={0.05}
                          value={Math.min(overlayScale, maxAllowedScale)}
                          onChange={(e) => setOverlayScale(Number(e.target.value))}
                          className="w-full accent-[#0B4D5C]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10.5px] text-[#4F4438] mb-1">
                          <span>Rotación</span>
                          <span className="font-mono">{overlayRotation}°</span>
                        </div>
                        <input
                          type="range"
                          min={-45}
                          max={45}
                          step={1}
                          value={overlayRotation}
                          onChange={(e) => setOverlayRotation(Number(e.target.value))}
                          className="w-full accent-[#0B4D5C]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10.5px] text-[#4F4438] mb-1">
                          <span>Posición X</span>
                          <span className="font-mono">{overlayOffsetX}%</span>
                        </div>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={1}
                          value={overlayOffsetX}
                          onChange={(e) => setOverlayOffsetX(Number(e.target.value))}
                          className="w-full accent-[#0B4D5C]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[10.5px] text-[#4F4438] mb-1">
                          <span>Posición Y</span>
                          <span className="font-mono">{overlayOffsetY}%</span>
                        </div>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={1}
                          value={overlayOffsetY}
                          onChange={(e) => setOverlayOffsetY(Number(e.target.value))}
                          className="w-full accent-[#0B4D5C]"
                        />
                      </div>
                    </div>

                    <p className="text-[10.5px] text-[#4F4438] leading-snug">
                      Vista previa integrada sobre la tela con luz, sombras y curvatura. Para reemplazo fotorrealista completo sobre tu foto se requiere motor IA externo configurado.
                    </p>
                  </div>
                )}

                {/* Quick custom text personalization powered by admin Tipografías y textos */}
                {!customDesign && (activeCustomFonts.length > 0 || (fittingTypography?.presets || []).some((p) => p.active)) && (
                  <div className="pt-3 border-t border-[#D8C1A3] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                        Texto personalizado (opcional)
                      </span>
                      {quickText && (
                        <button
                          type="button"
                          onClick={() => setQuickText('')}
                          className="text-[10.5px] underline text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                    <input
                      value={quickText}
                      onChange={(e) => setQuickText(e.target.value.slice(0, 60))}
                      placeholder="Escribe una frase corta..."
                      className="w-full bg-[#FFFFFF] border border-[#D8C1A3] px-2.5 py-1.5 text-[12px] text-[#1A1A1A]"
                    />
                    {(fittingTypography?.presets || []).filter((p) => p.active).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {(fittingTypography?.presets || [])
                          .filter((p) => p.active)
                          .map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setQuickText(preset.text);
                                if (fittingTypography?.defaultFontFamily) setQuickTextFont(fittingTypography.defaultFontFamily);
                                if (fittingTypography?.defaultTextColor) setQuickTextColor(fittingTypography.defaultTextColor);
                                if (fittingTypography?.defaultTextSize) setQuickTextSize(fittingTypography.defaultTextSize);
                                if (fittingTypography?.defaultTextAlign) setQuickTextAlign(fittingTypography.defaultTextAlign);
                              }}
                              className="px-2 py-1 border border-[#D8C1A3] bg-[#FFFFFF] text-[10.5px] hover:border-[#0B4D5C] cursor-pointer"
                            >
                              {preset.text.length > 26 ? `${preset.text.slice(0, 26)}…` : preset.text}
                            </button>
                          ))}
                      </div>
                    )}
                    {quickText && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <select
                            value={quickTextFont}
                            onChange={(e) => setQuickTextFont(e.target.value)}
                            className="bg-[#FFFFFF] border border-[#D8C1A3] px-2 py-1"
                          >
                            {activeCustomFonts.map((f) => (
                              <option key={f.id} value={f.family}>{f.label}</option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={quickTextColor || '#0E0E0D'}
                              onChange={(e) => setQuickTextColor(e.target.value)}
                              className="w-7 h-7 border border-[#D8C1A3] cursor-pointer"
                            />
                            <input
                              type="range"
                              min={10}
                              max={36}
                              value={quickTextSize}
                              onChange={(e) => setQuickTextSize(Number(e.target.value))}
                              className="flex-1 accent-[#0B4D5C]"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10.5px]">
                          {(['left', 'center', 'right'] as FittingPrintAlign[]).map((al) => (
                            <button
                              key={al}
                              type="button"
                              onClick={() => setQuickTextAlign(al)}
                              className={`px-2 py-1 border cursor-pointer ${
                                quickTextAlign === al ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] border-[#D8C1A3]'
                              }`}
                            >
                              {al === 'left' ? 'Izq.' : al === 'right' ? 'Der.' : 'Centro'}
                            </button>
                          ))}
                          {fittingTypography?.allowBold !== false && (
                            <button
                              type="button"
                              onClick={() => setQuickTextBold((v) => !v)}
                              className={`px-2 py-1 border font-bold cursor-pointer ${
                                quickTextBold ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] border-[#D8C1A3]'
                              }`}
                            >
                              B
                            </button>
                          )}
                          {fittingTypography?.allowItalic !== false && (
                            <button
                              type="button"
                              onClick={() => setQuickTextItalic((v) => !v)}
                              className={`px-2 py-1 border italic cursor-pointer ${
                                quickTextItalic ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#FFFFFF] border-[#D8C1A3]'
                              }`}
                            >
                              I
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Privacy & Consent Controls */}
                <div className="p-3.5 bg-[#FFFFFF] border border-[#D8C1A3] space-y-2.5 text-[11.5px] text-[#4F4438]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#1A1A1A] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" strokeWidth={1.6} />
                      Privacidad y consentimiento
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPrivacyInfo((v) => !v)}
                      className="underline text-[#4F4438] hover:text-[#0B4D5C] cursor-pointer"
                    >
                      {showPrivacyInfo ? 'Ocultar' : 'Política'}
                    </button>
                  </div>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5 accent-[#0B4D5C]"
                    />
                    <span>
                      Autorizo procesar la imagen únicamente para generar esta prueba virtual privada.
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={noAiTrainingAccepted}
                      onChange={(e) => setNoAiTrainingAccepted(e.target.checked)}
                      className="mt-0.5 accent-[#0B4D5C]"
                    />
                    <span {...tAttr('tryon.privacyNotice')}>{tx('tryon.privacyNotice', 'No publicar ni usar mis imágenes para entrenar modelos de IA.')}</span>
                  </label>
                  {showPrivacyInfo && (
                    <p className="pt-2 border-t border-[#D8C1A3] text-[11px] leading-relaxed text-[#4F4438]">
                      Tu fotografía original se procesa únicamente en memoria para generar la prueba y no se almacena en el disco del servidor. Solo el resultado generado se guarda de forma privada y se elimina automáticamente cada{' '}
                      <strong>{config?.retentionHours || 24} horas</strong> (o al instante cuando presiones eliminar).
                    </p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateAiTryOn}
                    style={primaryButtonStyle}
                    className="w-full py-3.5 text-[11.5px] tracking-[0.14em] uppercase font-medium hover:opacity-90 transition-opacity flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {generating ? 'Procesando...' : 'Ver resultado IA'}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={savingLook || isAdminPreview}
                      onClick={handleSaveVisualization}
                      style={{ borderRadius: buttonRadius }}
                      className="py-2.5 border border-[#0B4D5C] text-[11px] tracking-[0.08em] uppercase hover:bg-[#F2ECE3] disabled:opacity-50 cursor-pointer"
                    >
                      {savingLook ? 'Guardando...' : 'Guardar look'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadSnapshot}
                      style={{ borderRadius: buttonRadius }}
                      className="py-2.5 border border-[#D8C1A3] bg-[#FFFFFF] text-[11px] tracking-[0.08em] uppercase text-[#1A1A1A] hover:border-[#0B4D5C] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Descargar
                    </button>
                  </div>

                  {linkedProduct && activeColor && !isAdminPreview && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddToCart({
                          product: linkedProduct,
                          color: activeColor,
                          size: selectedSize || linkedProduct.sizes[0] || 'M',
                          quantity: 1,
                          design: customDesign ? undefined : activeDesign || undefined,
                          customDesign: customDesign || undefined,
                        })
                      }
                      style={{ borderRadius: buttonRadius }}
                      className="w-full py-3.5 border border-[#0B4D5C] bg-[#FFFFFF] text-[#1A1A1A] text-[11.5px] tracking-[0.14em] uppercase font-medium hover:bg-[#0B4D5C] hover:text-[#F6E8D4] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4" strokeWidth={1.6} />
                      Añadir al carrito · {formatCop(activeGarment?.priceCop || linkedProduct.priceCop)}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Private Saved History & Right-to-Delete */}
            {!isAdminPreview && (
              <div className="mt-12 pt-8 border-t border-[#D8C1A3]">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" strokeWidth={1.6} />
                    <h3 className="text-2xl" style={headingStyle}>
                      Mis visualizaciones privadas ({history.length})
                    </h3>
                  </div>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDeleteAllMyPhotos}
                      className="px-4 py-2 border border-[#D8C1A3] text-[11.5px] text-[#C4512E] hover:border-[#C4512E] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar todas mis fotos y registros
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <p className="text-[13px] text-[#4F4438]">
                    Aún no tienes visualizaciones guardadas en esta sesión privada.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {history.slice(0, 8).map((sess) => (
                      <div
                        key={sess.id}
                        className="border border-[#D8C1A3] p-4 space-y-2 text-[12px]"
                        style={surfaceStyle}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] uppercase text-[#4F4438]">
                            {sess.mode === 'self' ? 'Mi foto' : 'Modelo YES'} · {sess.status}
                          </span>
                          <button
                            type="button"
                            title="Eliminar definitivamente"
                            onClick={() => handleDeleteSession(sess.id)}
                            className="text-[#C4512E] hover:opacity-70 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="font-medium truncate">{sess.productName}</p>
                        <p className="text-[#4F4438]">
                          {sess.colorName} · Talla {sess.size}
                          {sess.designTitle ? ` · ${sess.designTitle}` : ''}
                        </p>
                        <p className="text-[10.5px] font-mono text-[#8C877E]">
                          Expira: {new Date(sess.expiresAt).toLocaleString('es-CO')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
