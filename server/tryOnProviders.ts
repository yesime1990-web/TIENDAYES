import { GoogleGenAI } from '@google/genai';

export type TryOnProviderName = 'fashn' | 'replicate' | 'custom' | 'gemini';

export interface TryOnGenerateInput {
  personImageBase64: string;
  personImageMimeType: string;
  garmentName?: string;
  garmentDescription: string;
  garmentColorName: string;
  garmentColorHex: string;
  garmentCategory: string;
  garmentSilhouette: string;
  view: 'front' | 'back' | 'profile';
  designTitle?: string;
  designImageBase64?: string;
  designImageMimeType?: string;
  customText?: string;
  placement?: 'pecho' | 'espalda' | 'manga';
  garmentImageUrl?: string;
  garmentImageBase64?: string;
  garmentImageMimeType?: string;
}

export interface TryOnGenerateResult {
  imageBuffer: Buffer;
  mimeType: string;
  provider: TryOnProviderName;
  latencyMs: number;
}

export interface VirtualTryOnProvider {
  readonly name: TryOnProviderName;
  isConfigured(): boolean;
  generate(input: TryOnGenerateInput, signal: AbortSignal): Promise<TryOnGenerateResult>;
}

export function isAllowedExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolveGarmentImageRef(input: TryOnGenerateInput): string | undefined {
  if (input.garmentImageBase64 && input.garmentImageMimeType) {
    return `data:${input.garmentImageMimeType};base64,${input.garmentImageBase64}`;
  }
  if (input.garmentImageUrl && isAllowedExternalHttpsUrl(input.garmentImageUrl)) {
    return input.garmentImageUrl;
  }
  return undefined;
}

function mapFashnCategory(garmentCategory: string): 'tops' | 'bottoms' | 'one-pieces' | 'auto' {
  const c = (garmentCategory || '').toLowerCase();
  if (/pantal[oó]n|jean|short|falda|bermuda|bottom/.test(c)) return 'bottoms';
  if (/vestido|enterizo|mono|jumpsuit|dress|one-piece/.test(c)) return 'one-pieces';
  if (/camiseta|top|crop|camisa|buzo|hoodie|sudadera|chaqueta|chaleco|polo|blusa/.test(c)) return 'tops';
  return 'auto';
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new Error('Tiempo de espera agotado.'));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Tiempo de espera agotado.'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function buildStrictFidelityPrompt(input: TryOnGenerateInput): string {
  const viewText =
    input.view === 'back' ? 'rear/back view' : input.view === 'profile' ? 'side profile view' : 'front view';
  const printLocation =
    input.placement === 'espalda'
      ? 'centered on the upper back'
      : input.placement === 'manga'
      ? 'on the sleeve'
      : 'centered on the chest';
  const hasRealGarmentPhoto = Boolean(input.garmentImageBase64 && input.garmentImageMimeType);
  const hasDesignImage = Boolean(input.designImageBase64 && input.designImageMimeType);

  const garmentReferenceClause = hasRealGarmentPhoto
    ? `IMAGE 1 is the customer/model photograph. IMAGE 2 is the exact real YES product photograph ("${input.garmentName || input.garmentDescription}"). Replace ONLY the worn matching garment on the person in IMAGE 1 with the exact garment shown in IMAGE 2, faithfully preserving its real cut, fit (${input.garmentSilhouette}), neckline, sleeves, seams, fabric weight, color tone (${input.garmentColorName} ${input.garmentColorHex}), woven YES collar tag details when visible, and any existing graphics or pattern.`
    : `Dress the person in IMAGE 1 in the exact YES garment: ${input.garmentDescription} (${input.garmentSilhouette}), color ${input.garmentColorName} (${input.garmentColorHex}).`;

  const designClause = hasDesignImage
    ? `IMAGE ${hasRealGarmentPhoto ? '3' : '2'} is the exact YES graphic artwork "${input.designTitle || 'original artwork'}". Apply it ${printLocation} with zero deformation, preserving original colors, proportions, and crisp screen-print ink texture aligned with fabric folds.`
    : input.designTitle
    ? `Preserve the exact YES original graphic artwork "${input.designTitle}" ${printLocation} with zero deformation, zero reinterpretation, and zero added elements.`
    : 'Do not invent extra logos or unrelated graphics.';

  const textClause = input.customText
    ? `Include the exact printed text "${input.customText}" faithfully aligned with the garment folds.`
    : '';

  return [
    `Photorealistic fashion editorial virtual try-on (${viewText}).`,
    garmentReferenceClause,
    `STRICT IDENTITY PRESERVATION: keep the exact person's face, expression, hair, skin tone, body proportions, posture, hands, accessories, background, and ambient lighting from IMAGE 1 unchanged.`,
    `REALISTIC GARMENT PHYSICS: render natural cotton drape, realistic folds, creases, shadows, collar rib, sleeves, seams, and weave texture.`,
    designClause,
    textClause,
    `Output must look like an authentic unedited fashion photograph.`,
  ]
    .filter(Boolean)
    .join(' ');
}

function mapProviderHttpError(providerLabel: string, status: number, bodyText: string): string {
  const snippet = bodyText.slice(0, 180).replace(/\s+/g, ' ').trim();
  if (status === 401 || status === 403) {
    return `${providerLabel} rechazó la clave API (HTTP ${status}). Verifica TRYON_API_KEY en Settings > Secrets.`;
  }
  if (status === 402) {
    return `${providerLabel} requiere saldo o créditos activos en la cuenta (HTTP 402).`;
  }
  if (status === 429) {
    return `${providerLabel} alcanzó el límite temporal de solicitudes (HTTP 429). Intenta de nuevo en unos momentos.`;
  }
  return `${providerLabel} devolvió HTTP ${status}${snippet ? `: ${snippet}` : '.'}`;
}

async function fetchImageUrlAsBuffer(url: string, signal: AbortSignal): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!isAllowedExternalHttpsUrl(url)) {
    throw new Error('La URL de imagen devuelta por el proveedor externo no es válida o no usa HTTPS.');
  }
  const resp = await fetch(url, { signal });
  if (!resp.ok) {
    throw new Error(`No se pudo descargar el resultado del proveedor (${resp.status}).`);
  }
  const contentType = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim();
  const buffer = Buffer.from(await resp.arrayBuffer());
  return { buffer, mimeType: contentType.startsWith('image/') ? contentType : 'image/png' };
}

class CustomHttpVtonProvider implements VirtualTryOnProvider {
  readonly name: TryOnProviderName = 'custom';

  isConfigured(): boolean {
    const url = (process.env.TRYON_API_URL || '').trim();
    const key = (process.env.TRYON_API_KEY || '').trim();
    return Boolean(url && key && isAllowedExternalHttpsUrl(url));
  }

  async generate(input: TryOnGenerateInput, signal: AbortSignal): Promise<TryOnGenerateResult> {
    const started = Date.now();
    const url = (process.env.TRYON_API_URL || '').trim();
    const key = (process.env.TRYON_API_KEY || '').trim();
    if (!this.isConfigured()) {
      throw new Error('El proveedor personalizado (TRYON_API_URL / TRYON_API_KEY) no está configurado.');
    }

    const garmentImage = resolveGarmentImageRef(input);
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model_image: `data:${input.personImageMimeType};base64,${input.personImageBase64}`,
        garment_image: garmentImage,
        design_image:
          input.designImageBase64 && input.designImageMimeType
            ? `data:${input.designImageMimeType};base64,${input.designImageBase64}`
            : undefined,
        prompt: buildStrictFidelityPrompt(input),
        category: input.garmentCategory,
        color_hex: input.garmentColorHex,
        view: input.view,
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(mapProviderHttpError('Proveedor externo', res.status, txt));
    }

    const data = (await res.json()) as {
      imageUrl?: string;
      image_url?: string;
      image?: string;
      output?: string | string[];
    };

    const outputCandidate =
      data.imageUrl ||
      data.image_url ||
      data.image ||
      (Array.isArray(data.output) ? data.output[0] : data.output);

    if (!outputCandidate || typeof outputCandidate !== 'string') {
      throw new Error('El proveedor externo no devolvió una imagen válida.');
    }

    if (outputCandidate.startsWith('data:image/')) {
      const match = outputCandidate.match(/^data:(image\/[a-zA-Z0-9+\-]+);base64,(.+)$/);
      if (!match) throw new Error('Formato data URL inválido devuelto por el proveedor.');
      return {
        imageBuffer: Buffer.from(match[2], 'base64'),
        mimeType: match[1],
        provider: this.name,
        latencyMs: Date.now() - started,
      };
    }

    const downloaded = await fetchImageUrlAsBuffer(outputCandidate, signal);
    return {
      imageBuffer: downloaded.buffer,
      mimeType: downloaded.mimeType,
      provider: this.name,
      latencyMs: Date.now() - started,
    };
  }
}

class FashnProvider implements VirtualTryOnProvider {
  readonly name: TryOnProviderName = 'fashn';

  isConfigured(): boolean {
    return Boolean((process.env.TRYON_API_KEY || '').trim());
  }

  async generate(input: TryOnGenerateInput, signal: AbortSignal): Promise<TryOnGenerateResult> {
    const started = Date.now();
    const apiKey = (process.env.TRYON_API_KEY || '').trim();
    const endpoint = (process.env.TRYON_API_URL || '').trim() || 'https://api.fashn.ai/v1/run';
    const modelName = (process.env.TRYON_FASHN_MODEL || '').trim() || 'tryon-v1.6';
    if (!apiKey || !isAllowedExternalHttpsUrl(endpoint)) {
      throw new Error('FASHN requiere TRYON_API_KEY válida.');
    }

    const garmentImage = resolveGarmentImageRef(input);
    if (!garmentImage) {
      throw new Error('No se encontró la fotografía real de la prenda seleccionada para generar la prueba virtual.');
    }

    const runRes = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model_name: modelName,
        inputs: {
          model_image: `data:${input.personImageMimeType};base64,${input.personImageBase64}`,
          garment_image: garmentImage,
          category: mapFashnCategory(input.garmentCategory),
        },
      }),
    });

    if (!runRes.ok) {
      const errTxt = await runRes.text();
      throw new Error(mapProviderHttpError('FASHN', runRes.status, errTxt));
    }

    const runData = (await runRes.json()) as { id?: string; output?: string[]; error?: string | { message?: string } };
    if (runData.error) {
      const msg = typeof runData.error === 'string' ? runData.error : runData.error.message;
      throw new Error(msg || 'FASHN rechazó la solicitud.');
    }

    if (Array.isArray(runData.output) && runData.output[0]) {
      const downloaded = await fetchImageUrlAsBuffer(runData.output[0], signal);
      return {
        imageBuffer: downloaded.buffer,
        mimeType: downloaded.mimeType,
        provider: this.name,
        latencyMs: Date.now() - started,
      };
    }

    if (!runData.id) {
      throw new Error('FASHN no devolvió identificador de predicción.');
    }

    const baseOrigin = new URL(endpoint).origin;
    const statusUrl = `${baseOrigin}/v1/status/${encodeURIComponent(runData.id)}`;
    for (let attempt = 0; attempt < 30; attempt++) {
      await abortableDelay(1500, signal);
      const pollRes = await fetch(statusUrl, {
        signal,
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!pollRes.ok) continue;
      const poll = (await pollRes.json()) as {
        status?: string;
        output?: string[];
        error?: { message?: string } | string;
      };
      if (poll.status === 'completed' && Array.isArray(poll.output) && poll.output[0]) {
        const downloaded = await fetchImageUrlAsBuffer(poll.output[0], signal);
        return {
          imageBuffer: downloaded.buffer,
          mimeType: downloaded.mimeType,
          provider: this.name,
          latencyMs: Date.now() - started,
        };
      }
      if (poll.status === 'failed') {
        const msg = typeof poll.error === 'string' ? poll.error : poll.error?.message;
        throw new Error(msg || 'La generación falló en el proveedor FASHN.');
      }
    }

    throw new Error('Tiempo de espera agotado consultando el proveedor FASHN.');
  }
}

class ReplicateVtonProvider implements VirtualTryOnProvider {
  readonly name: TryOnProviderName = 'replicate';

  isConfigured(): boolean {
    return Boolean((process.env.TRYON_API_KEY || '').trim());
  }

  async generate(input: TryOnGenerateInput, signal: AbortSignal): Promise<TryOnGenerateResult> {
    const started = Date.now();
    const apiKey = (process.env.TRYON_API_KEY || '').trim();
    const endpoint =
      (process.env.TRYON_API_URL || '').trim() || 'https://api.replicate.com/v1/predictions';
    const version = (process.env.TRYON_REPLICATE_VERSION || '').trim();
    if (!apiKey || !isAllowedExternalHttpsUrl(endpoint)) {
      throw new Error('Replicate requiere TRYON_API_KEY válida.');
    }

    const garmentImage = resolveGarmentImageRef(input);
    if (!garmentImage) {
      throw new Error('No se encontró la fotografía real de la prenda seleccionada para enviar a Replicate.');
    }

    const payload: Record<string, unknown> = {
      input: {
        human_img: `data:${input.personImageMimeType};base64,${input.personImageBase64}`,
        garm_img: garmentImage,
        garment_des: buildStrictFidelityPrompt(input),
        category: mapFashnCategory(input.garmentCategory) === 'bottoms' ? 'lower_body' : 'upper_body',
      },
    };
    if (version) payload.version = version;

    const res = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(mapProviderHttpError('Replicate', res.status, txt));
    }

    const pred = (await res.json()) as {
      output?: string | string[];
      urls?: { get?: string };
      error?: string;
    };
    const immediateOut = Array.isArray(pred.output) ? pred.output[0] : pred.output;
    if (immediateOut) {
      const downloaded = await fetchImageUrlAsBuffer(immediateOut, signal);
      return {
        imageBuffer: downloaded.buffer,
        mimeType: downloaded.mimeType,
        provider: this.name,
        latencyMs: Date.now() - started,
      };
    }

    if (!pred.urls?.get || !isAllowedExternalHttpsUrl(pred.urls.get)) {
      throw new Error('Replicate no devolvió una URL de seguimiento válida.');
    }

    for (let attempt = 0; attempt < 30; attempt++) {
      await abortableDelay(1500, signal);
      const pollRes = await fetch(pred.urls.get, {
        signal,
        headers: { Authorization: `Token ${apiKey}` },
      });
      if (!pollRes.ok) continue;
      const poll = (await pollRes.json()) as {
        status?: string;
        output?: string | string[];
        error?: string;
      };
      if (poll.status === 'succeeded') {
        const outUrl = Array.isArray(poll.output) ? poll.output[0] : poll.output;
        if (!outUrl) throw new Error('Replicate finalizó sin devolver imagen.');
        const downloaded = await fetchImageUrlAsBuffer(outUrl, signal);
        return {
          imageBuffer: downloaded.buffer,
          mimeType: downloaded.mimeType,
          provider: this.name,
          latencyMs: Date.now() - started,
        };
      }
      if (poll.status === 'failed' || poll.status === 'canceled') {
        throw new Error(poll.error || 'La generación fue cancelada o falló en Replicate.');
      }
    }

    throw new Error('Tiempo de espera agotado consultando Replicate.');
  }
}

class GeminiImageTryOnProvider implements VirtualTryOnProvider {
  readonly name: TryOnProviderName = 'gemini';

  isConfigured(): boolean {
    const key = (process.env.GEMINI_API_KEY || '').trim();
    return (
      (process.env.TRYON_GEMINI_ENABLED || '').toLowerCase() === 'true' &&
      Boolean(key && key !== 'MY_GEMINI_API_KEY')
    );
  }

  async generate(input: TryOnGenerateInput, signal: AbortSignal): Promise<TryOnGenerateResult> {
    const started = Date.now();
    if (!this.isConfigured()) {
      throw new Error('Gemini Image Try-On requiere TRYON_GEMINI_ENABLED=true y GEMINI_API_KEY con facturación.');
    }
    if (signal.aborted) throw new Error('Solicitud cancelada por tiempo de espera.');

    const modelName = (process.env.TRYON_GEMINI_MODEL || '').trim() || 'gemini-3.1-flash-lite-image';
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const contentBlocks: Array<
      | { type: 'image'; data: string; mime_type: string }
      | { type: 'text'; text: string }
    > = [
      {
        type: 'image',
        data: input.personImageBase64,
        mime_type: input.personImageMimeType,
      },
    ];

    // Attach the real YES garment product photograph as IMAGE 2
    if (input.garmentImageBase64 && input.garmentImageMimeType) {
      contentBlocks.push({
        type: 'image',
        data: input.garmentImageBase64,
        mime_type: input.garmentImageMimeType,
      });
    }

    // Attach optional custom/library graphic artwork as IMAGE 3
    if (input.designImageBase64 && input.designImageMimeType) {
      contentBlocks.push({
        type: 'image',
        data: input.designImageBase64,
        mime_type: input.designImageMimeType,
      });
    }

    contentBlocks.push({
      type: 'text',
      text: buildStrictFidelityPrompt(input),
    });

    try {
      const interaction = await ai.interactions.create({
        model: modelName,
        input: contentBlocks,
        response_format: {
          type: 'image',
          aspect_ratio: '3:4',
        },
        store: false,
      });

      const outputImage = interaction.output_image;
      if (!outputImage?.data) {
        throw new Error('El modelo de imagen no devolvió una fotografía generada. Intenta con otra foto con buena iluminación frontal.');
      }

      return {
        imageBuffer: Buffer.from(outputImage.data, 'base64'),
        mimeType: outputImage.mime_type || 'image/png',
        provider: this.name,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/PERMISSION_DENIED|API_KEY_INVALID|403|401/i.test(msg)) {
        throw new Error('La clave de Gemini no tiene permisos para generar imágenes. Verifica GEMINI_API_KEY en Settings > Secrets.');
      }
      if (/RESOURCE_EXHAUSTED|429|quota|billing/i.test(msg)) {
        throw new Error('La clave de Gemini alcanzó el límite de cuota o requiere facturación activa para generación de imágenes (Settings > Secrets).');
      }
      if (/NOT_FOUND|404/i.test(msg)) {
        throw new Error(`Modelo de imagen no disponible (${modelName}). Revisa TRYON_GEMINI_MODEL en Settings > Secrets.`);
      }
      throw err instanceof Error ? err : new Error('No se pudo generar la prueba virtual con Gemini.');
    }
  }
}

const PROVIDERS: Record<TryOnProviderName, VirtualTryOnProvider> = {
  fashn: new FashnProvider(),
  replicate: new ReplicateVtonProvider(),
  custom: new CustomHttpVtonProvider(),
  gemini: new GeminiImageTryOnProvider(),
};

export function resolveActiveTryOnProvider(): VirtualTryOnProvider | null {
  const configuredChoice = (process.env.TRYON_PROVIDER || 'auto').trim().toLowerCase();
  if (configuredChoice !== 'auto' && configuredChoice in PROVIDERS) {
    const candidate = PROVIDERS[configuredChoice as TryOnProviderName];
    return candidate.isConfigured() ? candidate : null;
  }
  // Auto selection priority: specialized VTON providers first, then Gemini image editing
  const order: TryOnProviderName[] = ['fashn', 'replicate', 'custom', 'gemini'];
  for (const name of order) {
    if (PROVIDERS[name].isConfigured()) return PROVIDERS[name];
  }
  return null;
}

function getMissingEnvVarsForSelection(selected: string): string[] {
  const hasTryOnKey = Boolean((process.env.TRYON_API_KEY || '').trim());
  const hasTryOnUrl = Boolean((process.env.TRYON_API_URL || '').trim() && isAllowedExternalHttpsUrl(process.env.TRYON_API_URL!.trim()));
  const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY || '').trim() && (process.env.GEMINI_API_KEY || '').trim() !== 'MY_GEMINI_API_KEY');
  const geminiEnabled = (process.env.TRYON_GEMINI_ENABLED || '').toLowerCase() === 'true';

  if (selected === 'fashn' || selected === 'replicate') {
    return hasTryOnKey ? [] : ['TRYON_API_KEY'];
  }
  if (selected === 'custom') {
    const missing: string[] = [];
    if (!hasTryOnUrl) missing.push('TRYON_API_URL');
    if (!hasTryOnKey) missing.push('TRYON_API_KEY');
    return missing;
  }
  if (selected === 'gemini') {
    const missing: string[] = [];
    if (!geminiEnabled) missing.push('TRYON_GEMINI_ENABLED');
    if (!hasGeminiKey) missing.push('GEMINI_API_KEY');
    return missing;
  }
  return ['TRYON_PROVIDER', 'TRYON_API_KEY'];
}

export function getTryOnConfigSummary() {
  const active = resolveActiveTryOnProvider();
  const selectedProviderSetting = (process.env.TRYON_PROVIDER || 'auto').trim().toLowerCase();
  return {
    configured: Boolean(active),
    activeProvider: active?.name || null,
    selectedProviderSetting,
    missingEnvVars: active ? [] : getMissingEnvVarsForSelection(selectedProviderSetting),
    timeoutMs: Math.max(10000, Math.min(120000, Number(process.env.TRYON_TIMEOUT_MS) || 45000)),
    maxPerHour: Math.max(1, Math.min(100, Number(process.env.TRYON_MAX_PER_HOUR) || 8)),
    retentionHours: Math.max(1, Math.min(168, Number(process.env.TRYON_RETENTION_HOURS) || 24)),
    supportedProviders: ['fashn', 'replicate', 'custom', 'gemini'],
  };
}
