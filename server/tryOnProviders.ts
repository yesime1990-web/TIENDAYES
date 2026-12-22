import { GoogleGenAI } from '@google/genai';

export type TryOnProviderName = 'fashn' | 'replicate' | 'custom' | 'gemini';

export interface TryOnGenerateInput {
  personImageBase64: string;
  personImageMimeType: string;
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

function buildStrictFidelityPrompt(input: TryOnGenerateInput): string {
  const viewText = input.view === 'back' ? 'rear/back view' : 'front view';
  const printLocation =
    input.placement === 'espalda'
      ? 'centered on the upper back'
      : input.placement === 'manga'
      ? 'on the sleeve'
      : 'centered on the chest';
  const designClause = input.designTitle
    ? `Preserve the exact YES original graphic artwork "${input.designTitle}" ${printLocation} with zero deformation, zero reinterpretation, and zero added elements.`
    : 'Keep the garment clean and free of invented logos or extra graphics.';
  const textClause = input.customText
    ? `Include the exact printed text "${input.customText}" faithfully aligned with the garment folds.`
    : '';

  return [
    `Photorealistic fashion editorial virtual try-on (${viewText}).`,
    `Dress the person in the exact YES garment: ${input.garmentDescription} (${input.garmentSilhouette}), color ${input.garmentColorName} (${input.garmentColorHex}).`,
    `STRICT IDENTITY PRESERVATION: keep the exact person's face, hair, skin tone, body proportions, posture, hands, background, and ambient lighting unchanged.`,
    `REALISTIC GARMENT PHYSICS: render natural cotton drape, realistic folds, creases, shadows, collar rib, sleeves, seams, and weave texture.`,
    designClause,
    textClause,
    `Output must look like an authentic unedited fashion photograph.`,
  ]
    .filter(Boolean)
    .join(' ');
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

    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model_image: `data:${input.personImageMimeType};base64,${input.personImageBase64}`,
        garment_image: input.garmentImageUrl || undefined,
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
      throw new Error(`Proveedor externo respondió HTTP ${res.status}: ${txt.slice(0, 180)}`);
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
    if (!apiKey || !isAllowedExternalHttpsUrl(endpoint)) {
      throw new Error('FASHN requiere TRYON_API_KEY válida.');
    }

    const runRes = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model_image: `data:${input.personImageMimeType};base64,${input.personImageBase64}`,
        garment_image: input.garmentImageUrl || undefined,
        category: input.garmentCategory === 'tops' ? 'tops' : 'tops',
      }),
    });

    if (!runRes.ok) {
      const errTxt = await runRes.text();
      throw new Error(`FASHN devolvió HTTP ${runRes.status}: ${errTxt.slice(0, 180)}`);
    }

    const runData = (await runRes.json()) as { id?: string; output?: string[] };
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

    // Poll prediction status within caller timeout signal
    const statusUrl = `https://api.fashn.ai/v1/status/${encodeURIComponent(runData.id)}`;
    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const pollRes = await fetch(statusUrl, {
        signal,
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!pollRes.ok) continue;
      const poll = (await pollRes.json()) as {
        status?: string;
        output?: string[];
        error?: { message?: string };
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
        throw new Error(poll.error?.message || 'La generación falló en el proveedor FASHN.');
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
    if (!apiKey || !isAllowedExternalHttpsUrl(endpoint)) {
      throw new Error('Replicate requiere TRYON_API_KEY válida.');
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token ${apiKey}`,
      },
      body: JSON.stringify({
        input: {
          human_img: `data:${input.personImageMimeType};base64,${input.personImageBase64}`,
          garm_img: input.garmentImageUrl,
          garment_des: buildStrictFidelityPrompt(input),
        },
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Replicate devolvió HTTP ${res.status}: ${txt.slice(0, 180)}`);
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

    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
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
    return (
      (process.env.TRYON_GEMINI_ENABLED || '').toLowerCase() === 'true' &&
      Boolean((process.env.GEMINI_API_KEY || '').trim())
    );
  }

  async generate(input: TryOnGenerateInput, signal: AbortSignal): Promise<TryOnGenerateResult> {
    const started = Date.now();
    if (!this.isConfigured()) {
      throw new Error('Gemini Image Try-On requiere TRYON_GEMINI_ENABLED=true y GEMINI_API_KEY con facturación.');
    }
    if (signal.aborted) throw new Error('Solicitud cancelada por tiempo de espera.');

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

    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: contentBlocks,
      response_format: {
        type: 'image',
        aspect_ratio: '3:4',
      },
      store: false,
    });

    const outputImage = interaction.output_image;
    if (!outputImage?.data) {
      throw new Error('El modelo de imagen no devolvió una fotografía generada.');
    }

    return {
      imageBuffer: Buffer.from(outputImage.data, 'base64'),
      mimeType: outputImage.mime_type || 'image/png',
      provider: this.name,
      latencyMs: Date.now() - started,
    };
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
  // Auto selection priority
  const order: TryOnProviderName[] = ['custom', 'fashn', 'replicate', 'gemini'];
  for (const name of order) {
    if (PROVIDERS[name].isConfigured()) return PROVIDERS[name];
  }
  return null;
}

export function getTryOnConfigSummary() {
  const active = resolveActiveTryOnProvider();
  return {
    configured: Boolean(active),
    activeProvider: active?.name || null,
    selectedProviderSetting: (process.env.TRYON_PROVIDER || 'auto').trim().toLowerCase(),
    timeoutMs: Math.max(10000, Math.min(120000, Number(process.env.TRYON_TIMEOUT_MS) || 45000)),
    maxPerHour: Math.max(1, Math.min(100, Number(process.env.TRYON_MAX_PER_HOUR) || 8)),
    retentionHours: Math.max(1, Math.min(168, Number(process.env.TRYON_RETENTION_HOURS) || 24)),
    supportedProviders: ['custom', 'fashn', 'replicate', 'gemini'],
  };
}
