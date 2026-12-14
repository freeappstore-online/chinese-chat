import { InterruptableStoppingCriteria, pipeline, type TextGenerationPipeline } from '@huggingface/transformers';
import { graphics, serve } from './model-worker';

// Tencent Hy-MT3-1.8B (Apache-2.0), converted for the browser. Pinned: the files are kept by the
// browser under this revision, so changing it downloads about 1.1 GB again.
const MODEL = 'jiangzhuo9357/Hy-MT3-1.8B-ONNX';
const REVISION = '5bc389db67150da9941357d756d684b56cb1b53e';

const stopper = new InterruptableStoppingCriteria();
let generator: TextGenerationPipeline;

serve<string, string>({
  async load(onProgress) {
    const { features } = await graphics();
    generator = await pipeline('text-generation', MODEL, {
      revision: REVISION,
      device: 'webgpu',
      dtype: features.has('shader-f16') ? 'q4f16' : 'q4',
      progress_callback: (info) => { if (info.status === 'progress_total') onProgress(info.progress); },
    });
  },
  async run(prompt, signal) {
    stopper.reset();
    signal.addEventListener('abort', () => stopper.interrupt());
    const output = await generator([{ role: 'user', content: prompt }], { max_new_tokens: 512, do_sample: false, stopping_criteria: stopper });
    return (output as unknown as { generated_text: { content: string }[] }[])[0]!.generated_text.at(-1)!.content.trim();
  },
});
