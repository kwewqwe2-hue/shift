extends SceneTree

const Rules = preload("res://scripts/rules.gd")
const ArtBook = preload("res://scripts/art_book.gd")
var failures: Array[String] = []

func _initialize():
    call_deferred("_verify")

func _verify():
    var rules = Rules.new()
    if not rules.open_model(Vector2(982,551), 3):
        push_error(rules.error_message)
        quit(1)
        return
    if not rules.load_source(FileAccess.get_file_as_string("res://tests/replay.js"), "parity-replay.js"):
        quit(1)
        return
    var tests: Array = JSON.parse_string(FileAccess.get_file_as_string("res://tests/replays.json"))
    var count := 0
    var worst := 0.0
    var book = ArtBook.new()
    var flag_width := maxi(52, ceili(book.world_font.get_string_size("Armory", HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x) + 12)
    for tape in tests:
        tape.flagPixels = flag_width
        var opened: Dictionary = rules.request("beginTape", tape)
        if opened.mode != "running" or int(opened.pebbles) != 2 or float(opened.elapsed) != 0:
            failures.append("Opening handoff failed.")
        for expected in tape.samples:
            var actual: Variant = rules.request("through", expected.tick)
            if actual == null:
                failures.append(rules.error_message)
                break
            count += 1
            for key in ["p","r","e","speed"]:
                var difference := absf(float(actual[key])-float(expected[key]))
                worst = maxf(worst, difference)
                if difference > .035:
                    failures.append("%s %s tick %d %s: %s vs %s" % [tape.route,tape.viewport,expected.tick,key,actual[key],expected[key]])
            for key in ["tick","phase","weather","pebbles","ammo"]:
                if actual[key] != expected[key]:
                    failures.append("%s tick %d %s diverged" % [tape.route,expected.tick,key])
        print("REPLAY ", tape.route, " ", tape.viewport, " last = ", tape.samples.back())
    var passive: Dictionary = rules.request("passiveRace", {})
    if passive.finished.phase != "expired" or absf(passive.finished.elapsed - 240.0) > .001:
        failures.append("The four-minute escape ending failed.")
    for fresh in [passive.fresh, passive.next]:
        if fresh.mode != "running" or fresh.pebbles != 2 or fresh.left != 240:
            failures.append("Retry did not restore the starting state.")
    print("PARITY checkpoints=", count, " max_delta=", worst, " native flag width=", flag_width, " passive=", passive.finished.phase, " failures=", failures.size())
    for i in mini(failures.size(), 12):
        push_error(failures[i])
    quit(0 if failures.is_empty() else 1)

