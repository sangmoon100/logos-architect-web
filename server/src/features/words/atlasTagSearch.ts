import type { Document } from 'mongodb';
import HttpError = require('../../errors/HttpError');
import { getCollection } from '../../utils/mongoConnection';

const INDEX_NAME = 'tags_text_search';

interface TagWordSearchResult {
  word_en: string;
  word_ko: string;
  pronunciation: string;
  part_of_speech: 'noun' | 'adjective';
  tags: string[];
  score: number;
}

/**
 * 태그 텍스트와 퍼지 검색으로 일치하는 단어 및 Atlas Search 점수를 반환한다.
 */
export async function searchWordsByTag(query: string, limit: number): Promise<TagWordSearchResult[]> {
  const collection = await getCollection('words');
  if (!collection) {
    throw new HttpError(503, 'DATABASE_UNAVAILABLE', '데이터베이스를 일시적으로 사용할 수 없습니다');
  }

  // 인덱스 생성 직후에는 아직 검색할 수 없으므로, 준비 상태를 확인해 빈 결과로 오인되지 않게 한다.
  const [index] = await collection.listSearchIndexes(INDEX_NAME).toArray();
  if (!index || Reflect.get(index, 'type') !== 'search' || Reflect.get(index, 'queryable') !== true) {
    throw new HttpError(503, 'SEARCH_UNAVAILABLE', '태그 검색 인덱스를 사용할 수 없습니다');
  }

  const documents = await collection.aggregate<Document>([
    // $search는 파이프라인 첫 단계여야 하며, 단어가 아닌 태그 텍스트를 검색한다.
    {
      $search: {
        index: INDEX_NAME,
        // 한 글자 편집 거리까지 허용해 간단한 오타를 보완한다. 의미 유사도 검색은 아니다.
        text: { path: 'tags', query, fuzzy: { maxEdits: 1 } },
      },
    },
    { $limit: limit },
    {
      $project: {
        _id: 0,
        word_en: 1,
        word_ko: 1,
        pronunciation: 1,
        part_of_speech: 1,
        tags: 1,
        // Atlas의 관련성 점수이며 코사인 유사도 점수와는 의미가 다르다.
        score: { $meta: 'searchScore' },
      },
    },
  ]).toArray();

  // 데이터베이스 결과를 API 반환 타입으로 사용하기 전에 필수 필드와 점수를 검증한다.
  return documents.map((document) => {
    if (
      typeof document.word_en !== 'string' || !document.word_en.trim() ||
      typeof document.word_ko !== 'string' || !document.word_ko.trim() ||
      typeof document.pronunciation !== 'string' || !document.pronunciation.trim() ||
      (document.part_of_speech !== 'noun' && document.part_of_speech !== 'adjective') ||
      !Array.isArray(document.tags) ||
      !document.tags.every((tag: unknown) => typeof tag === 'string') ||
      typeof document.score !== 'number' || !Number.isFinite(document.score)
    ) {
      throw new Error('태그 검색 결과에 유효하지 않은 문서가 있습니다');
    }
    return {
      word_en: document.word_en,
      word_ko: document.word_ko,
      pronunciation: document.pronunciation,
      part_of_speech: document.part_of_speech,
      tags: document.tags,
      score: document.score,
    };
  });
}
