extends SceneTree

# Run with --script res://tools/export_notices.gd -- /absolute/path/NOTICES.txt.
func _initialize():
    var args := OS.get_cmdline_user_args()
    if args.size() != 1:
        quit(1)
        return
    var output := FileAccess.open(args[0], FileAccess.WRITE)
    if output == null:
        quit(1)
        return
    output.store_line("100% Chance of Robbery")
    output.store_line(FileAccess.get_file_as_string("res://audio/CREDITS.txt"))
    output.store_line("Godot " + str(Engine.get_version_info().string))
    output.store_line(Engine.get_license_text())
    output.store_line("QuickJS-NG")
    output.store_line(FileAccess.get_file_as_string("res://addons/match_rules/LICENSE-QuickJS.txt"))
    output.store_line("Godot components")
    for component in Engine.get_copyright_info():
        output.store_line(str(component.name))
        for part in component.parts:
            output.store_line("  " + str(part.license))
            for notice in part.copyright:
                output.store_line("  " + str(notice))
    output.store_line("Component licenses")
    var licenses := Engine.get_license_info()
    for name in licenses:
        output.store_line(str(name))
        output.store_line(str(licenses[name]))
    output.close()
    quit(0)

