// Frames are 20 ms. Keep a little context at either edge without sending long silences.
const PRE_ROLL = 8;
const END_PAUSE = 22;
const TAIL = 5;
const MIN_VOICE = 8;
const DRAFT_INTERVAL = 75;
const MAX_FRAMES = 350;

export class SpeechSegments {
  constructor(onChunk) {
    this.onChunk = onChunk;
    this.lead = [];
    this.frames = [];
    this.id = 0;
    this.voice = 0;
    this.quiet = 0;
    this.lastDraftAt = 0;
    this.noise = 0.002;
  }

  push(frame, rms) {
    const voiced = rms >= Math.max(0.006, this.noise * 3);
    if (!this.frames.length && !voiced) {
      this.noise = this.noise * 0.97 + rms * 0.03;
      this.lead.push(frame);
      if (this.lead.length > PRE_ROLL) this.lead.shift();
      return;
    }
    if (!this.frames.length) {
      this.frames = this.lead;
      this.lead = [];
    }

    this.frames.push(frame);
    this.voice += Number(voiced);
    this.quiet = voiced ? 0 : this.quiet + 1;
    if (this.quiet >= END_PAUSE || this.frames.length >= MAX_FRAMES) {
      this.finish();
    } else if (voiced && this.voice >= MIN_VOICE && this.frames.length - this.lastDraftAt >= DRAFT_INTERVAL) {
      this.lastDraftAt = this.frames.length;
      this.emit(false);
    }
  }

  emit(final) {
    const frames = this.frames.slice(0, this.frames.length - Math.max(0, this.quiet - TAIL));
    const samples = new Float32Array(frames.length * frames[0].length);
    frames.forEach((frame, index) => samples.set(frame, index * frame.length));
    this.onChunk({ id: this.id, final, samples });
  }

  finish() {
    if (this.voice >= MIN_VOICE) {
      this.emit(true);
      this.id++;
    }
    this.lead = this.frames.slice(-Math.min(this.quiet, PRE_ROLL));
    if (!this.quiet) this.lead = [];
    this.frames = [];
    this.voice = 0;
    this.quiet = 0;
    this.lastDraftAt = 0;
  }
}
