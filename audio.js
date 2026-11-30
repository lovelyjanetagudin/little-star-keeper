// Cozy Web Audio API night-sky lullaby synthesizer (zero external audio dependencies)

const MUTE_STORAGE_KEY = "lsk-music-muted";

// F major pentatonic / lullaby frequencies (Hz)
const MELODY_BARS = [
  // Bar 1 (Fmaj7 feel)
  [349.23, 440.0, 523.25, 659.25],
  // Bar 2 (Dm9 feel)
  [587.33, 523.25, 440.0, 392.0],
  // Bar 3 (Bbmaj7 feel)
  [349.23, 440.0, 587.33, 523.25],
  // Bar 4 (C6/9 resolve)
  [440.0, 392.0, 349.23, null],
  // Bar 5
  [523.25, 587.33, 698.46, 659.25],
  // Bar 6
  [587.33, 523.25, 440.0, 523.25],
  // Bar 7
  [392.0, 440.0, 523.25, 440.0],
  // Bar 8
  [392.0, 349.23, null, null]
];

const CHORD_PADS = [
  [174.61, 261.63, 329.63], // Fmaj7
  [146.83, 220.0, 261.63],  // Dm7
  [116.54, 174.61, 220.0],  // Bbmaj7
  [130.81, 196.0, 220.0],   // C6
  [174.61, 261.63, 329.63], // Fmaj7
  [146.83, 220.0, 293.66],  // Dm
  [116.54, 174.61, 261.63], // Bbadd9
  [130.81, 196.0, 261.63]   // Csus4 -> C
];

const CATCH_SCALE = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0];

let audioCtx = null;
let masterGain = null;
let musicBus = null;
let schedulerId = null;
let isPlaying = false;
let stepIndex = 0;
let nextStepTime = 0;
let muted = readMutePreference();

const STEP_DURATION = 0.72; // Calm ~83ms/eighth -> ~0.72s per gentle beat
const TARGET_VOLUME = 0.36;

function readMutePreference() {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function saveMutePreference(value) {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage errors
  }
}

function ensureAudioGraph() {
  if (audioCtx) return audioCtx;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  audioCtx = new AudioContextClass();

  masterGain = audioCtx.createGain();
  masterGain.gain.value = muted ? 0 : TARGET_VOLUME;
  masterGain.connect(audioCtx.destination);

  const warmFilter = audioCtx.createBiquadFilter();
  warmFilter.type = "lowpass";
  warmFilter.frequency.value = 1450;
  warmFilter.Q.value = 0.4;
  warmFilter.connect(masterGain);

  // Gentle dreamy delay/echo
  const delay = audioCtx.createDelay(1.0);
  delay.delayTime.value = 0.42;

  const echoFilter = audioCtx.createBiquadFilter();
  echoFilter.type = "lowpass";
  echoFilter.frequency.value = 950;

  const feedback = audioCtx.createGain();
  feedback.gain.value = 0.25;

  const echoMix = audioCtx.createGain();
  echoMix.gain.value = 0.28;

  musicBus = audioCtx.createGain();
  musicBus.gain.value = 1;
  musicBus.connect(warmFilter);
  musicBus.connect(delay);

  delay.connect(echoFilter);
  echoFilter.connect(feedback);
  feedback.connect(delay);
  echoFilter.connect(echoMix);
  echoMix.connect(warmFilter);

  return audioCtx;
}

function scheduleBellNote(freq, time, duration = 1.6, peak = 0.14) {
  if (!audioCtx || !musicBus || !freq) return;

  const osc = audioCtx.createOscillator();
  const overtone = audioCtx.createOscillator();
  const noteGain = audioCtx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);

  overtone.type = "triangle";
  overtone.frequency.setValueAtTime(freq * 2, time);

  const overtoneGain = audioCtx.createGain();
  overtoneGain.gain.setValueAtTime(0.06, time);
  overtoneGain.gain.exponentialRampToValueAtTime(0.001, time + 0.45);

  noteGain.gain.setValueAtTime(0.0001, time);
  noteGain.gain.linearRampToValueAtTime(peak, time + 0.045);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(noteGain);
  overtone.connect(overtoneGain);
  overtoneGain.connect(noteGain);
  noteGain.connect(musicBus);

  osc.start(time);
  overtone.start(time);
  osc.stop(time + duration + 0.05);
  overtone.stop(time + duration + 0.05);
}

function schedulePadChord(notes, time, duration = STEP_DURATION * 4) {
  if (!audioCtx || !musicBus || !notes) return;

  notes.forEach((freq) => {
    const osc = audioCtx.createOscillator();
    const padGain = audioCtx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, time);

    padGain.gain.setValueAtTime(0.0001, time);
    padGain.gain.linearRampToValueAtTime(0.045, time + 0.65);
    padGain.gain.setValueAtTime(0.045, time + duration - 0.8);
    padGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);

    osc.connect(padGain);
    padGain.connect(musicBus);

    osc.start(time);
    osc.stop(time + duration + 0.3);
  });
}

function scheduleLookahead() {
  if (!isPlaying || !audioCtx) return;

  const lookaheadEnd = audioCtx.currentTime + 0.45;
  while (nextStepTime < lookaheadEnd) {
    const totalSteps = MELODY_BARS.length * 4;
    const normalizedStep = stepIndex % totalSteps;
    const bar = Math.floor(normalizedStep / 4);
    const beat = normalizedStep % 4;

    if (beat === 0) {
      schedulePadChord(CHORD_PADS[bar], nextStepTime);
    }

    const noteFreq = MELODY_BARS[bar][beat];
    if (noteFreq) {
      scheduleBellNote(noteFreq, nextStepTime, 1.8, 0.13);
    }

    stepIndex += 1;
    nextStepTime += STEP_DURATION;
  }
}

export function isMusicMuted() {
  return muted;
}

export function startMusic() {
  const ctx = ensureAudioGraph();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setValueAtTime(masterGain.gain.value, now);
  masterGain.gain.linearRampToValueAtTime(muted ? 0 : TARGET_VOLUME, now + 0.8);

  if (isPlaying) return;

  isPlaying = true;
  stepIndex = 0;
  nextStepTime = now + 0.08;
  scheduleLookahead();
  schedulerId = window.setInterval(scheduleLookahead, 180);
}

export function stopMusic() {
  isPlaying = false;
  if (schedulerId !== null) {
    window.clearInterval(schedulerId);
    schedulerId = null;
  }

  if (!audioCtx || !masterGain) return;
  const now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setValueAtTime(masterGain.gain.value, now);
  masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
}

export function pauseMusic() {
  if (!audioCtx || !masterGain || !isPlaying) return;
  const now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setValueAtTime(masterGain.gain.value, now);
  masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
}

export function resumeMusicIfPlaying() {
  if (!audioCtx || !masterGain || !isPlaying || muted) return;
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  const now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setValueAtTime(masterGain.gain.value, now);
  masterGain.gain.linearRampToValueAtTime(TARGET_VOLUME, now + 0.5);
}

export function playCatchChime(score = 0) {
  if (muted) return;
  const ctx = ensureAudioGraph();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  const freq = CATCH_SCALE[score % CATCH_SCALE.length];
  scheduleBellNote(freq * 1.5, ctx.currentTime, 0.55, 0.075);
}

export function toggleMute() {
  muted = !muted;
  saveMutePreference(muted);

  if (audioCtx && masterGain) {
    if (audioCtx.state === "suspended" && !muted) {
      audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(masterGain.gain.value, now);
    masterGain.gain.linearRampToValueAtTime(
      muted ? 0.0001 : isPlaying ? TARGET_VOLUME : 0.0001,
      now + 0.25
    );
  }

  return muted;
}
