extends RefCounted

var images: Dictionary = {}
var ui: Dictionary = {}
var colors: Dictionary = {}
var world_font := SystemFont.new()

func _init():
    world_font.font_names = PackedStringArray(["Arial", "Liberation Sans", "Noto Sans"])
    world_font.font_weight = 600

func load_book(info: Dictionary) -> bool:
    ui = info.ui
    for key in info.images:
        var file := "res://" + str(info.images[key].file)
        var tex := load(file) as Texture2D
        if tex == null:
            push_error("Missing atlas page: " + file)
            return false
        images[key] = tex
    return true

func tint(value: String, alpha: float) -> Color:
    if not colors.has(value):
        colors[value] = Color.from_string(value, Color.MAGENTA)
    var color: Color = colors[value]
    color.a *= alpha
    return color

func sprite(canvas: CanvasItem, id: String, rect: Rect2, index: int = 0, angle: float = 0.0) -> void:
    var asset: Dictionary = ui.get(id, {})
    if asset.is_empty():
        return
    var spec: Dictionary = asset.frames[clampi(index, 0, asset.frames.size() - 1)]
    var r: Array = spec.rect
    var src := Rect2(r[0], r[1], r[2], r[3])
    if not is_zero_approx(angle):
        var pivot := Vector2(asset.pivot[0] / float(r[2]), asset.pivot[1] / float(r[3])) * rect.size
        canvas.draw_set_transform(rect.position + pivot, angle)
        rect.position = -pivot
    canvas.draw_texture_rect_region(images[spec.page], rect, src)
    if not is_zero_approx(angle):
        canvas.draw_set_transform_matrix(Transform2D.IDENTITY)

