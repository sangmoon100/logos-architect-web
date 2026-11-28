const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { MODEL, REVISION, prepareModelAssets } = require('./modelAssets');

describe('model asset cache', () => {
  let directory;
  const originalFetch = global.fetch;

  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'logos-model-test-'));
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    await fs.rm(directory, { recursive: true, force: true });
  });

  it('rejects invalid downloads without publishing a partial cache file', async () => {
    global.fetch = jest.fn(async () => {
      const response = new Response('invalid', { status: 200 });
      Object.defineProperty(response, 'url', { value: 'https://huggingface.co/model' });
      return response;
    });
    await expect(prepareModelAssets(directory)).rejects.toThrow('무결성 검증 실패');
    const modelDirectory = path.join(directory, ...MODEL.split('/'), REVISION);
    expect(await fs.readdir(modelDirectory)).toEqual([]);
  });

  it('preserves an existing corrupt file when a replacement download fails', async () => {
    const modelDirectory = path.join(directory, ...MODEL.split('/'), REVISION);
    await fs.mkdir(modelDirectory, { recursive: true });
    await fs.writeFile(path.join(modelDirectory, 'config.json'), 'old');
    global.fetch = jest.fn(async () => new Response(null, { status: 503 }));
    await expect(prepareModelAssets(directory)).rejects.toThrow('HTTP 503');
    expect(await fs.readFile(path.join(modelDirectory, 'config.json'), 'utf8')).toBe('old');
    expect(await fs.readdir(modelDirectory)).toEqual(['config.json']);
  });
});
