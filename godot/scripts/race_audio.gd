extends Node

var bank: Dictionary = {}
var voices: Dictionary = {}
var levels: Dictionary = {}
var running := false
var resuming := false
var last_hit := 0
var last_thunder := 0

func configure(catalog: Dictionary) -> void:
    bank = catalog
    if DisplayServer.get_name() == "headless":
        return
    for key in bank.files:
        var clip := load("res://audio/" + str(bank.files[key])) as AudioStreamOggVorbis
        if clip == null:
            continue
        clip.loop = key in bank.loops
        var voice := AudioStreamPlayer.new()
        voice.name = str(key).capitalize()
        voice.stream = clip
        voice.volume_db = -80.0
        add_child(voice)
        voices[key] = voice
        levels[key] = 0.0

func suspend() -> void:
    _silence(true)
    resuming = true

func _silence(preserve_loops: bool) -> void:
    for key in voices:
        var voice: AudioStreamPlayer = voices[key]
        if preserve_loops and key in bank.loops and voice.playing:
            voice.stream_paused = true
        else:
            voice.stop()
            voice.stream_paused = false
        voice.volume_db = -80.0
        levels[key] = 0.0

func _effect(key: String, gain: float) -> void:
    var voice := voices.get(key) as AudioStreamPlayer
    if voice != null:
        voice.stream_paused = false
        voice.volume_db = linear_to_db(gain)
        voice.play()

func present(stage: String, hud: Dictionary, marks: Dictionary, dt: float) -> void:
    if voices.is_empty():
        return
    var hits := int(marks.hit)
    var thunder := int(marks.thunder)
    if stage != "running":
        if running:
            _silence(false)
            if not resuming and hits > last_hit:
                _effect("hit", bank.hitGain)
        running = false
        resuming = false
        return
    if not running:
        _silence(false)
        last_hit = 0
        last_thunder = 0
        running = true
        resuming = false
    if resuming:
        last_hit = hits
        last_thunder = thunder
        resuming = false
    var sky: Dictionary = bank.weather[hud.weather]
    for key in bank.loops:
        var voice := voices.get(key) as AudioStreamPlayer
        if voice == null:
            continue
        var target := 0.0
        if key == "music":
            target = bank.musicDuringRewind if hud.clockReversing else bank.musicGain
        elif key == sky.voice:
            target = sky.gain
        elif key == "rewind" and hud.clockReversing:
            target = bank.rewindGain
        var rate := float(bank.rewindFadeSeconds if key == "rewind" else bank.fadeSeconds)
        var blend := 1.0 - exp(-clampf(dt, 0.0, .2) / rate)
        var level := lerpf(float(levels[key]), target, blend)
        if target == 0 and level < .001:
            if voice.playing or voice.stream_paused:
                voice.stop()
                voice.stream_paused = false
            levels[key] = 0.0
            continue
        voice.stream_paused = false
        voice.volume_db = linear_to_db(maxf(level, .0001))
        levels[key] = level
        if not voice.playing:
            voice.play()
    if hits > last_hit:
        _effect("hit", bank.hitGain)
    if thunder > last_thunder:
        _effect("thunder", bank.thunderGain)
    last_hit = hits
    last_thunder = thunder

func _exit_tree() -> void:
    _silence(false)

