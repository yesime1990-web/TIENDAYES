import React, { useState } from 'react';
import { Minus, Plus, Tag, Trash2, Truck, X } from 'lucide-react';
import type { CartItem } from '../types';
import { formatCop } from '../lib/format';
import { apiRequest } from '../lib/api';
import { GarmentVisual } from './GarmentVisual';
import { useStoreTexts } from '../lib/storeTexts';

export interface AppliedPromo {
  code: string;
  discountCop: number;
  message: string;
}

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  freeShippingThresholdCop: number;
  standardShippingCop: number;
  appliedPromo: AppliedPromo | null;
  onApplyPromo: (promo: AppliedPromo | null) => void;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  items,
  freeShippingThresholdCop,
  standardShippingCop,
  appliedPromo,
  onApplyPromo,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
}) => {
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const { tx, tAttr } = useStoreTexts();

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.unitPriceCop * item.quantity, 0);
  const discountCop = appliedPromo ? Math.min(subtotal, appliedPromo.discountCop) : 0;
  const discountedSubtotal = Math.max(0, subtotal - discountCop);
  const shipping =
    subtotal === 0 ? 0 : discountedSubtotal >= freeShippingThresholdCop ? 0 : standardShippingCop;
  const remainingForFree = Math.max(0, freeShippingThresholdCop - discountedSubtotal);
  const progress = Math.min(100, (discountedSubtotal / Math.max(1, freeShippingThresholdCop)) * 100);

  const handleValidatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setPromoLoading(true);
    setPromoError(null);
    try {
      const res = await apiRequest<{ valid: boolean; discountCop: number; message: string }>(
        '/api/promotions/validate',
        {
          method: 'POST',
          body: JSON.stringify({
            code,
            items: items.map((it) => ({
              productId: it.productId,
              quantity: it.quantity,
              isCustom: Boolean(it.customDesign),
            })),
          }),
        }
      );
      if (res.valid) {
        onApplyPromo({ code, discountCop: res.discountCop, message: res.message });
        setPromoInput('');
      } else {
        setPromoError(res.message || 'Código inválido.');
      }
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'No se pudo validar el código.');
    } finally {
      setPromoLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#1A1A1A]/50 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-md bg-[#FFFFFF] h-full flex flex-col border-l border-[#D8C1A3]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#D8C1A3] flex items-center justify-between">
          <div>
            <h2 {...tAttr('cart.title')} className="font-serif text-2xl text-[#1A1A1A]">{tx('cart.title', 'Tu bolsa')}</h2>
            <p className="text-[11px] font-mono text-[#4F4438]">
              {items.reduce((sum, i) => sum + i.quantity, 0)} artículo(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bolsa"
            className="p-2 text-[#1A1A1A] hover:bg-[#F2ECE3] cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.6} />
          </button>
        </div>

        {/* Free shipping progress */}
        {items.length > 0 && (
          <div className="px-6 py-3.5 bg-[#FAF8F5] border-b border-[#D8C1A3]">
            <div className="flex items-center gap-2 text-[12px] text-[#1A1A1A] mb-2">
              <Truck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
              {remainingForFree === 0 ? (
                <span {...tAttr('cart.freeShippingUnlocked')}>{tx('cart.freeShippingUnlocked', 'Envío nacional gratis desbloqueado')}</span>
              ) : (
                <span>
                  Agrega <strong className="font-mono">{formatCop(remainingForFree)}</strong> más para envío gratis
                </span>
              )}
            </div>
            <div className="w-full h-1 bg-[#DED8CD] overflow-hidden">
              <div
                className="h-full bg-[#0B4D5C] transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Items list */}
        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-[#D8C1A3]">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              {tx('cart.empty', 'Tu bolsa está vacía') && (
                <p {...tAttr('cart.empty')} className="font-serif text-2xl text-[#1A1A1A]">{tx('cart.empty', 'Tu bolsa está vacía')}</p>
              )}
              {tx('cart.emptyDescription', 'Explora nuestras colecciones o crea una pieza única en el estudio de personalización.') && (
                <p {...tAttr('cart.emptyDescription')} className="mt-2 text-[13px] text-[#4F4438] max-w-[26ch]">
                  {tx('cart.emptyDescription', 'Explora nuestras colecciones o crea una pieza única en el estudio de personalización.')}
                </p>
              )}
              <button
                type="button"
                onClick={onClose}
                {...tAttr('cart.emptyCta')}
                className="mt-6 px-6 py-3 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.12em] uppercase cursor-pointer"
              >
                {tx('cart.emptyCta', 'Seguir explorando')}
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.key} className="py-5 flex gap-4">
                <div className="w-20 h-24 bg-[#FAF8F5] border border-[#D8C1A3] shrink-0 overflow-hidden">
                  <GarmentVisual
                    silhouette={item.customDesign?.silhouette || item.silhouette}
                    colorHex={item.colorHex}
                    view={
                      item.customDesign?.placement === 'espalda'
                        ? 'back'
                        : item.customDesign?.placement === 'manga'
                        ? 'sleeve'
                        : 'front'
                    }
                    artworkKey={item.customDesign?.artworkKey || item.artworkKey}
                    uploadedArtworkUrl={item.customDesign?.uploadedDataUrl}
                    customText={item.customDesign?.customText}
                    textColor={item.customDesign?.textColor}
                    textFont={item.customDesign?.textFont}
                    scale={item.customDesign?.scale || 1}
                    offsetX={item.customDesign?.offsetX || 0}
                    offsetY={item.customDesign?.offsetY || 0}
                    rotation={item.customDesign?.rotation || 0}
                  />
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13.5px] font-medium text-[#1A1A1A] leading-snug">
                        {item.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.key)}
                        aria-label="Eliminar producto"
                        className="text-[#8C877E] hover:text-[#0B4D5C] p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 text-[11.5px] text-[#4F4438]">
                      {item.colorName} · Talla {item.size}
                    </p>
                    {item.designTitle && !item.customDesign && (
                      <p className="text-[11px] text-[#4F4438]">Diseño: {item.designTitle}</p>
                    )}
                    {item.customDesign && (
                      <p className="text-[11px] text-[#C4512E] mt-0.5">
                        Personalizado · {item.customDesign.placement}
                        {item.customDesign.customText ? ` · "${item.customDesign.customText}"` : ''}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center border border-[#D8C1A3]">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.key, -1)}
                        className="px-2 py-1 text-[#1A1A1A] hover:bg-[#FAF8F5] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-7 text-center font-mono text-[12px] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.key, 1)}
                        className="px-2 py-1 text-[#1A1A1A] hover:bg-[#FAF8F5] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="font-mono text-[13px] text-[#1A1A1A] tabular-nums">
                      {formatCop(item.unitPriceCop * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer totals */}
        {items.length > 0 && (
          <div className="px-6 py-5 border-t border-[#D8C1A3] bg-[#FAF8F5] space-y-3">
            {/* Promo code input */}
            {appliedPromo ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#FFFFFF] border border-[#0B4D5C] text-[12px]">
                <span className="flex items-center gap-1.5 text-[#1A1A1A] truncate">
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <strong className="font-mono">{appliedPromo.code}</strong>
                  <span className="text-[#4F4438]">-{formatCop(discountCop)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onApplyPromo(null)}
                  className="text-[11px] underline text-[#4F4438] hover:text-[#0B4D5C] shrink-0 cursor-pointer"
                >
                  Quitar
                </button>
              </div>
            ) : (
              <form onSubmit={handleValidatePromo} className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value.toUpperCase());
                      setPromoError(null);
                    }}
                    placeholder={tx('cart.promoPlaceholder', 'Código promocional')}
                    className="flex-1 bg-[#FFFFFF] border border-[#D8C1A3] px-3 py-2 text-[12px] font-mono uppercase"
                  />
                  <button
                    type="submit"
                    disabled={promoLoading || !promoInput.trim()}
                    {...tAttr('cart.promoApplyBtn')}
                    className="px-4 py-2 border border-[#0B4D5C] text-[11px] tracking-[0.1em] uppercase hover:bg-[#0B4D5C] hover:text-[#F6E8D4] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    {promoLoading ? '...' : tx('cart.promoApplyBtn', 'Aplicar')}
                  </button>
                </div>
                {promoError && <p className="text-[11px] text-[#C4512E]">{promoError}</p>}
              </form>
            )}

            <div className="flex justify-between text-[13px] text-[#4F4438]">
              <span {...tAttr('cart.subtotalLabel')}>{tx('cart.subtotalLabel', 'Subtotal')}</span>
              <span className="font-mono tabular-nums">{formatCop(subtotal)}</span>
            </div>
            {discountCop > 0 && (
              <div className="flex justify-between text-[13px] text-[#C4512E]">
                <span>Descuento ({appliedPromo?.code})</span>
                <span className="font-mono tabular-nums">-{formatCop(discountCop)}</span>
              </div>
            )}
            <div className="flex justify-between text-[13px] text-[#4F4438]">
              <span {...tAttr('cart.shippingLabel')}>{tx('cart.shippingLabel', 'Envío estimado')}</span>
              <span className="font-mono tabular-nums">
                {shipping === 0 ? tx('cart.freeLabel', 'Gratis') : formatCop(shipping)}
              </span>
            </div>
            <div className="flex justify-between text-[15px] font-medium text-[#1A1A1A] pt-2 border-t border-[#D8C1A3]">
              <span {...tAttr('cart.totalLabel')}>{tx('cart.totalLabel', 'Total estimado')}</span>
              <span className="font-mono tabular-nums">{formatCop(discountedSubtotal + shipping)}</span>
            </div>
            <button
              type="button"
              onClick={onCheckout}
              {...tAttr('cart.checkoutBtn')}
              className="w-full py-3.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] tracking-[0.14em] uppercase font-medium hover:bg-[#083A45] transition-colors cursor-pointer"
            >
              {tx('cart.checkoutBtn', 'Continuar al pago')}
            </button>
            {tx('cart.disclaimer', 'Cambios y garantías hasta 30 días en prendas sin uso. Prendas personalizadas bajo encargo: 3 a 5 días hábiles de confección.') && (
              <p {...tAttr('cart.disclaimer')} className="text-[11px] text-[#4F4438] text-center leading-relaxed">
                {tx('cart.disclaimer', 'Cambios y garantías hasta 30 días en prendas sin uso. Prendas personalizadas bajo encargo: 3 a 5 días hábiles de confección.')}
              </p>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};

