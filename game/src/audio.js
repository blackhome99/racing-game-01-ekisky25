// Sound, synthesised and nothing else: an engine hum whose pitch follows the
// player's speed, a filtered noise for skids and grass, a beep for the lights
// and a short fanfare at the finish. No audio files, no network. Everything
// is guarded: if the browser has no AudioContext, the game stays silent.
export function createAudio() {
  let context = null;
  let engine = null;
  let engineGain = null;
  let skid = null;
  let skidGain = null;

  function ensure() {
    if (context) return true;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
      engine = context.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 60;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engine.start();
      const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      skid = context.createBufferSource();
      skid.buffer = buffer;
      skid.loop = true;
      const skidFilter = context.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1200;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      skid.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(context.destination);
      skid.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, when, dur) {
    if (!context) return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.12, context.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + when + dur);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(context.currentTime + when);
    osc.stop(context.currentTime + when + dur + 0.02);
  }

  return {
    /** Call from a user gesture (the start key or click) to unlock sound. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume();
    },
    /** Engine pitch by speed (0..1 of top speed), skid 0..1 while sliding. */
    engine(speed01, sliding) {
      if (!context) return;
      engine.frequency.value = 55 + speed01 * 165;
      engineGain.gain.value = 0.05 + speed01 * 0.05;
      skidGain.gain.value = sliding ? 0.09 : 0;
    },
    countdown() {
      beep(440, 0, 0.12);
      beep(440, 0.5, 0.12);
      beep(440, 1.0, 0.12);
      beep(880, 1.5, 0.4);
    },
    finish() {
      beep(523, 0, 0.15);
      beep(659, 0.15, 0.15);
      beep(784, 0.3, 0.15);
      beep(1047, 0.45, 0.4);
    },
  };
}
