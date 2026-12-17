/**
 * NOVA NEXUS relay — proxies the user's NVIDIA NIM account for chat/image/vision.
 * Image + chat requests stream back JSON; key stays server-side.
 */
const fs = require('node:fs');
const path = require('node:path');
const keys = require('./keys');
const { STORAGE_ROOT } = require('../lib/storage-path');

const MAX_QUOTA_BYTES = 20 * 1024 * 1024 * 1024;
const KRYNARA_STORAGE_ROOT = STORAGE_ROOT;
const NIM_BASE = 'https://integrate.api.nvidia.com/v1';
const NIM_IMAGE_BASE = 'https://ai.api.nvidia.com/v1/genai';

const CHAT_MODELS = [
  { id: 'meta/llama-3.2-90b-vision-instruct', name: 'Llama 3.2 90B Vision', vision: true },
  { id: 'nvidia/llama-3.1-nemotron-ultra-253b-v1', name: 'Nemotron Ultra 253B' },
  { id: 'nvidia/llama-3.1-nemotron-70b-instruct', name: 'Nemotron 70B' },
  { id: 'mistralai/mistral-large-2-instruct', name: 'Mistral Large 2' },
  { id: 'mistralai/mixtral-8x22b-v0.1', name: 'Mixtral 8x22B' },
  { id: 'nv-mistralai/mistral-nemo-12b-instruct', name: 'Mistral Nemo 12B' },
];

const IMAGE_MODELS = [
  { id: 'black-forest-labs/flux.1-schnell', name: 'Flux.1 Schnell' },
  { id: 'black-forest-labs/flux.1-dev', name: 'Flux.1 Dev' },
  { id: 'black-forest-labs/flux-3-image-klein', name: 'Flux.3 Image Klein' },
];
const IMAGE_FALLBACK_ORDER = [
  'black-forest-labs/flux.1-schnell',
  'black-forest-labs/flux-3-image-klein',
  'black-forest-labs/flux.1-dev',
];

function providerError(data) {
  const candidate = data?.detail ?? data?.error?.message ?? data?.error ?? data?.message ?? data?.title;
  if (typeof candidate === 'string') return candidate.slice(0, 1000);
  if (Array.isArray(candidate)) {
    return candidate
      .map((item) => typeof item?.msg === 'string' ? item.msg : typeof item === 'string' ? item : '')
      .filter(Boolean)
      .join('; ')
      .slice(0, 1000);
  }
  return '';
}

function isUnavailableModel(status, message) {
  if ([404, 410, 484].includes(status)) return true;
  return (status === 400 || status === 403) &&
    /model.{0,40}(not found|unavailable|unsupported|not supported|not enabled|not allowed|access denied|not entitled)|(?:not found|unavailable|unsupported|not supported|not enabled|not allowed|not entitled).{0,40}model|account.{0,40}(support|access|entitle)/i.test(message);
}

function imageRequestOptions(model, quality) {
  const tier = quality === 'draft' ? 'draft' : quality === '4k' ? 'max' : 'hd';
  if (model.endsWith('flux.1-schnell')) {
    const side = tier === 'draft' ? 768 : 1024;
    return { width: side, height: side, steps: tier === 'draft' ? 1 : 4, samples: 1 };
  }
  if (model.endsWith('flux.1-dev')) {
    const side = tier === 'draft' ? 768 : 1024;
    return { width: side, height: side, steps: tier === 'draft' ? 10 : tier === 'max' ? 50 : 35, samples: 1 };
  }
  const side = tier === 'draft' ? 768 : 1024;
  return { width: side, height: side, steps: tier === 'draft' ? 8 : tier === 'max' ? 40 : 20, samples: 1 };
}

function extractImageArtifact(data) {
  const artifact = data?.artifacts?.[0];
  const candidate = artifact?.base64 || data?.image || data?.b64_json;
  if (typeof candidate !== 'string' || !candidate.trim()) return null;

  const dataUrlMatch = candidate.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
  const image = dataUrlMatch ? dataUrlMatch[2] : candidate;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image) || image.length % 4 === 1) return null;
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length < 128 || bytes.toString('base64').replace(/=+$/, '') !== image.replace(/=+$/, '')) return null;

  let mimeType;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mimeType = 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mimeType = 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') mimeType = 'image/webp';
  if (dataUrlMatch && dataUrlMatch[1].toLowerCase() !== mimeType) return null;
  if (!mimeType) return null;

  return {
    image,
    mimeType,
    seed: artifact?.seed ?? data?.seed ?? null,
    finishReason: artifact?.finishReason ?? data?.finishReason,
  };
}

let imageGenerationInProgress = false;

function directoryBytes(directory) {
  if (!fs.existsSync(directory)) return 0;
  return fs.readdirSync(directory, { withFileTypes: true }).reduce((total, entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isFile()) return total + fs.statSync(entryPath).size;
    if (entry.isDirectory()) return total + directoryBytes(entryPath);
    return total;
  }, 0);
}

module.exports = {
  CHAT_MODELS,
  IMAGE_MODELS,
  register(app, dependencies = {}) {
    const getApiKey = dependencies.getApiKey || keys.getApiKey;
    const fetchImpl = dependencies.fetchImpl || fetch;
    const imageTimeoutMs = dependencies.imageTimeoutMs || 80_000;
    const imageAttemptTimeoutMs = dependencies.imageAttemptTimeoutMs || 25_000;
    app.get('/api/nova/models', (_req, res) => {
      res.json({ chat: CHAT_MODELS, image: IMAGE_MODELS, nexus: Boolean(getApiKey('NV_API_KEY')) });
    });

    app.post('/api/nova/chat', async (req, res) => {
      const apiKey = getApiKey('NV_API_KEY');
      if (!apiKey) return res.status(401).json({ error: 'Connect your NVIDIA NIM account in Settings first.' });
      const { model, messages, maxTokens } = req.body ?? {};
      if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'messages required.' });
      try {
        const response = await fetchImpl(`${NIM_BASE}/chat/completions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ model: model || CHAT_MODELS[0].id, messages: messages.slice(-16), max_tokens: Math.min(Number(maxTokens) || 1024, 2048), temperature: 0.7 }),
          signal: AbortSignal.timeout(60_000),
        });
        const data = await response.json();
        if (!response.ok) return res.status(response.status).json({ error: data.detail || data.title || `NIM HTTP ${response.status}` });
        res.json({ reply: data.choices?.[0]?.message?.content ?? '', model: data.model });
      } catch (error) {
        res.status(502).json({ error: error instanceof Error ? error.message : String(error) });
      }
    });

    app.post('/api/nova/image', async (req, res) => {
      if (imageGenerationInProgress) {
        return res.status(429).json({ error: 'An image is already generating. Wait for it to finish before starting another.' });
      }
      const apiKey = typeof req.body?.apiKey === 'string' && req.body.apiKey.trim()
        ? req.body.apiKey.trim()
        : getApiKey('NV_API_KEY');
      if (!apiKey) return res.status(401).json({ error: 'Connect your NVIDIA NIM account in Settings first.' });
      const { model, prompt, quality } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) return res.status(400).json({ error: 'Enter an image prompt.' });
      if (prompt.length > 2000) return res.status(400).json({ error: 'Keep image prompts under 2,000 characters.' });
      const requestedModel = IMAGE_MODELS.some((item) => item.id === model) ? model : IMAGE_MODELS[0].id;
      const candidates = [requestedModel, ...IMAGE_FALLBACK_ORDER.filter((id) => id !== requestedModel)];
      let lastModelError = '';
      const timedOutModels = [];
      const deadline = Date.now() + imageTimeoutMs;
      imageGenerationInProgress = true;
      try {
        for (const candidate of candidates) {
          const remainingMs = deadline - Date.now();
          if (remainingMs <= 0) throw Object.assign(new Error('Image generation timed out.'), { name: 'TimeoutError' });
          let response;
          try {
            response = await fetchImpl(`${NIM_IMAGE_BASE}/${candidate}`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ prompt: prompt.trim(), ...imageRequestOptions(candidate, quality) }),
              signal: AbortSignal.timeout(Math.min(remainingMs, imageAttemptTimeoutMs)),
            });
          } catch (error) {
            if (error?.name !== 'TimeoutError' && error?.name !== 'AbortError') throw error;
            timedOutModels.push(candidate);
            lastModelError = `Image model ${candidate} did not respond before its timeout.`;
            continue;
          }
          const responseText = await response.text();
          let data = {};
          try {
            data = responseText ? JSON.parse(responseText) : {};
          } catch {
            data = { detail: responseText.slice(0, 1000) };
          }
          if (!response.ok) {
            const details = providerError(data);
            if (isUnavailableModel(response.status, details)) {
              lastModelError = details || `Model ${candidate} is unavailable.`;
              continue;
            }
            if (response.status === 401 || response.status === 403) {
              return res.status(502).json({ error: 'NVIDIA rejected the API key or account access. Check that the key is active and has image-model permissions.' });
            }
            if (response.status === 429) return res.status(429).json({ error: 'NVIDIA image rate limit or account quota reached. Wait briefly before retrying.' });
            if (response.status === 422) {
              return res.status(502).json({ error: details ? `NVIDIA rejected the image request: ${details}` : 'NVIDIA rejected the image request. Check the prompt and selected model.' });
            }
            if (response.status >= 500 && response.status <= 599) {
              lastModelError = details || `NVIDIA image model ${candidate} returned HTTP ${response.status}.`;
              continue;
            }
            return res.status(502).json({ error: `NVIDIA image generation failed (HTTP ${response.status}). Check the key and image-model access.` });
          }
          const providerFinishReason = data?.artifacts?.[0]?.finishReason ?? data?.finishReason;
          if (providerFinishReason === 'CONTENT_FILTERED') {
            return res.status(422).json({ error: 'NVIDIA filtered this prompt. Try rephrasing it and submit again.' });
          }
          const artifact = extractImageArtifact(data);
          if (artifact?.finishReason === 'ERROR') {
            lastModelError = `NVIDIA reported a generation error for ${candidate}.`;
            continue;
          }
          if (artifact?.finishReason && artifact.finishReason !== 'SUCCESS') {
            lastModelError = `NVIDIA returned an unsupported image result status for ${candidate}.`;
            continue;
          }
          if (!artifact) {
            lastModelError = `NVIDIA returned empty or invalid image data for ${candidate}.`;
            continue;
          }
          const notice = quality === '4k' ? 'Image output is capped at 1024 x 1024 to avoid excessive load.' : undefined;
          return res.json({
            image: artifact.image,
            mimeType: artifact.mimeType,
            seed: artifact.seed,
            model: data.model || candidate,
            ...(candidate !== requestedModel ? { notice: `The requested image model was unavailable; switched to ${data.model || candidate}.` } : {}),
            ...(notice ? { qualityNotice: notice } : {}),
          });
        }
        if (timedOutModels.length) {
          return res.status(504).json({
            error: `Image inference timed out on ${timedOutModels.length} model${timedOutModels.length === 1 ? '' : 's'} (${timedOutModels.join(', ')}). NVIDIA is not returning images promptly; try again later or check NVIDIA NIM status and account access.`,
          });
        }
        return res.status(422).json({
          error: lastModelError
            ? `Image generation failed across available models. ${lastModelError}`
            : 'No available NVIDIA image model accepted this request. Check image-model permissions and try a different prompt.',
        });
      } catch (error) {
        const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
        return res.status(timedOut ? 504 : 502).json({
          error: timedOut ? 'NVIDIA image generation timed out. Try Draft quality or another model.' : 'Could not reach NVIDIA image generation. Check the gateway internet connection.',
        });
      } finally {
        imageGenerationInProgress = false;
      }
    });

    app.post('/api/nova/save', (req, res) => {
      const { kind, dataUrl, meta } = req.body ?? {};
      if (!['images', 'videos', 'audio', 'files'].includes(kind)) return res.status(400).json({ error: 'kind must be images|videos|audio|files' });
      const match = String(dataUrl ?? '').match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return res.status(400).json({ error: 'dataUrl must be a base64 data URL.' });
      const [, mime, base64] = match;
      const payload = Buffer.from(base64, 'base64');
      if (payload.length > MAX_QUOTA_BYTES) return res.status(413).json({ error: 'Generated file exceeds Krynara-OS 20GB storage quota.' });
      const ext = mime.split('/')[1]?.split('+')[0] || 'bin';
      const dir = path.join(KRYNARA_STORAGE_ROOT, 'generations', kind);
      const metadata = JSON.stringify(meta ?? {}, null, 2);
      const requiredBytes = payload.length + Buffer.byteLength(metadata);
      try {
        const usedBytes = directoryBytes(KRYNARA_STORAGE_ROOT);
        if (usedBytes + requiredBytes >= MAX_QUOTA_BYTES) {
          return res.status(507).json({ error: 'Krynara-OS D: storage has reached its 20GB quota. Export or move data before saving more.' });
        }
      } catch (error) {
        return res.status(500).json({ error: `Could not verify Krynara-OS storage usage: ${error instanceof Error ? error.message : String(error)}` });
      }
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = path.join(dir, `nova-${stamp}.${ext}`);
      fs.writeFileSync(file, payload);
      fs.writeFileSync(`${file}.json`, metadata);
      res.json({ saved: file });
    });

    app.get('/api/nova/gallery/:kind', (req, res) => {
      const kind = req.params.kind;
      if (!['images', 'videos', 'audio', 'files'].includes(kind)) return res.status(400).json({ error: 'bad kind' });
      const fs = require('node:fs');
      const dir = path.join(KRYNARA_STORAGE_ROOT, 'generations', kind);
      try {
        const files = fs.readdirSync(dir).filter((file) => !file.endsWith('.json')).slice(-60).reverse();
        res.json({ kind, files });
      } catch {
        res.json({ kind, files: [] });
      }
    });

    // OpenWeatherMap tile proxy — injects YOUR key server-side so it never reaches the browser
    app.get('/api/weather-tiles/:layer', (req, res) => {
      const layer = String(req.params.layer);
      if (!['temp_new', 'wind_new', 'precipitation_new', 'clouds_new', 'pressure_new'].includes(layer)) return res.status(400).json({ error: 'unknown layer' });
      const apiKey = app.locals.getApiKey('VITE_OPENWEATHER_API_KEY');
      if (!apiKey) return res.status(401).json({ error: 'Connect YOUR OpenWeatherMap account in Settings.' });
      res.json({ tileUrl: `https://tile.openweathermap.org/map/${layer}/{z}/{x}/{y}.png?appid=${apiKey}` });
    });

    // Serve generation galleries statically so <img src="/generations/images/..."> works from the console dev proxy
    app.get('/generations/:kind/:file', (req, res) => {
      const { kind, file } = req.params;
      if (!['images', 'videos', 'audio', 'files'].includes(kind) || file.includes('..')) return res.status(400).end();
      res.sendFile(path.join(KRYNARA_STORAGE_ROOT, 'generations', kind, file));
    });
  },
};
