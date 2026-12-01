"use strict";

// The web mixer and the Godot audio nodes share these clips and linear gains.
globalThis.RobberySoundBank = {
  files: {
    music: "flowerbed-fields.ogg",
    birds: "birds.ogg",
    rain: "rain.ogg",
    wind: "wind.ogg",
    runoff: "runoff.ogg",
    rewind: "rewind.ogg",
    hit: "npc-hit.ogg",
    thunder: "thunder.ogg"
  },
  loops: ["music", "birds", "rain", "wind", "runoff", "rewind"],
  weather: {
    clear: {voice:"birds", gain:.23},
    rain: {voice:"rain", gain:.34},
    storm: {voice:"rain", gain:.52},
    wind: {voice:"wind", gain:.41},
    after: {voice:"runoff", gain:.29}
  },
  musicGain: .42,
  musicDuringRewind: .26,
  rewindGain: .48,
  hitGain: .72,
  thunderGain: .71,
  fadeSeconds: .13,
  rewindFadeSeconds: .045
};

