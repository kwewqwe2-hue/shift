"use strict";

class RaceAudio {
  constructor() {
    this.bank = globalThis.RobberySoundBank;
    this.voices = new Map();
    this.context = null;
    this.running = false;
    this.resuming = false;
    this.lastFrame = null;
    this.lastElapsed = 0;
    this.lastHit = 0;
    this.lastThunder = 0;
  }

  get needsGesture() {
    if (this.context?.state === "suspended" || this.context?.state === "interrupted") return true;
    for (const voice of this.voices.values()) if (voice.blocked) return true;
    return false;
  }

  prime() {
    if (!this.voices.size) {
      const AudioAPI = window.AudioContext || window.webkitAudioContext;
      // Local files can play directly, including in browsers that block local media graphs.
      if (AudioAPI && location.protocol !== "file:") {
        try { this.context = new AudioAPI(); } catch { this.context = null; }
      }
      for (const [key, file] of Object.entries(this.bank.files)) {
        const element = new Audio();
        element.preload = "auto";
        element.loop = this.bank.loops.includes(key);
        element.src = "audio/" + file;
        const voice = {element, gainNode:null, level:0, wanted:false, pending:false, unlocked:false, blocked:false};
        if (this.context) {
          try {
            const gain = this.context.createGain();
            const source = this.context.createMediaElementSource(element);
            source.connect(gain);
            gain.connect(this.context.destination);
            voice.gainNode = gain;
          } catch { /* Direct media volume is also available on this element. */ }
        }
        this.volume(voice, 0);
        element.addEventListener("ended", () => { if (!element.loop) voice.wanted = false; });
        this.voices.set(key, voice);
      }
    }
    if (this.context && this.context.state !== "running") this.context.resume().catch(() => {});
    // Use the real start gesture while silent. The race begins after the opening.
    for (const voice of this.voices.values()) {
      if (voice.unlocked && !voice.blocked) continue;
      voice.blocked = false;
      if (!voice.wanted) this.play(voice, true);
      else this.play(voice);
    }
  }

  volume(voice, value) {
    voice.level = value;
    if (voice.gainNode) voice.gainNode.gain.value = value;
    else voice.element.volume = value;
  }

  play(voice, warming = false) {
    if (voice.pending || voice.blocked) return;
    voice.pending = true;
    voice.element.muted = warming && !voice.wanted;
    let attempt;
    try { attempt = voice.element.play(); }
    catch { voice.pending = false; voice.blocked = true; return; }
    Promise.resolve(attempt).then(() => {
      voice.pending = false;
      voice.unlocked = true;
      if (!voice.wanted) {
        voice.element.pause();
        if (warming) voice.element.currentTime = 0;
      }
      voice.element.muted = false;
    }, error => {
      voice.pending = false;
      voice.blocked = error.name !== "AbortError";
    });
  }

  effect(key, gain) {
    const voice = this.voices.get(key);
    if (!voice) return;
    voice.wanted = true;
    voice.element.muted = false;
    this.volume(voice, gain);
    voice.element.currentTime = 0;
    this.play(voice);
  }

  silence(resetPosition) {
    for (const voice of this.voices.values()) {
      voice.wanted = false;
      voice.element.pause();
      this.volume(voice, 0);
      if (resetPosition && voice.element.readyState) voice.element.currentTime = 0;
    }
    this.lastFrame = null;
  }

  suspend() {
    this.silence(false);
    this.resuming = true;
  }

  update(stage, game) {
    if (!this.voices.size) return;
    const marks = game.audioMarks;
    if (stage !== "running") {
      if (this.running) {
        this.silence(true);
        if (!this.resuming && marks.hit > this.lastHit) this.effect("hit", this.bank.hitGain);
      }
      this.running = false;
      this.resuming = false;
      return;
    }
    if (document.hidden) return;
    if (!this.running || game.elapsed + 1e-6 < this.lastElapsed) {
      this.silence(true);
      this.lastHit = 0;
      this.lastThunder = 0;
      this.running = true;
      this.resuming = false;
    }
    if (this.resuming) {
      this.lastHit = marks.hit;
      this.lastThunder = marks.thunder;
      this.resuming = false;
    }
    const now = performance.now() / 1000;
    const dt = this.lastFrame == null ? 1/60 : Math.max(0, Math.min(.2, now - this.lastFrame));
    this.lastFrame = now;
    this.lastElapsed = game.elapsed;
    const sky = this.bank.weather[game.weatherPhase];
    const reversing = game.rewinding && game.environmentTime > 0;
    for (const key of this.bank.loops) {
      const voice = this.voices.get(key);
      let target = 0;
      if (key === "music") target = reversing ? this.bank.musicDuringRewind : this.bank.musicGain;
      else if (key === sky.voice) target = sky.gain;
      else if (key === "rewind" && reversing) target = this.bank.rewindGain;
      const rate = key === "rewind" ? this.bank.rewindFadeSeconds : this.bank.fadeSeconds;
      const level = voice.level + (target - voice.level) * (1 - Math.exp(-dt / rate));
      if (target === 0 && level < .001) {
        if (voice.wanted) {
          voice.wanted = false;
          voice.element.pause();
          if (key === "rewind") voice.element.currentTime = 0;
        }
        if (voice.level) this.volume(voice, 0);
        continue;
      }
      this.volume(voice, level);
      voice.wanted = true;
      voice.element.muted = false;
      if (voice.element.paused) this.play(voice);
    }
    if (marks.hit > this.lastHit) this.effect("hit", this.bank.hitGain);
    if (marks.thunder > this.lastThunder) this.effect("thunder", this.bank.thunderGain);
    this.lastHit = marks.hit;
    this.lastThunder = marks.thunder;
  }
}

