import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Brush, Eraser, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import type { FittingPrintLocation, ModelReference } from '../../../types';
import { apiRequest } from '../../../lib/api';
import { readFileAsDataUrl } from '../adminTypes';
import { MaskedShirtLayer } from '../../fitting/FabricPrintCanvas';
import type { FittingManagerState } from './fittingTypes';

interface Props {
  state: FittingManagerState;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type ZoneRect = { top: number; left: number; width: number; height: number };

const DEFAULT_ZONES: Record<FittingPrintLocation, ZoneRect> = {
  pecho: { top: 44, left: 30, width: 40, height: 38 },
  frontal_grande: { top: 38, left: 26, width: 48, height: 44 },
  bolsillo: { top: 38, left: 53, width: 16, height: 16 },
  espalda: { top: 40, left: 28, width: 44, height: 42 },
  manga: { top: 40, left: 16, width: 16, height: 16 },
};

const ZONE_LABELS: Array<{ key: FittingPrintLocation; label: string; side: 'front' | 'back' }> = [
  { key: 'pecho', label: 'Pecho centrado', side: 'front' },
  { key: 'frontal_grande', label: 'Frontal grande', side: 'front' },
  { key: 'bolsillo', label: 'Bolsillo / Pecho izq.', side: 'front' },
  { key: 'espalda', label: 'Espalda', side: 'back' },
  { key: 'manga', label: 'Manga', side: 'front' },
];

export const FittingMasksZonesTab: React.FC<Props> = ({ state, onRefresh, onNotify }) => {
  const [selectedModelId, setSelectedModelId] = useState(state.models[0]?.id || '');
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [activeZoneKey, setActiveZoneKey] = useState<FittingPrintLocation>('pecho');

  const model: ModelReference | undefined = useMemo(
    () => state.models.find((m) => m.id === selectedModelId) || state.models[0],
    [state.models, selectedModelId]
  );

  const [garmentArea, setGarmentArea] = useState<ZoneRect>({ top: 44, left: 28, width: 44, height: 40 });
  const [printZones, setPrintZones] = useState<Partial<Record<FittingPrintLocation, ZoneRect>>>({});
  const [shirtMaskDataUrl, setShirtMaskDataUrl] = useState('');
  const [backShirtMaskDataUrl, setBackShirtMaskDataUrl] = useState('');
  const [clearShirtMask, setClearShirtMask] = useState(false);
  const [clearBackShirtMask, setClearBackShirtMask] = useState(false);
  const [previewColorHex, setPreviewColorHex] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Built-in interactive brush/erase mask painter
  const [paintMode, setPaintMode] = useState(false);
  const [brushTool, setBrushTool] = useState<'brush' | 'eraser'>('brush');
  const [brushSize, setBrushSize] = useState(26);
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!model) return;
    setGarmentArea(model.garmentArea || { top: 44, left: 28, width: 44, height: 40 });
    setPrintZones(model.printZones ? { ...model.printZones } : {});
    setShirtMaskDataUrl('');
    setBackShirtMaskDataUrl('');
    setClearShirtMask(false);
    setClearBackShirtMask(false);
    setPaintMode(false);
  }, [model?.id]);

  // Seed painter canvas with existing mask when painter opens
  useEffect(() => {
    if (!paintMode || !model) return;
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const existingUrl =
      side === 'back'
        ? clearBackShirtMask
          ? ''
          : backShirtMaskDataUrl || model.backShirtMaskUrl || ''
        : clearShirtMask
        ? ''
        : shirtMaskDataUrl || model.shirtMaskUrl || '';

    if (existingUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = existingUrl;
    }
  }, [paintMode, side, model?.id]);

  if (!model) {
    return (
      <div className="bg-[#F6E8D4] border border-[#D8C1A3] p-8 text-[13px] text-[#4F4438]">
        Agrega primero al menos un modelo en &quot;Mis modelos&quot; para configurar máscaras y zonas de estampado.
      </div>
    );
  }

  const basePhotoUrl = side === 'back' && model.backImageUrl ? model.backImageUrl : model.imageUrl;
  const activeMaskUrl =
    side === 'back'
      ? clearBackShirtMask
        ? ''
        : backShirtMaskDataUrl || model.backShirtMaskUrl || ''
      : clearShirtMask
      ? ''
      : shirtMaskDataUrl || model.shirtMaskUrl || '';

  const currentZone: ZoneRect = printZones[activeZoneKey] || DEFAULT_ZONES[activeZoneKey];

  const updateCurrentZone = (patch: Partial<ZoneRect>) => {
    setPrintZones((prev) => ({
      ...prev,
      [activeZoneKey]: {
        ...(prev[activeZoneKey] || DEFAULT_ZONES[activeZoneKey]),
        ...patch,
      },
    }));
  };

  const resetCurrentZone = () => {
    setPrintZones((prev) => ({
      ...prev,
      [activeZoneKey]: { ...DEFAULT_ZONES[activeZoneKey] },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest(`/api/admin/fitting/models/${encodeURIComponent(model.id)}/zones`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          garmentArea,
          printZones,
          ...(shirtMaskDataUrl ? { shirtMaskDataUrl } : {}),
          ...(backShirtMaskDataUrl ? { backShirtMaskDataUrl } : {}),
          ...(clearShirtMask ? { clearShirtMask: true } : {}),
          ...(clearBackShirtMask ? { clearBackShirtMask: true } : {}),
        }),
      });
      setShirtMaskDataUrl('');
      setBackShirtMaskDataUrl('');
      setClearShirtMask(false);
      setClearBackShirtMask(false);
      await onRefresh();
      onNotify(`Máscaras y zonas de estampado guardadas para "${model.name}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudieron guardar las zonas y máscaras.');
    } finally {
      setSaving(false);
    }
  };

  // Pointer drawing handlers for built-in mask painter
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const strokeAt = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;
    if (brushTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#FFFFFF';
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPosRef.current = pt;
    strokeAt(pt, pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPosRef.current) return;
    const pt = getCanvasPoint(e);
    strokeAt(lastPosRef.current, pt);
    lastPosRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPosRef.current = null;
  };

  const handleApplyPaintedMask = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    if (side === 'back') {
      setBackShirtMaskDataUrl(dataUrl);
      setClearBackShirtMask(false);
    } else {
      setShirtMaskDataUrl(dataUrl);
      setClearShirtMask(false);
    }
    setPaintMode(false);
    onNotify('Máscara pintada lista para vista previa y guardado.');
  };

  const handleClearPaintedCanvas = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  return (
    <div className="space-y-6">
      {/* Header & Model Picker */}
      <div className="bg-[#F6E8D4] border border-[#D8C1A3] p-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-[12.5px] space-y-1 min-w-[240px]">
            <span className="text-[#4F4438] font-mono uppercase text-[10.5px] tracking-[0.12em]">
              Modelo
            </span>
            <select
              value={model.id}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-3 py-2.5 text-[13px]"
            >
              {state.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.shirtMaskUrl ? '(con máscara)' : '(sin máscara)'}
                </option>
              ))}
            </select>
          </label>

          <div className="flex border border-[#D8C1A3] text-[12px]">
            <button
              type="button"
              onClick={() => {
                setSide('front');
                if (activeZoneKey === 'espalda') setActiveZoneKey('pecho');
                setPaintMode(false);
              }}
              className={`px-4 py-2.5 cursor-pointer ${
                side === 'front' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'bg-[#F6E8D4]'
              }`}
            >
              Frente
            </button>
            <button
              type="button"
              onClick={() => {
                setSide('back');
                setActiveZoneKey('espalda');
                setPaintMode(false);
              }}
              className={`px-4 py-2.5 cursor-pointer ${
                side === 'back' ? 'bg-[#0B4D5C] text-[#F6E8D4]' : 'bg-[#F6E8D4]'
              }`}
            >
              Espalda
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-6 py-2.5 bg-[#0B4D5C] text-[#F6E8D4] text-[12px] uppercase tracking-[0.12em] flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Guardando...' : 'Guardar máscaras y zonas'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Interactive Stage Preview */}
        <div className="lg:col-span-5 bg-[#F6E8D4] border border-[#D8C1A3] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
              Vista previa en vivo ({side === 'front' ? 'Frente' : 'Espalda'})
            </p>
            <span className="text-[10.5px] font-mono text-[#4F4438]">
              {activeMaskUrl ? 'Máscara asignada' : 'Sin máscara'}
            </span>
          </div>

          <div className="relative aspect-[3/4] w-full bg-[#E5D2B7] border border-[#D8C1A3] overflow-hidden select-none">
            <img
              src={basePhotoUrl}
              alt={model.name}
              draggable={false}
              className="w-full h-full object-cover object-top"
            />

            {/* Live shirt-only recolor preview when not painting */}
            {!paintMode && activeMaskUrl && previewColorHex && (
              <MaskedShirtLayer
                baseImageUrl={basePhotoUrl}
                maskUrl={activeMaskUrl}
                recolorHex={previewColorHex}
                baseFitMode="cover-top"
                enabled
              />
            )}

            {/* Print zone overlay box */}
            {!paintMode && (
              <div
                className="pointer-events-none absolute border-2 border-dashed border-[#0B4D5C] bg-[#1A1A1A]/10 flex items-start justify-start p-1"
                style={{
                  top: `${currentZone.top}%`,
                  left: `${currentZone.left}%`,
                  width: `${currentZone.width}%`,
                  height: `${currentZone.height}%`,
                }}
              >
                <span className="bg-[#0B4D5C] text-[#F6E8D4] text-[9.5px] font-mono uppercase px-1.5 py-0.5">
                  {ZONE_LABELS.find((z) => z.key === activeZoneKey)?.label}
                </span>
              </div>
            )}

            {/* Garment bounding area reference */}
            {!paintMode && side === 'front' && (
              <div
                className="pointer-events-none absolute border border-[#C4512E]/70"
                style={{
                  top: `${garmentArea.top}%`,
                  left: `${garmentArea.left}%`,
                  width: `${garmentArea.width}%`,
                  height: `${garmentArea.height}%`,
                }}
              />
            )}

            {/* Interactive brush/erase mask painter overlay */}
            {paintMode && (
              <canvas
                ref={paintCanvasRef}
                width={540}
                height={720}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="absolute inset-0 w-full h-full cursor-crosshair touch-none opacity-60"
                style={{ backgroundColor: 'rgba(14,14,13,0.28)' }}
              />
            )}
          </div>

          {/* Paint controls */}
          {paintMode && (
            <div className="p-3.5 bg-[#EFE0C9] border border-[#D8C1A3] space-y-3 text-[12px]">
              <p className="font-medium text-[#1A1A1A]">
                Pinta únicamente sobre la tela de la camiseta (en blanco). Deja fuera rostro, cuello, cabello, manos y fondo.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBrushTool('brush')}
                  className={`px-3 py-1.5 border flex items-center gap-1.5 cursor-pointer ${
                    brushTool === 'brush' ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#F6E8D4] border-[#D8C1A3]'
                  }`}
                >
                  <Brush className="w-3.5 h-3.5" /> Pintar
                </button>
                <button
                  type="button"
                  onClick={() => setBrushTool('eraser')}
                  className={`px-3 py-1.5 border flex items-center gap-1.5 cursor-pointer ${
                    brushTool === 'eraser' ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]' : 'bg-[#F6E8D4] border-[#D8C1A3]'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" /> Borrar
                </button>
                <label className="flex items-center gap-2 ml-2">
                  <span className="text-[#4F4438]">Pincel {brushSize}px</span>
                  <input
                    type="range"
                    min={8}
                    max={80}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-24 accent-[#0B4D5C]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApplyPaintedMask}
                  className="px-4 py-1.5 bg-[#0B4D5C] text-[#F6E8D4] text-[11px] uppercase tracking-[0.08em] cursor-pointer"
                >
                  Aplicar máscara pintada
                </button>
                <button
                  type="button"
                  onClick={handleClearPaintedCanvas}
                  className="px-3 py-1.5 border border-[#D8C1A3] bg-[#F6E8D4] text-[11px] cursor-pointer"
                >
                  Limpiar lienzo
                </button>
                <button
                  type="button"
                  onClick={() => setPaintMode(false)}
                  className="px-3 py-1.5 text-[11px] underline cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Color Recolor Test Swatches */}
          {!paintMode && (
            <div className="space-y-2 pt-2 border-t border-[#D8C1A3]">
              <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                Probar cambio de color sobre la máscara (sin IA)
              </p>
              {activeMaskUrl ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewColorHex('')}
                    className={`px-2.5 py-1 border text-[11px] cursor-pointer ${
                      !previewColorHex ? 'border-[#0B4D5C] bg-[#0B4D5C] text-[#F6E8D4]' : 'border-[#D8C1A3]'
                    }`}
                  >
                    Original
                  </button>
                  {state.draft.colors.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPreviewColorHex(c.hex)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 border text-[11px] cursor-pointer ${
                        previewColorHex === c.hex ? 'border-[#0B4D5C] bg-[#EFE0C9] font-medium' : 'border-[#D8C1A3]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-[#D8C1A3]"
                        style={{ backgroundColor: c.hex }}
                      />
                      {c.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-[#4F4438]">
                  Sube o pinta una máscara de camiseta para probar el recolorizado instantáneo conservando pliegues, rostro y fondo.
                </p>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: Mask Upload + Print Zone Controls */}
        <div className="lg:col-span-7 space-y-6">
          {/* Shirt Mask Card */}
          <div className="bg-[#F6E8D4] border border-[#D8C1A3] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-xl text-[#1A1A1A]">
                  Máscara de segmentación de camiseta ({side === 'front' ? 'Frente' : 'Espalda'})
                </h3>
                <p className="text-[12px] text-[#4F4438]">
                  Admite PNG transparente (camiseta opaca) o máscara blanco/negro (blanco = tela a recolorizar).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaintMode((v) => !v)}
                className="px-4 py-2 border border-[#0B4D5C] text-[11.5px] uppercase tracking-[0.08em] flex items-center gap-1.5 cursor-pointer hover:bg-[#EFE0C9]"
              >
                <Brush className="w-3.5 h-3.5" />
                {paintMode ? 'Cerrar pincel' : 'Pintar máscara'}
              </button>
            </div>

            {side === 'back' && !model.backImageUrl && (
              <p className="p-3 bg-[#FBF3ED] border border-[#C99B79] text-[12px] text-[#5C3016]">
                Este modelo aún no tiene foto de espalda cargada en &quot;Mis modelos&quot;. Se muestra la foto frontal como referencia.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4">
              {activeMaskUrl ? (
                <div className="w-20 h-24 bg-[#141413] border border-[#D8C1A3] overflow-hidden shrink-0">
                  <img
                    src={activeMaskUrl}
                    alt="Máscara camiseta"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              ) : (
                <div className="w-20 h-24 bg-[#EFE0C9] border border-dashed border-[#B8B1A5] flex items-center justify-center text-[10px] text-[#4F4438] text-center p-1 shrink-0">
                  Sin máscara
                </div>
              )}

              <div className="space-y-2 text-[12px]">
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#EFE0C9] border border-[#D8C1A3] hover:border-[#0B4D5C] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{activeMaskUrl ? 'Reemplazar archivo de máscara' : 'Subir archivo de máscara'}</span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const dataUrl = await readFileAsDataUrl(f);
                      if (side === 'back') {
                        setBackShirtMaskDataUrl(dataUrl);
                        setClearBackShirtMask(false);
                      } else {
                        setShirtMaskDataUrl(dataUrl);
                        setClearShirtMask(false);
                      }
                      onNotify('Máscara cargada en vista previa. Presiona "Guardar máscaras y zonas".');
                    }}
                  />
                </label>

                {activeMaskUrl && (
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm('¿Quitar la máscara de camiseta de esta vista?')) return;
                        if (side === 'back') {
                          setBackShirtMaskDataUrl('');
                          setClearBackShirtMask(true);
                        } else {
                          setShirtMaskDataUrl('');
                          setClearShirtMask(true);
                        }
                        setPreviewColorHex('');
                      }}
                      className="text-[11.5px] text-[#C4512E] underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Quitar máscara
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Print Zones Editor */}
          <div className="bg-[#F6E8D4] border border-[#D8C1A3] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-xl text-[#1A1A1A]">Zonas de estampado del modelo</h3>
                <p className="text-[12px] text-[#4F4438]">
                  Define la ubicación exacta de cada tipo de estampado sobre el cuerpo de {model.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={resetCurrentZone}
                className="text-[11.5px] underline text-[#4F4438] hover:text-[#0B4D5C] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Restablecer zona
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ZONE_LABELS.map((z) => (
                <button
                  key={z.key}
                  type="button"
                  onClick={() => {
                    setActiveZoneKey(z.key);
                    setSide(z.side);
                  }}
                  className={`px-3 py-1.5 text-[11.5px] border cursor-pointer ${
                    activeZoneKey === z.key
                      ? 'bg-[#0B4D5C] text-[#F6E8D4] border-[#0B4D5C]'
                      : 'bg-[#EFE0C9] border-[#D8C1A3] text-[#4F4438]'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-[12px]">
              {(
                [
                  ['top', 'Superior (Top %)', 5, 85],
                  ['left', 'Izquierda (Left %)', 5, 85],
                  ['width', 'Ancho (Width %)', 8, 80],
                  ['height', 'Alto (Height %)', 8, 80],
                ] as const
              ).map(([field, label, min, max]) => (
                <label key={field} className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[#4F4438]">{label}</span>
                    <span className="font-mono">{currentZone[field]}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={1}
                      value={currentZone[field]}
                      onChange={(e) => updateCurrentZone({ [field]: Number(e.target.value) })}
                      className="flex-1 accent-[#0B4D5C]"
                    />
                    <input
                      type="number"
                      min={min}
                      max={max}
                      value={currentZone[field]}
                      onChange={(e) => updateCurrentZone({ [field]: Number(e.target.value) || min })}
                      className="w-16 bg-[#EFE0C9] border border-[#D8C1A3] px-2 py-1 font-mono text-[11.5px]"
                    />
                  </div>
                </label>
              ))}
            </div>

            {/* Base Garment Area reference (front) */}
            {side === 'front' && (
              <div className="pt-4 border-t border-[#D8C1A3] space-y-3">
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#4F4438]">
                  Área base general de la camiseta (marco dorado fino)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11.5px]">
                  {(['top', 'left', 'width', 'height'] as const).map((field) => (
                    <label key={field} className="space-y-1">
                      <span className="text-[#4F4438] uppercase font-mono text-[10px]">{field} (%)</span>
                      <input
                        type="number"
                        min={5}
                        max={90}
                        value={garmentArea[field]}
                        onChange={(e) =>
                          setGarmentArea((prev) => ({ ...prev, [field]: Number(e.target.value) || 10 }))
                        }
                        className="w-full bg-[#EFE0C9] border border-[#D8C1A3] px-2.5 py-1.5 font-mono"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
