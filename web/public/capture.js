// Runs on the audio thread: hands the microphone's samples to the page 50 ms at a time.
registerProcessor('capture', class extends AudioWorkletProcessor {
  block = new Float32Array(800);
  filled = 0;
  process([[input]]) {
    if (!input) return true;
    for (const sample of input) {
      this.block[this.filled++] = sample;
      if (this.filled === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(800);
        this.filled = 0;
      }
    }
    return true;
  }
});
