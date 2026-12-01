extends Node

const RATE := 24000
var voices: Array[AudioStreamPlayer] = []
var sounds: Dictionary = {}
var played := 0

func _ready():
    if DisplayServer.get_name() == "headless":
        return
    for i in 5:
        var player := AudioStreamPlayer.new()
        add_child(player)
        voices.append(player)

func silence():
    for voice in voices:
        voice.stop()
        voice.stream = null

func _exit_tree():
    silence()
    sounds.clear()

func play_cues(cues: Array):
    if voices.is_empty():
        return
    for cue in cues:
        var duration := roundi(float(cue[2]) * 1000.0)
        var key := "%s/%s/%s/%s" % [cue[0], cue[1], duration, cue[3]]
        if not sounds.has(key):
            sounds[key] = _synthesize(float(cue[0]), float(cue[1]), duration / 1000.0, str(cue[3]))
        var voice := voices[played % voices.size()]
        voice.stream = sounds[key]
        voice.play()
        played += 1

func _synthesize(pitch: float, end: float, duration: float, timbre: String) -> AudioStreamWAV:
    var count := maxi(1, ceili(duration * RATE))
    var pcm := PackedByteArray()
    pcm.resize(count * 2)
    var phase := 0.0
    var lowpass := 0.0
    var is_hum := timbre == "hum"
    var attack := minf(duration * .25, .045 if is_hum else .015)
    var level := .14 if is_hum else (.048 if timbre == "sawtooth" else .10)
    for i in count:
        var t := i / float(RATE)
        var progress := t / duration
        phase = fmod(phase + pitch * pow(end / pitch, progress) / RATE, 1.0)
        var wave := sin(TAU * phase)
        if is_hum or timbre == "triangle":
            wave = 1.0 - 4.0 * absf(phase - .5)
        elif timbre == "sawtooth":
            wave = 2.0 * phase - 1.0
        if is_hum:
            lowpass += .178 * (wave - lowpass)
            wave = lowpass
        var envelope := t / maxf(.001, attack) if t < attack else exp(-4.2 * (t - attack) / maxf(.001, duration - attack))
        envelope *= minf(1.0, (duration-t) / .012)
        pcm.encode_s16(i * 2, roundi(clampf(level * envelope * wave, -.99, .99) * 32767))
    var stream := AudioStreamWAV.new()
    stream.format = AudioStreamWAV.FORMAT_16_BITS
    stream.mix_rate = RATE
    stream.stereo = false
    stream.data = pcm
    return stream

