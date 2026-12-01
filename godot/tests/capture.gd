extends SceneTree

var output := ""
var game: Control
var movie_frames := false

func _initialize():
    for arg in OS.get_cmdline_user_args():
        if arg.begins_with("--out="):
            output = arg.substr(6)
        elif arg == "--sequence":
            movie_frames = true
    call_deferred("_capture")

func snapshot(tag: String):
    game._frame(0.0)
    await process_frame
    await RenderingServer.frame_post_draw
    var image := root.get_texture().get_image()
    if image == null or image.is_empty():
        push_error("A graphics display is required for frame capture.")
        quit(1)
        return
    var target := output.path_join(tag + ".png")
    var code := image.save_png(target)
    if code != OK:
        push_error("Cannot save " + target)
        quit(1)
        return
    if not tag.begins_with("market-frame-"):
        print("CAPTURE ", tag, " ", image.get_size(), " ", game.mode, " commands=", game.world.diagnostic_count)

func _capture():
    if output.is_empty():
        push_error("Pass -- --out=PATH for captures.")
        quit(1)
        return
    DirAccess.make_dir_recursive_absolute(output)
    game = load("res://main.tscn").instantiate()
    root.add_child(game)
    game.set_process(false)
    if not game.ready_to_play:
        quit(1)
        return
    await snapshot("title")
    var portrait := game.size.x < 600
    if portrait:
        var tap := InputEventScreenTouch.new()
        tap.position = game.size * .5
        tap.pressed = true
        root.push_input(tap, true)
        tap = tap.duplicate()
        tap.pressed = false
        root.push_input(tap, true)
    else:
        var press := InputEventKey.new()
        press.physical_keycode = KEY_K
        press.pressed = true
        Input.parse_input_event(press)
        await process_frame
        press = press.duplicate()
        press.pressed = false
        Input.parse_input_event(press)
    await process_frame
    for i in 290:
        game._frame(1.0/60.0)
    await snapshot("ambush")
    for i in 174:
        game._frame(1.0/60.0)
    if game.mode != "running":
        push_error("The title input did not reach the race")
        quit(1)
        return
    game.rules.load_source(FileAccess.get_file_as_string("res://tests/replay.js"),"capture-route.js")
    var tapes: Array = JSON.parse_string(FileAccess.get_file_as_string("res://tests/replays.json"))
    var pair := 2 if portrait else 0
    var tape: Dictionary = tapes[pair]
    game.rules.request("beginTape",tape)
    game.layout_sent = Vector3(-1,-1,-1)
    for spec in [["burrow",1570],["sea",4250],["port",5883],["offscreen",6350]]:
        game.rules.request("through",spec[1])
        await snapshot(spec[0])
    tape = tapes[pair+1]
    game.rules.request("beginTape",tape)
    game.layout_sent = Vector3(-1,-1,-1)
    if movie_frames:
        # Five real simulation ticks per captured frame at 24 fps. Ordinary
        # recorded inputs include the weapon pickup, selection and aimed shot.
        for i in 172:
            game.rules.request("through", mini(int(tape.samples.back().tick), 21720 + i*5))
            await snapshot("market-frame-%04d" % i)
    else:
        game.rules.request("through", 21925)
        await snapshot("merchant-warning")
        game.rules.request("through", 22129)
        await snapshot("merchant-struck")
    game.rules.request("through",int(tape.samples.back().tick))
    await snapshot("caught")
    print("CAPTURE COMPLETE")
    game.audio.silence()
    game.queue_free()
    await process_frame
    await create_timer(.12).timeout
    quit(0)

