/* global AudioWorkletProcessor, sampleRate, registerProcessor */
class SalmaCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(Math.round(sampleRate / 50));
    this.offset = 0;
    this.energy = 0;
    this.port.onmessage = ({ data }) => {
      if (data === "flush") {
        if (this.offset > 0) this.emit();
        this.port.postMessage({ finished: true });
      }
    };
  }

  emit() {
    const rms = Math.sqrt(this.energy / this.offset);
    this.port.postMessage({ frame: this.frame, rms }, [this.frame.buffer]);
    this.frame = new Float32Array(Math.round(sampleRate / 50));
    this.offset = 0;
    this.energy = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (const sample of input) {
      this.frame[this.offset++] = sample;
      this.energy += sample * sample;
      if (this.offset === this.frame.length) this.emit();
    }
    return true;
  }
}

registerProcessor("salma-capture", SalmaCapture);
