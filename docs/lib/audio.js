const chords = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export function comboTone(combo) {
  const step = chords[Math.min(chords.length - 1, Math.floor(Math.max(0, combo - 1) / 2))];
  return 330 * 2 ** (step / 12);
}

export function boothAudio(makeContext = () => new AudioContext({ latencyHint: "interactive" })) {
  const voices = new Set();
  let context,
    master,
    muted = false;

  function stopVoice(voice) {
    voice.oscillator.onended = null;
    voice.oscillator.stop();
    voice.oscillator.disconnect();
    voice.envelope.disconnect();
    voices.delete(voice);
  }

  function hush() {
    for (const voice of voices) stopVoice(voice);
  }

  function mute(value) {
    muted = value;
    if (muted) hush();
  }

  function note(from, to, seconds, level, delay = 0, timbre = "sine") {
    if (voices.size >= 12) stopVoice(voices.values().next().value);
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const voice = { oscillator, envelope };
    voices.add(voice);
    oscillator.type = timbre;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + seconds);
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(level, at + 0.003);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    oscillator.connect(envelope).connect(master);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      voices.delete(voice);
    };
    oscillator.start(at);
    oscillator.stop(at + seconds);
  }

  function play(kind, combo = 0) {
    if (muted) return true;
    try {
      if (!context) {
        context = makeContext();
        master = context.createGain();
        master.gain.value = 0.48;
        master.connect(context.destination);
      }
      // OfflineAudioContext is started by its renderer. Only a live output can resume here.
      if (context.state === "suspended" && !("startRendering" in context)) context.resume().catch(hush);
      const pitch = comboTone(combo);
      switch (kind) {
        case "start":
          [330, 495, 660].forEach((hz, i) => note(hz * 0.92, hz, 0.19, 0.13, i * 0.066));
          break;
        case "finish":
          [660, 554, 440, 880].forEach((hz, i) => note(hz, hz, 0.34, 0.13, i * 0.088));
          break;
        case "decoy":
          note(154, 49, 0.24, 0.15, 0, "sawtooth");
          note(103, 53, 0.29, 0.15, 0.025, "triangle");
          break;
        case "miss":
          note(185, 80, 0.09, 0.11, 0, "triangle");
          break;
        case "tick":
          note(830, 640, 0.075, 0.08);
          break;
        case "overdrive":
          [660, 880, 1320, 1760].forEach((hz, i) => note(hz, hz, 0.28, 0.12, i * 0.042));
          break;
        default:
          note(pitch, pitch * 1.16, 0.145, 0.16, 0, "triangle");
          if (kind === "bullseye") note(pitch * 1.98, pitch * 2, 0.29, 0.13, 0.016);
          if (kind === "apex") note(pitch * 1.12, pitch * 2.25, 0.18, 0.13, 0.015);
          if (kind === "chain" || kind === "link") note(pitch * 1.5, pitch * 1.5, 0.19, 0.12, 0.03);
          if (kind === "link") note(pitch * 2, pitch * 2, 0.22, 0.14, 0.074);
      }
      return true;
    } catch {
      hush();
      return false;
    }
  }

  return { play, mute, hush };
}
