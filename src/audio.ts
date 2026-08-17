type Tone = {
  frequency: number;
  duration: number;
  type: OscillatorType;
  gain: number;
};

const TONES: Record<"paddle" | "bounce" | "score", Tone> = {
  paddle: { frequency: 420, duration: 0.06, type: "square", gain: 0.035 },
  bounce: { frequency: 260, duration: 0.04, type: "triangle", gain: 0.03 },
  score: { frequency: 180, duration: 0.22, type: "sawtooth", gain: 0.05 },
};

export class AudioEngine {
  private context: AudioContext | null = null;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) return;
    const AudioCtor = window.AudioContext ?? (window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    this.context = this.context ?? new AudioCtor();
    void this.context.resume().catch(() => undefined);
    this.unlocked = true;
  }

  play(event: keyof typeof TONES, muted: boolean): void {
    if (muted) return;
    if (!this.context) return;
    const tone = TONES[event];
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(tone.gain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.duration);
    osc.connect(gain);
    gain.connect(this.context.destination);
    osc.start(now);
    osc.stop(now + tone.duration + 0.02);
  }
}
