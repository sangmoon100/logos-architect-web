jest.mock('../../utils/mongoConnection', () => ({ getCollection: jest.fn() }));

const { getCollection } = require('../../utils/mongoConnection');
const { searchWordsByTag } = require('./atlasTagSearch');

describe('Atlas tag text search', () => {
  let collection;
  const record = {
    word_en: 'Mystery', word_ko: '신비', pronunciation: '미스터리',
    part_of_speech: 'noun', tags: ['#신비'], score: 1.2,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    collection = {
      listSearchIndexes: jest.fn(() => ({
        toArray: jest.fn().mockResolvedValue([{ type: 'search', queryable: true }]),
      })),
      aggregate: jest.fn(() => ({ toArray: jest.fn().mockResolvedValue([record]) })),
    };
    getCollection.mockResolvedValue(collection);
  });

  it('queries the approved index with text and fuzzy options', async () => {
    await expect(searchWordsByTag('신비', 5)).resolves.toEqual([record]);
    expect(getCollection).toHaveBeenCalledWith('words');
    expect(collection.listSearchIndexes).toHaveBeenCalledWith('tags_text_search');
    expect(collection.aggregate).toHaveBeenCalledWith([
      { $search: { index: 'tags_text_search', text: { path: 'tags', query: '신비', fuzzy: { maxEdits: 1 } } } },
      { $limit: 5 },
      { $project: {
        _id: 0, word_en: 1, word_ko: 1, pronunciation: 1,
        part_of_speech: 1, tags: 1, score: { $meta: 'searchScore' },
      } },
    ]);
  });

  it('reports missing database and non-queryable index', async () => {
    getCollection.mockResolvedValueOnce(null);
    await expect(searchWordsByTag('신비', 5)).rejects.toMatchObject({ statusCode: 503, code: 'DATABASE_UNAVAILABLE' });
    collection.listSearchIndexes.mockReturnValueOnce({ toArray: async () => [] });
    await expect(searchWordsByTag('신비', 5)).rejects.toMatchObject({ statusCode: 503, code: 'SEARCH_UNAVAILABLE' });
    collection.listSearchIndexes.mockReturnValueOnce({ toArray: async () => [{ type: 'search', queryable: false }] });
    await expect(searchWordsByTag('신비', 5)).rejects.toMatchObject({ statusCode: 503, code: 'SEARCH_UNAVAILABLE' });
    expect(collection.aggregate).not.toHaveBeenCalled();
  });

  it('does not hide malformed results or database errors', async () => {
    collection.aggregate.mockReturnValueOnce({ toArray: async () => [{ ...record, score: NaN }] });
    await expect(searchWordsByTag('신비', 5)).rejects.toThrow('유효하지 않은 문서');
    collection.aggregate.mockReturnValueOnce({ toArray: async () => { throw new Error('search failed'); } });
    await expect(searchWordsByTag('신비', 5)).rejects.toThrow('search failed');
  });
});
