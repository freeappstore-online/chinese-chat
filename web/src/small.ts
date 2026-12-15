import type { Translation } from './ai';
import { isMandarin } from './model';
import { SMALL_MODELS, type SmallInput, TRANSFORMERS_CACHE } from './model-worker';
import { onDevice } from './on-device';

/** The small translator, for a browser with no translator of its own (phones, Safari, Firefox). */
export const small = onDevice<SmallInput, string>({
  name: 'small-translator',
  spawn: () => new Worker(new URL('./small.worker.ts', import.meta.url), { type: 'module' }),
  kept: Object.values(SMALL_MODELS).map(({ model }) => ({
    cache: TRANSFORMERS_CACHE,
    complete: (url: string) => url.includes(model) && url.endsWith('decoder_model_merged_quantized.onnx'),
    ours: (url: string) => url.includes(model),
  })),
});

export async function translateSmall(text: string, signal?: AbortSignal): Promise<Translation> {
  return isMandarin(text)
    ? { zh: text, en: await small.run({ text, to: 'en' }, { signal }) }
    : { zh: await small.run({ text, to: 'zh' }, { signal }), en: text };
}
