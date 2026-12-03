// Ember Apex GP — synthesized sound only, no audio files: an engine hum whose
// pitch follows speed, a skid hiss, countdown beeps and a finish fanfare.
// The AudioContext starts on the first user gesture; M mutes. In screenshot
// mode nothing ever starts, so shots stay silent and deterministic.
export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let noiseBuf = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      osc.frequency.value = 60;
      osc2.frequency.value = 90;
      osc.start();
      osc2.start();
      engine = { osc, osc2, filter };
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(bp);
      bp.connect(skidGain);
      skidGain.connect(ctx.destination);
      noise.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function beep(freq, when, dur, vol) {
    if (!ctx || muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime + when);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(ctx.currentTime + when);
    o.stop(ctx.currentTime + when + dur + 0.02);
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    /** Called every frame while racing: speed in px/s, drifting bool. */
    engine(speed, drifting) {
      if (!ctx || muted || !engine) return;
      const f = 55 + (speed / 620) * 190;
      engine.osc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
      engine.osc2.frequency.setTargetAtTime(f * 1.5 + 3, ctx.currentTime, 0.05);
      engine.filter.frequency.setTargetAtTime(500 + (speed / 620) * 1600, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.05 + (speed / 620) * 0.045, ctx.currentTime, 0.08);
      skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, ctx.currentTime, 0.05);
    },
    idle() {
      if (!ctx || !engineGain) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      if (skidGain) skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
    countdown(final) {
      ensure();
      beep(final ? 1320 : 880, 0, final ? 0.5 : 0.18, 0.22);
    },
    fanfare() {
      ensure();
      [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.13, 0.28, 0.2));
    },
  };
}
