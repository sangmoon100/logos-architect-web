import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, unlink } from 'node:fs/promises';
import path = require('node:path');

export const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
export const REVISION = '2c4055b12046f11709e9df2c122e59ffbdc2f900';

// 리비전의 자산 크기와 SHA-256을 고정해 불완전하거나 변조된 캐시를 거부한다.
const assets = [
  { name: 'config.json', size: 673, sha256: '05b570bff786faa5c4604152aa16f19f77ed6dfc31e47dd0f3dd987078693ac7' },
  { name: 'tokenizer_config.json', size: 496, sha256: '3f5961b9ac86288cccdb97f32fb848d6187c78e1603958c53f3ea1f296b7d8a2' },
  { name: 'tokenizer.json', size: 17082913, sha256: 'b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441' },
  { name: 'onnx/model_quantized.onnx', size: 118308126, sha256: '66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc' },
];

function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

async function validAsset(filename: string, size: number, expectedHash: string): Promise<boolean> {
  const hash = createHash('sha256');
  let bytes = 0;
  try {
    for await (const chunk of createReadStream(filename)) {
      const buffer: Buffer = chunk;
      bytes += buffer.length;
      if (bytes > size) return false;
      hash.update(buffer);
    }
  } catch (error: unknown) {
    if (isMissingFile(error)) return false;
    throw error;
  }
  return bytes === size && hash.digest('hex') === expectedHash;
}

async function downloadAsset(directory: string, asset: typeof assets[number]): Promise<void> {
  const filename = path.join(directory, ...asset.name.split('/'));
  await mkdir(path.dirname(filename), { recursive: true });
  if (await validAsset(filename, asset.size, asset.sha256)) return;

  // 검증이 끝나기 전에는 기존 캐시를 덮어쓰지 않는다.
  const temporary = `${filename}.${randomUUID()}.tmp`;
  const file = await open(temporary, 'wx', 0o600);
  try {
    const response = await fetch(`https://huggingface.co/${MODEL}/resolve/${REVISION}/${asset.name}`, {
      signal: AbortSignal.timeout(600_000),
    });
    if (!response.ok || !response.body || !response.url.startsWith('https://')) {
      throw new Error(`모델 자산 다운로드 실패: ${asset.name} (HTTP ${response.status})`);
    }
    let bytes = 0;
    const hash = createHash('sha256');
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > asset.size) throw new Error(`모델 자산 크기 오류: ${asset.name}`);
      hash.update(chunk);
      await file.writeFile(chunk);
    }
    if (bytes !== asset.size || hash.digest('hex') !== asset.sha256) {
      throw new Error(`모델 자산 무결성 검증 실패: ${asset.name}`);
    }
    await file.close();
    await rename(temporary, filename);
  } finally {
    await file.close();
    await unlink(temporary).catch((error: unknown) => {
      if (!isMissingFile(error)) throw error;
    });
  }
}

/** 캐시를 검증하고 필요한 자산을 다운로드한 뒤 로컬 모델 경로를 반환한다. */
export async function prepareModelAssets(cacheDirectory: string): Promise<string> {
  const directory = path.join(cacheDirectory, ...MODEL.split('/'), REVISION);
  for (const asset of assets) await downloadAsset(directory, asset);
  return directory;
}
