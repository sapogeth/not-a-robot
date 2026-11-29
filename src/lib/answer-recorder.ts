// Captures the subject's microphone in parallel with the Speko voice session
// and cuts one WAV clip per answer: everything said between the officer
// finishing a line and starting the next one. Clips are trimmed of silence,
// resampled to 16 kHz mono PCM s16le (what Speko's audio evaluator takes).

const TARGET_RATE = 16000;
const FRAME_MS = 20;
const PREROLL_S = 0.6;
const MAX_CLIP_S = 25;

export type AnswerClip = { wav: Blob; seconds: number; voicedSeconds: number };

export class AnswerRecorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private preroll: Float32Array[] = [];
  private prerollSamples = 0;
  private chunks: Float32Array[] = [];
  private chunkSamples = 0;
  private recording = false;
  private lastFrameAt = 0;
  onLevel: ((rms: number) => void) | null = null;

  /** Create the AudioContext synchronously inside the click handler (iOS needs the gesture). */
  prime() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
    }
    void this.ctx.resume().catch(() => undefined);
  }

  get sampleRate() {
    return this.ctx?.sampleRate ?? 48000;
  }

  /** True when the mic delivered frames in the last few seconds. */
  get healthy() {
    return Date.now() - this.lastFrameAt < 3000;
  }

  async start(): Promise<void> {
    this.prime();
    const ctx = this.ctx!;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    this.source = ctx.createMediaStreamSource(this.stream);
    // A muted sink keeps the graph pulling frames without playing the mic back.
    this.sink = ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(ctx.destination);

    const onFrame = (frame: Float32Array) => this.push(frame);
    if (ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule("/pcm-capture-worklet.js");
        const node = new AudioWorkletNode(ctx, "pcm-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
        node.port.onmessage = (e: MessageEvent<Float32Array>) => onFrame(e.data);
        this.source.connect(node);
        node.connect(this.sink);
        this.node = node;
        return;
      } catch {
        // fall through to ScriptProcessor
      }
    }
    const sp = ctx.createScriptProcessor(4096, 1, 1);
    sp.onaudioprocess = (e) => onFrame(new Float32Array(e.inputBuffer.getChannelData(0)));
    this.source.connect(sp);
    sp.connect(this.sink);
    this.node = sp;
  }

  private push(frame: Float32Array) {
    this.lastFrameAt = Date.now();
    if (this.onLevel) {
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
      this.onLevel(Math.sqrt(sum / frame.length));
    }
    if (this.recording) {
      this.chunks.push(frame);
      this.chunkSamples += frame.length;
      const max = MAX_CLIP_S * this.sampleRate;
      while (this.chunkSamples > max && this.chunks.length > 1) {
        this.chunkSamples -= this.chunks.shift()!.length;
      }
    } else {
      this.preroll.push(frame);
      this.prerollSamples += frame.length;
      const max = PREROLL_S * this.sampleRate;
      while (this.prerollSamples > max && this.preroll.length > 1) {
        this.prerollSamples -= this.preroll.shift()!.length;
      }
    }
  }

  /** Officer stopped talking: start collecting the answer (with a little pre-roll). */
  begin() {
    if (this.recording) return;
    this.chunks = [...this.preroll];
    this.chunkSamples = this.prerollSamples;
    this.preroll = [];
    this.prerollSamples = 0;
    this.recording = true;
  }

  /** Officer started talking: close the clip. Returns null when nobody really spoke. */
  finish(minVoicedSeconds = 0.6): AnswerClip | null {
    if (!this.recording) return null;
    this.recording = false;
    const samples = concat(this.chunks, this.chunkSamples);
    this.chunks = [];
    this.chunkSamples = 0;
    const trimmed = trimSilence(samples, this.sampleRate);
    if (!trimmed || trimmed.voicedSeconds < minVoicedSeconds) return null;
    const pcm = resample(trimmed.samples, this.sampleRate, TARGET_RATE);
    return { wav: encodeWav(pcm, TARGET_RATE), seconds: pcm.length / TARGET_RATE, voicedSeconds: trimmed.voicedSeconds };
  }

  async stop() {
    this.recording = false;
    try {
      this.node?.disconnect();
      this.source?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* already torn down */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx && this.ctx.state !== "closed") await this.ctx.close().catch(() => undefined);
    this.ctx = null;
  }
}

function concat(chunks: Float32Array[], total: number): Float32Array {
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function trimSilence(samples: Float32Array, rate: number) {
  const frame = Math.max(1, Math.round((rate * FRAME_MS) / 1000));
  const frames = Math.floor(samples.length / frame);
  if (frames < 5) return null;
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const start = f * frame;
    for (let i = start; i < start + frame; i++) sum += samples[i] * samples[i];
    rms[f] = Math.sqrt(sum / frame);
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] || 0;
  const threshold = Math.max(0.01, floor * 2.5);
  let first = -1;
  let last = -1;
  let voiced = 0;
  for (let f = 0; f < frames; f++) {
    if (rms[f] > threshold) {
      voiced++;
      if (first < 0) first = f;
      last = f;
    }
  }
  if (first < 0) return null;
  const pad = Math.round(300 / FRAME_MS);
  const s = Math.max(0, (first - pad) * frame);
  const e = Math.min(samples.length, (last + pad + 1) * frame);
  return { samples: samples.subarray(s, e), voicedSeconds: (voiced * FRAME_MS) / 1000 };
}

function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  const ratio = from / to;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    // Box-filter average over the source window: cheap anti-aliasing for speech.
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = end > start ? sum / (end - start) : input[start] ?? 0;
  }
  return out;
}

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}
