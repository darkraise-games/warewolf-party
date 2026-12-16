// This processor has a silent output. Average input samples over each
// 16 kHz interval and send only complete 50 ms frames to the page.
class PartyMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(800);
    this.index = this.phase = this.count = this.sum = 0;
  }

  process(inputs) {
    const mono = inputs[0][0];
    if (!mono) return true;
    for (const sample of mono) {
      this.sum += sample;
      this.count++;
      this.phase += 16000;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      this.frame[this.index++] = Math.max(-32767, Math.min(32767, (this.sum * 32767) / this.count));
      this.sum = this.count = 0;
      if (this.index === 800) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
        this.frame = new Int16Array(800);
        this.index = 0;
      }
    }
    return true;
  }
}
registerProcessor('party-mic', PartyMic);
