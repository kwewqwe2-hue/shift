extends Control

var book: RefCounted
var ops: Array = []
var first := 0
var stop := 0
var face: Font = ThemeDB.fallback_font

func _ready():
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST

func _draw():
    for index in range(first, stop):
        var op: Dictionary = ops[index]
        var alpha := float(op.get("alpha", 1.0))
        if alpha <= 0.0:
            continue
        match op.op:
            "image":
                var texture: Texture2D = book.images.get(op.key)
                if texture == null:
                    continue
                var t: Array = op.transform
                var s: Array = op.src
                draw_set_transform_matrix(Transform2D(Vector2(t[0], t[1]), Vector2(t[2], t[3]), Vector2(t[4], t[5])))
                draw_texture_rect_region(texture, Rect2(0, 0, s[2], s[3]), Rect2(s[0], s[1], s[2], s[3]), Color(1, 1, 1, alpha))
                draw_set_transform_matrix(Transform2D.IDENTITY)
            "rect":
                var r: Array = op.rect
                draw_rect(Rect2(r[0], r[1], r[2], r[3]), book.tint(op.color, alpha))
            "poly", "line":
                var points := PackedVector2Array()
                for xy in op.points:
                    points.append(Vector2(xy[0], xy[1]))
                if op.op == "poly" and points.size() >= 3:
                    draw_colored_polygon(points, book.tint(op.color, alpha))
                elif op.op == "line" and points.size() >= 2:
                    draw_polyline(points, book.tint(op.color, alpha), maxf(1, op.get("width", 1)), false)
            "text":
                var font_size := maxi(1, roundi(op.size))
                var line: String = op.text
                var width := face.get_string_size(line, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
                var offset := 0.0
                if op.get("align") == "center":
                    offset = width * 0.5
                elif op.get("align") == "right":
                    offset = width
                var baseline := (face.get_ascent(font_size) - face.get_descent(font_size)) * 0.5
                if op.has("background"):
                    var pad := float(op.get("padding", 4))
                    draw_rect(Rect2(op.x - offset - pad, op.y - font_size * .5 - pad, width + pad * 2, font_size + pad * 2), book.tint(op.background, alpha))
                draw_string(face, Vector2(op.x - offset, op.y + baseline), line, HORIZONTAL_ALIGNMENT_LEFT,
                    -1, font_size, book.tint(op.color, alpha))

