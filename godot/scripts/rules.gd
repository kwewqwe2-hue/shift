extends RefCounted

const MODEL_FILES := ["course", "oldtown", "field", "port", "orchard", "chase", "chase-camera", "weather-course", "opening", "art-frame", "engine-match"]
var vm: RefCounted
var error_message := ""
var resources: Dictionary = {}

func open_model(size: Vector2, seed_value: Variant = null) -> bool:
    if not ClassDB.class_exists("MatchRules"):
        error_message = "The native match library could not be loaded."
        return false
    vm = ClassDB.instantiate("MatchRules")
    if not load_source("globalThis.chaseLayout = 'long';", "layout.js"):
        return false
    if not load_source(FileAccess.get_file_as_string("res://art/atlas.js"), "art/atlas.js"):
        return false
    if not load_source(FileAccess.get_file_as_string("res://audio/bank.js"), "audio/bank.js"):
        return false
    for item in MODEL_FILES:
        var file := "res://shared/%s.js" % item
        if not FileAccess.file_exists(file):
            error_message = "Missing match source: " + file
            return false
        if not load_source(FileAccess.get_file_as_string(file), file):
            return false
    var info: Variant = request("resources", {})
    if not info is Dictionary:
        return false
    resources = info
    var result: Variant = request("init", {"width":size.x, "height":size.y, "seed":seed_value})
    return result is Dictionary and error_message.is_empty()

func load_source(source: String, file: String) -> bool:
    var message: String = vm.call("load_script", source, file)
    if not message.is_empty():
        error_message = message
    return message.is_empty()

func request(method: String, payload: Variant) -> Variant:
    return call_raw(method, JSON.stringify(payload))

func call_raw(method: String, raw: String) -> Variant:
    var result: String = vm.call("call_json", method, raw)
    if result.begins_with("!"):
        error_message = result
        return null
    return JSON.parse_string(result)

