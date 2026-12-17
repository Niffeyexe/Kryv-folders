const assert = require('node:assert/strict');
const test = require('node:test');
const { IMAGE_MODELS, register } = require('./nova');
const jpegImage = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(125)]).toString('base64');

function createImageHandler(dependencies) {
  let handler;
  const app = {
    locals: {},
    get() {},
    post(route, callback) {
      if (route === '/api/nova/image') handler = callback;
    },
  };
  register(app, dependencies);
  return handler;
}

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('image generation sends the strict NVIDIA FLUX request schema and returns its JPEG MIME type', async () => {
  let requestUrl;
  let requestBody;
  let signal;
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    imageTimeoutMs: 1200,
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestBody = JSON.parse(options.body);
      signal = options.signal;
      return Response.json({
        artifacts: [{ base64: jpegImage, finishReason: 'SUCCESS', seed: 42 }],
        model: IMAGE_MODELS[0].id,
      });
    },
  });
  const response = createResponse();

  await handler({
    body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake', quality: 'hd' },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(requestUrl, `https://ai.api.nvidia.com/v1/genai/${IMAGE_MODELS[0].id}`);
  assert.deepEqual(requestBody, {
    prompt: 'A quiet mountain lake',
    width: 1024,
    height: 1024,
    steps: 4,
    samples: 1,
  });
  assert.equal('n' in requestBody, false);
  assert.equal(signal.aborted, false);
  assert.equal(response.body.image, jpegImage);
  assert.equal(response.body.mimeType, 'image/jpeg');
  assert.equal(response.body.seed, 42);
});

test('image generation surfaces NVIDIA validation details instead of hiding them', async () => {
  let calls = 0;
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    fetchImpl: async () => {
      calls += 1;
      return Response.json({
        detail: [{ loc: ['body', 'steps'], msg: 'Input should be less than or equal to 4' }],
      }, { status: 422 });
    },
  });
  const response = createResponse();

  await handler({
    body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake', quality: 'hd' },
  }, response);

  assert.equal(response.statusCode, 502);
  assert.match(response.body.error, /Input should be less than or equal to 4/);
  assert.equal(calls, 1);
});

test('draft requests use faster model-appropriate dimensions and step counts', async () => {
  let requestBody;
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    fetchImpl: async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return Response.json({ artifacts: [{ base64: jpegImage, finishReason: 'SUCCESS' }] });
    },
  });
  const response = createResponse();

  await handler({
    body: { model: IMAGE_MODELS[1].id, prompt: 'A quiet mountain lake', quality: 'draft' },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(requestBody, {
    prompt: 'A quiet mountain lake',
    width: 768,
    height: 768,
    steps: 10,
    samples: 1,
  });
});

test('model generation errors fall back but filtered prompts do not', async () => {
  let calls = 0;
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return Response.json({ artifacts: [{ finishReason: 'ERROR' }] });
      return Response.json({ artifacts: [{ base64: jpegImage, finishReason: 'SUCCESS' }] });
    },
  });
  const response = createResponse();

  await handler({ body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake' } }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(calls, 2);

  calls = 0;
  const filteredHandler = createImageHandler({
    getApiKey: () => 'test-key',
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ artifacts: [{ finishReason: 'CONTENT_FILTERED' }] });
    },
  });
  const filteredResponse = createResponse();
  await filteredHandler({ body: { model: IMAGE_MODELS[0].id, prompt: 'Filtered prompt' } }, filteredResponse);

  assert.equal(filteredResponse.statusCode, 422);
  assert.match(filteredResponse.body.error, /filtered/i);
  assert.equal(calls, 1);
});

test('a timed-out image model falls back to another model within the total timeout', async () => {
  let calls = 0;
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    imageTimeoutMs: 1000,
    imageAttemptTimeoutMs: 10,
    fetchImpl: async (_url, options) => {
      calls += 1;
      if (calls === 1) {
        return new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        });
      }
      return Response.json({ artifacts: [{ base64: jpegImage, finishReason: 'SUCCESS' }] });
    },
  });
  const response = createResponse();

  await handler({
    body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake', quality: 'draft' },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(calls, 2);
  assert.equal(response.body.model, IMAGE_MODELS[2].id);
  assert.equal(response.body.image, jpegImage);
});

test('empty or malformed image bytes are not returned as successful output', async () => {
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    fetchImpl: async () => Response.json({ artifacts: [{ base64: 'not-an-image', finishReason: 'SUCCESS' }] }),
  });
  const response = createResponse();

  await handler({ body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake' } }, response);

  assert.equal(response.statusCode, 422);
  assert.match(response.body.error, /invalid image data/i);
});

test('image generation recognizes PNG bytes and rejects mismatched MIME declarations', async () => {
  const pngImage = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    Buffer.alloc(120),
  ]).toString('base64');
  let mismatchedMime = false;
  const handler = createImageHandler({
    getApiKey: () => 'test-key',
    fetchImpl: async () => Response.json({
      artifacts: [{ base64: `data:image/${mismatchedMime ? 'jpeg' : 'png'};base64,${pngImage}`, finishReason: 'SUCCESS' }],
    }),
  });
  const response = createResponse();

  await handler({ body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake' } }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.mimeType, 'image/png');
  assert.equal(response.body.image, pngImage);

  mismatchedMime = true;
  const mismatchedResponse = createResponse();
  await handler({ body: { model: IMAGE_MODELS[0].id, prompt: 'A quiet mountain lake' } }, mismatchedResponse);

  assert.equal(mismatchedResponse.statusCode, 422);
  assert.match(mismatchedResponse.body.error, /invalid image data/i);
});
