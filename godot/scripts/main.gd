extends Control

const Rules = preload("res://scripts/rules.gd")
const ArtBook = preload("res://scripts/art_book.gd")
@onready var world = $World
@onready var hud = $Interface
@onready var audio = $OpeningAudio
@onready var race_audio = $RaceAudio
var rules = Rules.new()
var book = ArtBook.new()
var mode := "loading"
var active_window := true
var ready_to_play := false
var pressed_shifts: Dictionary = {}
var pressed_controls: Dictionary = {}
var touch_actions: Dictionary = {}
var blocked_keys: Dictionary = {}
var panel_rewind := false
var panel_crouch := false
var layout_sent := Vector3(-1, -1, -1)
var flag_pixels := 52
var cursor_world := false
var mouse_point := Vector2.ZERO
var last_packet: Dictionary = {}
var closing := false

func _ready():
    set_process(false)
    var seed_value: Variant = null
    for arg in OS.get_cmdline_user_args():
        if arg.begins_with("--seed=") and arg.substr(7).is_valid_int():
            seed_value = int(arg.substr(7))
    if not rules.open_model(size, seed_value) or not book.load_book(rules.resources):
        _fail(rules.error_message)
        return
    world.book = book
    hud.book = book
    race_audio.configure(rules.resources.soundBank)
    flag_pixels = maxi(52, ceili(book.world_font.get_string_size("Armory", HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x) + 12)
    hud.use_touch = DisplayServer.is_touchscreen_available()
    hud.action.connect(_panel_input)
    if DisplayServer.get_name() != "headless":
        get_tree().auto_accept_quit = false
        get_window().close_requested.connect(_close_window)
    ready_to_play = true
    mode = "title"
    _frame(0.0)
    set_process(true)

func _fail(reason: String):
    ready_to_play = false
    set_process(false)
    push_error("Could not start the match. " + reason)
    var label := Label.new()
    label.text = "The game could not load its resources."
    add_child(label)

func _close_window():
    if closing:
        return
    closing = true
    active_window = false
    audio.silence()
    race_audio.suspend()
    # Let the audio mixer retire the last voice before unloading its stream.
    await get_tree().create_timer(.10).timeout
    get_tree().quit()

func _process(dt: float):
    if active_window and ready_to_play:
        _frame(dt)

func _frame(dt: float):
    var layout := Vector3(size.x, size.y, hud.bottom_edge)
    if layout != layout_sent:
        rules.request("resize", {"width":size.x,"height":size.y,"hudBottom":hud.bottom_edge,"flagPixels":flag_pixels})
        layout_sent = layout
    var packet: Variant = rules.request("frame", {"dt":dt})
    if not packet is Dictionary:
        _fail(rules.error_message)
        return
    last_packet = packet
    var prior := mode
    mode = packet.mode
    if prior != mode:
        if mode == "running" or mode == "result":
            audio.silence()
        if mode == "result":
            _release_controls()
    var commands: Array = packet.commands
    world.present(commands)
    var baked := false
    if mode == "title":
        for cmd in commands:
            if str(cmd.get("asset", "")).begins_with("opening.logo"):
                baked = true
                break
    hud.present(mode, packet.hud, baked)
    race_audio.present(mode, packet.hud, packet.marks, dt)
    if not packet.sounds.is_empty():
        audio.play_cues(packet.sounds)

func _send(kind: String, extra: Dictionary = {}):
    var payload := extra.duplicate()
    payload.type = kind
    var update: Variant = rules.request("input", payload)
    if update is String and update in ["title", "intro", "running", "result"]:
        mode = update

func _release_controls():
    pressed_shifts.clear()
    pressed_controls.clear()
    touch_actions.clear()
    blocked_keys.clear()
    panel_rewind = false
    panel_crouch = false
    hud.jump_down = false
    cursor_world = false
    Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
    if ready_to_play:
        _send("release")

func _sync_rewind():
    _send("rewind", {"down": panel_rewind or not pressed_shifts.is_empty() or "rewind" in touch_actions.values()})

func _sync_crouch():
    _send("crouch", {"down": panel_crouch or not pressed_controls.is_empty() or "crouch" in touch_actions.values()})

func _panel_input(kind: String, down: bool):
    if not ready_to_play:
        return
    if kind == "rewind":
        panel_rewind = down
        _sync_rewind()
    elif kind == "crouch":
        panel_crouch = down
        _sync_crouch()
    elif down:
        if kind == "start" or kind == "retry":
            audio.silence()
        _send(kind)

func _notification(what):
    if not ready_to_play:
        return
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT:
        active_window = false
        _release_controls()
        audio.silence()
        race_audio.suspend()
    elif what == NOTIFICATION_APPLICATION_FOCUS_IN:
        active_window = true
    elif what == NOTIFICATION_WM_MOUSE_EXIT and cursor_world:
        cursor_world = false
        Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
        _send("aim", {"x": null})

func _input(event):
    if not ready_to_play:
        return
    var vp := get_viewport()
    if event is InputEventKey:
        var code: int = event.physical_keycode if event.physical_keycode != 0 else event.keycode
        var tag := "%d:%d" % [code, event.location]
        if not event.pressed:
            blocked_keys.erase(tag)
            if code == KEY_SHIFT and pressed_shifts.erase(tag):
                _sync_rewind()
            if code == KEY_CTRL and pressed_controls.erase(tag):
                _sync_crouch()
            if code == KEY_SPACE:
                hud.jump_down = false
            return
        if mode == "title" or mode == "intro":
            blocked_keys[tag] = true
            if mode == "title" and not event.echo:
                _panel_input("start", true)
            vp.set_input_as_handled()
            return
        if blocked_keys.has(tag) or event.echo:
            return
        if mode == "result" and code in [KEY_SPACE, KEY_ENTER, KEY_KP_ENTER]:
            blocked_keys[tag] = true
            _panel_input("retry", true)
            vp.set_input_as_handled()
        elif mode == "running":
            if code == KEY_SPACE:
                hud.jump_down = true
                _send("jump")
                vp.set_input_as_handled()
            elif code == KEY_SHIFT:
                pressed_shifts[tag] = true
                _sync_rewind()
                vp.set_input_as_handled()
            elif code == KEY_CTRL:
                pressed_controls[tag] = true
                _sync_crouch()
                vp.set_input_as_handled()
    elif event is InputEventScreenTouch:
        hud.use_touch = true
        if event.pressed:
            if mode == "title":
                _panel_input("start", true)
            elif mode == "running" or mode == "result":
                var hit: String = hud.hit_name(event.position)
                touch_actions[event.index] = hit
                if hit == "rewind":
                    _sync_rewind()
                elif hit == "crouch":
                    _sync_crouch()
                elif not hit.is_empty():
                    if hit == "jump":
                        hud.jump_down = true
                    _panel_input(hit, true)
                elif mode == "running":
                    _send("throw", {"x":event.position.x,"y":event.position.y})
        else:
            var was: String = touch_actions.get(event.index,"")
            touch_actions.erase(event.index)
            if was == "rewind":
                _sync_rewind()
            elif was == "crouch":
                _sync_crouch()
            elif was == "jump":
                hud.jump_down = false
        vp.set_input_as_handled()
    elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
        if mode == "title":
            _panel_input("start", true)
            vp.set_input_as_handled()
        elif mode == "running" and not hud.hit_action(event.position):
            _send("throw", {"x":event.position.x, "y":event.position.y})
            vp.set_input_as_handled()
    elif event is InputEventMouseMotion and mode == "running":
        mouse_point = event.position
        if hud.hit_action(mouse_point):
            if cursor_world:
                _send("aim", {"x":null})
            cursor_world = false
            Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
        else:
            cursor_world = true
            Input.mouse_mode = Input.MOUSE_MODE_HIDDEN
            _send("aim", {"x":mouse_point.x,"y":mouse_point.y})

