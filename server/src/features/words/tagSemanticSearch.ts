import HttpError = require('../../errors/HttpError');
import { embedTexts } from './embeddingModel';
import { listTags } from './wordRepository';

const BATCH_SIZE = 16;
const MAX_PENDING_SEARCHES = 8;
const vectors = new Map<string, Float32Array>();
// 모델 추론과 태그 캐시 갱신을 직렬화해 동시 요청의 자원 사용을 제한한다.
let queue: Promise<void> = Promise.resolve();
let pendingSearches = 0;

export interface SemanticTagResult {
  tag: string;
  score: number;
}

/** 현재 사전 태그를 쿼리와 비교해 유사도 순으로 최대 limit개 반환한다. */
export async function searchTags(query: string, limit: number): Promise<SemanticTagResult[]> {
  if (pendingSearches >= MAX_PENDING_SEARCHES) {
    throw new HttpError(503, 'EMBEDDING_BUSY', '태그 검색이 혼잡합니다. 잠시 후 다시 시도해 주세요');
  }
  pendingSearches++;
  const search = queue.then(async () => {
    const tags = await listTags();
    const currentTags = new Set(tags);
    // 사전에서 삭제된 태그는 캐시에서 제거하고 새 태그만 다시 임베딩한다.
    for (const tag of vectors.keys()) {
      if (!currentTags.has(tag)) {
        vectors.delete(tag);
      }
    }

    const missing = tags.filter((tag) => !vectors.has(tag));
    for (let offset = 0; offset < missing.length; offset += BATCH_SIZE) {
      const batch = missing.slice(offset, offset + BATCH_SIZE);
      // 표시용 #은 의미 비교에서 제외하되 결과에는 원본 태그를 유지한다.
      const embeddings = await embedTexts(batch.map((tag) => tag.replace(/^#+/, '').trim() || tag));
      batch.forEach((tag, index) => vectors.set(tag, embeddings[index]));
    }

    if (tags.length === 0) {
      return [];
    }
    const [queryVector] = await embedTexts([query.replace(/^#+/, '').trim() || query]);
    return tags.map((tag) => {
      const vector = vectors.get(tag);
      if (!vector || vector.length !== queryVector.length) {
        throw new Error('태그 임베딩 차원이 일치하지 않습니다');
      }
      // 양쪽 벡터가 정규화되어 내적이 코사인 유사도와 같다.
      let score = 0;
      for (let index = 0; index < vector.length; index++) {
        score += vector[index] * queryVector[index];
      }
      return { tag, score: Math.max(-1, Math.min(1, score)) };
    }).sort((left, right) => right.score - left.score || left.tag.localeCompare(right.tag))
      .slice(0, limit);
  });
  // 개별 검색의 실패가 이후 요청의 대기열까지 중단시키지 않도록 한다.
  queue = search.then(() => undefined, () => undefined);
  try {
    return await search;
  } finally {
    pendingSearches--;
  }
}
