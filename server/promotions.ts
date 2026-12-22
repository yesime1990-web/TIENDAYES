import type { Product, Promotion } from './types.ts';

export function isPromotionCurrentlyActive(promo: Promotion, now = Date.now()): boolean {
  if (!promo.active) return false;
  if (promo.startDate) {
    const startMs = new Date(promo.startDate).getTime();
    if (Number.isFinite(startMs) && now < startMs) return false;
  }
  if (promo.endDate) {
    // Inclusive end date (end of day if only YYYY-MM-DD)
    const endStr = promo.endDate.length === 10 ? `${promo.endDate}T23:59:59.999Z` : promo.endDate;
    const endMs = new Date(endStr).getTime();
    if (Number.isFinite(endMs) && now > endMs) return false;
  }
  return true;
}

export interface EvaluableCartItem {
  product: Product;
  unitPriceCop: number;
  quantity: number;
}

export interface PromoEvaluationResult {
  valid: boolean;
  promo?: Promotion;
  discountCop: number;
  message: string;
}

export function evaluatePromotionForItems(
  promo: Promotion | undefined,
  items: EvaluableCartItem[]
): PromoEvaluationResult {
  if (!promo) {
    return { valid: false, discountCop: 0, message: 'Código promocional no encontrado.' };
  }
  if (!isPromotionCurrentlyActive(promo)) {
    return { valid: false, discountCop: 0, message: 'Esta promoción no está vigente en este momento.' };
  }

  const eligibleItems = items.filter((it) => {
    if (promo.scope === 'all') return true;
    if (promo.scope === 'collection') return it.product.collectionId === promo.targetId;
    if (promo.scope === 'product') return it.product.id === promo.targetId;
    return false;
  });

  if (eligibleItems.length === 0) {
    return {
      valid: false,
      discountCop: 0,
      message: 'Este código no aplica a los productos en tu bolsa.',
    };
  }

  const totalQty = items.reduce((s, it) => s + it.quantity, 0);
  const fullSubtotal = items.reduce((s, it) => s + it.unitPriceCop * it.quantity, 0);
  const eligibleSubtotal = eligibleItems.reduce((s, it) => s + it.unitPriceCop * it.quantity, 0);

  if (promo.minSubtotalCop > 0 && fullSubtotal < promo.minSubtotalCop) {
    return {
      valid: false,
      discountCop: 0,
      message: `Compra mínima de $${promo.minSubtotalCop.toLocaleString('es-CO')} COP requerida.`,
    };
  }
  if (promo.minQuantity > 0 && totalQty < promo.minQuantity) {
    return {
      valid: false,
      discountCop: 0,
      message: `Requiere mínimo ${promo.minQuantity} unidades en tu bolsa.`,
    };
  }

  let discountCop = 0;
  if (promo.type === 'percent') {
    const pct = Math.max(0, Math.min(90, promo.value));
    discountCop = Math.round((eligibleSubtotal * pct) / 100);
  } else {
    discountCop = Math.max(0, Math.min(eligibleSubtotal, Math.round(promo.value)));
  }

  return {
    valid: discountCop > 0,
    promo,
    discountCop,
    message: `Promoción aplicada: ${promo.title} (-$${discountCop.toLocaleString('es-CO')} COP)`,
  };
}
