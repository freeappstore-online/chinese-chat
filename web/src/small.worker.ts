import { pipeline, type TranslationPipeline } from '@huggingface/transformers';
import { serve, SMALL_MODELS, type SmallInput } from './model-worker';

let translators: Record<SmallInput['to'], TranslationPipeline>;

serve<SmallInput, string>({
  async load(onProgress) {
    // One after the other, each half of the progress: together they are more than a phone may hold at once.
    const start = async (to: SmallInput['to'], from: number) => pipeline('translation', SMALL_MODELS[to].model, {
      revision: SMALL_MODELS[to].revision,
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (info) => { if (info.status === 'progress_total') onProgress(from + info.progress / 2); },
    });
    translators = { zh: await start('zh', 0), en: await start('en', 50) };
  },
  async run({ text, to }) {
    // English to Chinese can write several kinds of Chinese, so it is told which.
    const [output] = (await translators[to](to === 'zh' ? `>>cmn_Hans<< ${text}` : text)) as { translation_text: string }[];
    const translated = output!.translation_text.trim();
    // It often puts quotes around a whole phrase that had none ("你好吗?").
    const quoted = /^["“](.*)["”]$/su.exec(translated);
    return quoted && !/^["“]/u.test(text.trim()) ? quoted[1]!.trim() : translated;
  },
});
