extends Control

const Batch = preload("res://scripts/draw_batch.gd")
var book: RefCounted
var layers: Array[Control] = []
var used := 0
var diagnostic_count := 0

func _ready():
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST

# A real clipping Control wraps each uninterrupted stretch of commands.
# The draw child keeps the common screen origin, including in the burrow inset.
func present(ops: Array):
    used = 0
    diagnostic_count = ops.size()
    var clips: Array[Rect2] = [Rect2(Vector2.ZERO, size)]
    var start := 0
    for i in ops.size():
        var command: Dictionary = ops[i]
        if command.op != "clip" and command.op != "pop":
            continue
        _batch(ops, start, i, clips.back())
        if command.op == "clip":
            var rect: Array = command.rect
            clips.append(clips.back().intersection(Rect2(rect[0], rect[1], rect[2], rect[3])))
        elif clips.size() > 1:
            clips.pop_back()
        start = i + 1
    _batch(ops, start, ops.size(), clips.back())
    for i in range(used, layers.size()):
        layers[i].hide()

func _batch(ops: Array, start: int, end: int, bounds: Rect2):
    if start >= end or not bounds.has_area():
        return
    if used == layers.size():
        var layer := Control.new()
        layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
        layer.clip_contents = true
        add_child(layer)
        layer.add_child(Batch.new())
        layers.append(layer)
    var group := layers[used]
    used += 1
    group.show()
    group.position = bounds.position
    group.size = bounds.size
    var batch = group.get_child(0)
    batch.position = -bounds.position
    batch.size = size
    batch.book = book
    batch.face = book.world_font
    batch.ops = ops
    batch.first = start
    batch.stop = end
    batch.queue_redraw()

