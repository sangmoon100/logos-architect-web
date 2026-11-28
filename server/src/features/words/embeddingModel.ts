import path = require('node:path');
import type { FeatureExtractionPipeline } from '@huggingface/transformers' with { 'resolution-mode': 'import' };
import { prepareModelAssets } from './modelAssets';

const DIMENSIONS = 384;

let extractor: FeatureExtractionPipeline | undefined;
let initialization: Promise<void> | undefined;

/** 검증된 모델을 CPU 메모리에 한 번 로드하고, 동시 초기화 요청은 같은 Promise를 공유한다. */
export function initializeEmbeddingModel(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      const { env, pipeline } = await import('@huggingface/transformers');
      const cacheDirectory = process.env.EMBEDDING_CACHE_DIR
        ? path.resolve(process.env.EMBEDDING_CACHE_DIR)
        : path.resolve(__dirname, '../../../.cache/transformers');
      const modelDirectory = await prepareModelAssets(cacheDirectory);
      // 자산 준비 이후 모델 로딩과 추론은 로컬 파일만 사용한다.
      env.allowRemoteModels = false;
      const loaded = await pipeline('feature-extraction', modelDirectory, {
        local_files_only: true,
        dtype: 'q8',
        device: 'cpu',
      });
      extractor = loaded;
    })();
  }
  return initialization;
}

/** 입력 문자열을 정규화된 384차원 벡터로 변환한다. 모델 초기화가 선행되어야 한다. */
export async function embedTexts(texts: string[]): Promise<Float32Array[]> {
  if (!extractor) {
    throw new Error('임베딩 모델이 초기화되지 않았습니다');
  }
  if (texts.length === 0) {
    return [];
  }

  // 평균 풀링과 정규화는 벡터 내적으로 코사인 유사도를 계산하기 위한 조건이다.
  const output = await extractor(texts, { pooling: 'mean', normalize: true });
  try {
    if (
      output.dims.length !== 2 ||
      output.dims[0] !== texts.length ||
      output.dims[1] !== DIMENSIONS ||
      !(output.data instanceof Float32Array)
    ) {
      throw new Error('임베딩 모델의 출력 차원이 올바르지 않습니다');
    }
    // 텐서 해제 후에도 벡터를 사용할 수 있도록 각 행을 복사한다.
    const data = output.data;
    const vectors = texts.map((_, index) =>
      data.slice(index * DIMENSIONS, (index + 1) * DIMENSIONS),
    );
    if (vectors.some((vector) => vector.some((value) => !Number.isFinite(value)))) {
      throw new Error('임베딩 모델의 출력에 유효하지 않은 값이 있습니다');
    }
    return vectors;
  } finally {
    output.dispose();
  }
}
