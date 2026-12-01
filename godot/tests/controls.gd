extends SceneTree

var game: Control
var issues: Array[String] = []

func _initialize():
    call_deferred("_run")

func check(value: bool, reason: String):
    if not value:
        issues.append(reason)

func key(code: Key, down: bool):
    var ev := InputEventKey.new()
    ev.physical_keycode = code
    ev.pressed = down
    root.push_input(ev, true)

func pointer(point: Vector2, down: bool):
    var ev := InputEventMouseButton.new()
    ev.button_index = MOUSE_BUTTON_LEFT
    ev.position = point
    ev.global_position = point
    ev.pressed = down
    root.push_input(ev, true)

func touch(id: int, point: Vector2, down: bool):
    var ev := InputEventScreenTouch.new()
    ev.index = id
    ev.position = point
    ev.pressed = down
    root.push_input(ev, true)

func sample() -> Dictionary:
    return game.rules.request("summary", {})

func _run():
    if DisplayServer.get_name() == "headless":
        root.content_scale_size = Vector2i(982,551)
        root.content_scale_mode = Window.CONTENT_SCALE_MODE_VIEWPORT
        root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_IGNORE
    game = load("res://main.tscn").instantiate()
    root.add_child(game)
    game.set_process(false)
    if not game.ready_to_play:
        quit(1)
        return
    check(game.mode=="title","initial title")
    key(KEY_SHIFT,true)
    for i in 465:
        game._frame(1.0/60)
    var fresh := sample()
    check(game.mode=="running" and fresh.pebbles==2 and fresh.environment>0, "held start key leaked into gameplay")
    key(KEY_SHIFT,false)
    for i in 180:
        game._frame(1.0/60)
    key(KEY_SPACE,true)
    key(KEY_SPACE,false)
    var apex := 0.0
    for i in 57:
        game._frame(1.0/60)
        apex = maxf(apex,sample().height)
    check(apex > 1.14 and apex < 1.16,"native Space jump")
    key(KEY_SHIFT,true)
    var a := sample()
    for i in 30:
        game._frame(1.0/60)
    var b := sample()
    key(KEY_SHIFT,false)
    check(absf((a.environment-b.environment)/(b.elapsed-a.elapsed)-5.0)<.0001,"fivefold rewind")
    var point := game.size * Vector2(.65,.64)
    pointer(point,true)
    pointer(point,false)
    pointer(point,true)
    pointer(point,false)
    check(sample().pebbles==1,"mouse throw or cooldown")
    for i in 132:
        game._frame(1.0/60)
    var rewind_btn: Rect2=game.hud.boxes.rewind
    var jump_btn: Rect2=game.hud.boxes.jump
    touch(0,rewind_btn.get_center(),true)
    touch(1,jump_btn.get_center(),true)
    a=sample()
    for i in 9:
        game._frame(1.0/60)
    b=sample()
    check(b.environment < a.environment and b.height>0 and b.pebbles==1,"simultaneous touch jump and rewind")
    touch(1,jump_btn.get_center(),false)
    touch(0,rewind_btn.get_center(),false)
    touch(2,point,true)
    touch(2,point,false)
    check(sample().pebbles==0,"touch throw")
    game.audio.silence()
    print("CONTROLS peak=",apex," issues=",issues)
    for issue in issues:
        push_error(issue)
    game.queue_free()
    await process_frame
    await process_frame
    quit(0 if issues.is_empty() else 1)

