export function createAudio() {
  let ctx = null;
  let muted = false;
  let windGain;
  let thrustGain;
  let thrustFilter;
  const master = { gain: null };

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master.gain = ctx.createGain();
    master.gain.gain.value = 0.45;
    master.gain.connect(ctx.destination);

    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master.gain);
    wind.start();

    const thrust = ctx.createBufferSource();
    thrust.buffer = buffer;
    thrust.loop = true;
    thrustFilter = ctx.createBiquadFilter();
    thrustFilter.type = 'lowpass';
    thrustFilter.frequency.value = 240;
    thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;
    thrust.connect(thrustFilter);
    thrustFilter.connect(thrustGain);
    thrustGain.connect(master.gain);
    thrust.start();
    return ctx;
  }

  function tone(freq, dur, type, gainValue, slide) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, ctx.currentTime + dur);
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(master.gain);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  return {
    unlock() {
      const audio = ensure();
      if (audio && audio.state === 'suspended') audio.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master.gain) master.gain.gain.value = muted ? 0 : 0.45;
      return muted;
    },
    get muted() {
      return muted;
    },
    update(input, speed) {
      if (!ctx || muted || !thrustGain) return;
      const thrust = Math.max(input.rear || 0, input.lift || 0, input.left || 0, input.right || 0, (input.brake || 0) * 0.6);
      const now = ctx.currentTime;
      thrustGain.gain.setTargetAtTime(thrust * 0.18, now, 0.05);
      thrustFilter.frequency.setTargetAtTime(180 + thrust * 420 + speed * 4, now, 0.08);
      windGain.gain.setTargetAtTime(Math.min(0.12, speed * 0.0022), now, 0.1);
    },
    hoop() {
      tone(660, 0.12, 'sine', 0.08, 990);
    },
    finish() {
      tone(523, 0.18, 'triangle', 0.07);
      setTimeout(() => tone(659, 0.18, 'triangle', 0.07), 90);
      setTimeout(() => tone(784, 0.28, 'triangle', 0.08), 180);
    },
    crash() {
      if (!ctx || muted) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.28);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.32);
      osc.connect(gain);
      gain.connect(master.gain);
      osc.start();
      osc.stop(ctx.currentTime + 0.34);
    },
    click() {
      tone(520, 0.04, 'square', 0.03, 320);
    },
  };
}
