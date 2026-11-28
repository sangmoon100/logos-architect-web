jest.mock('./embeddingModel', () => ({ embedTexts: jest.fn() }));
jest.mock('./wordRepository', () => ({ listTags: jest.fn() }));

const { embedTexts } = require('./embeddingModel');
const { listTags } = require('./wordRepository');
const { searchTags } = require('./tagSemanticSearch');

describe('semantic tag search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    embedTexts.mockImplementation(async (texts) => texts.map((text) => {
      if (text === 'mystery' || text === '신비') return Float32Array.from([1, 0]);
      return Float32Array.from([0, 1]);
    }));
  });

  it('ranks normalized tag vectors and reuses them until tags change', async () => {
    listTags.mockResolvedValueOnce(['#신비', '#광기'])
      .mockResolvedValueOnce(['#신비', '#광기'])
      .mockResolvedValueOnce(['#신비', '#새태그']);
    await expect(searchTags('mystery', 1)).resolves.toEqual([{ tag: '#신비', score: 1 }]);
    await expect(searchTags('mystery', 2)).resolves.toEqual([
      { tag: '#신비', score: 1 }, { tag: '#광기', score: 0 },
    ]);
    await searchTags('mystery', 2);
    expect(embedTexts.mock.calls).toEqual([
      [['신비', '광기']], [['mystery']], [['mystery']], [['새태그']], [['mystery']],
    ]);
  });

  it('returns an empty result for an empty tag collection', async () => {
    listTags.mockResolvedValue([]);
    await expect(searchTags('mystery', 10)).resolves.toEqual([]);
    expect(embedTexts).not.toHaveBeenCalled();
  });

  it('propagates errors and allows subsequent searches', async () => {
    listTags.mockRejectedValueOnce(new Error('database failure')).mockResolvedValueOnce(['#신비']);
    await expect(searchTags('mystery', 10)).rejects.toThrow('database failure');
    await expect(searchTags('mystery', 10)).resolves.toEqual([{ tag: '#신비', score: 1 }]);
  });

  it('serializes searches and rejects requests exceeding the queue limit', async () => {
    let release;
    listTags.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockResolvedValue([]);
    const searches = Array.from({ length: 8 }, () => searchTags('mystery', 10));
    await expect(searchTags('mystery', 10)).rejects.toMatchObject({ statusCode: 503, code: 'EMBEDDING_BUSY' });
    await Promise.resolve();
    expect(listTags).toHaveBeenCalledTimes(1);
    release([]);
    await expect(Promise.all(searches)).resolves.toEqual(Array.from({ length: 8 }, () => []));
  });
});
