extends Control

signal action(kind: String, down: bool)

const PAPER := Color("#eeeeeb")
const INK := Color("#232423")
const WHITE := Color("#fafaf7")
const ACTIONS := ["jump", "rewind", "crouch", "cycle"]
var book: RefCounted
var face: Font = ThemeDB.fallback_font
var buttons: Dictionary = {}
var boxes: Dictionary = {}
var model: Dictionary = {}
var screen := "title"
var use_touch := false
var logo_in_world := false
var bottom_edge := 0.0
var jump_down := false
var layout_key: Array = []
var action_labels: Array = []

func _ready():
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    for key in ACTIONS + ["start", "retry"]:
        var button := Button.new()
        button.name = key.capitalize()
        button.flat = true
        button.focus_mode = Control.FOCUS_NONE
        button.mouse_filter = Control.MOUSE_FILTER_STOP
        button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
        for style in ["normal", "hover", "pressed", "disabled", "focus", "hover_pressed"]:
            button.add_theme_stylebox_override(style, StyleBoxEmpty.new())
        button.button_down.connect(_pressed.bind(key))
        button.button_up.connect(_released.bind(key))
        add_child(button)
        buttons[key] = button

func _pressed(key: String):
    if key == "jump":
        jump_down = true
    action.emit(key, true)
    queue_redraw()

func _released(key: String):
    if key == "jump":
        jump_down = false
    if key in ["rewind", "crouch"]:
        action.emit(key, false)
    queue_redraw()

func hit_action(pos: Vector2) -> bool:
    return not hit_name(pos).is_empty()

func hit_name(pos: Vector2) -> String:
    for id in buttons:
        if buttons[id].visible and Rect2(buttons[id].position, buttons[id].size).has_point(pos):
            return id
    return ""

func text_width(value: String, px: int) -> float:
    return ceilf(face.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x)

func key_width(id: String, small: bool) -> float:
    if id == "cycle":
        return 20.0 if small else 24.0
    if id == "crouch":
        return 23.0 if small else 30.0
    return 26.0 if small else 36.0

func put_button(id: String, box: Rect2, label: String):
    var b: Button = buttons[id]
    b.visible = true
    b.position = box.position
    b.size = box.size
    b.accessibility_name = label
    boxes[id] = box

func present(mode: String, state: Dictionary, baked_logo: bool):
    screen = mode
    model = state
    logo_in_world = baked_logo
    var key := [mode, size, use_touch, state.held, state.jump, state.status, state.region, state.feedback, state.shield, state.weatherLabel, str(state.weatherSeconds).length()]
    if key != layout_key:
        layout_key = key
        _layout_hud()
    queue_redraw()

func _layout_hud():
    if buttons.is_empty() or model.is_empty():
        return
    boxes.clear()
    for id in buttons:
        buttons[id].visible = (screen == "running" and id in ACTIONS) or (screen == "title" and id == "start") or (screen == "result" and id == "retry")
    if screen == "title":
        put_button("start", Rect2(size.x * .5 - 122, size.y - maxf(55, size.y * .13), 244, 44), "Press any key to start")
        bottom_edge = 0
        return
    if screen == "result":
        put_button("retry", Rect2(size.x * .5 - 68, size.y * .5 + 16, 136, 42), "Try again")
        bottom_edge = 0
        return
    if screen != "running":
        bottom_edge = 0
        return
    var small := size.x < 600
    var pad := 6.0 if small else 12.0
    var top := 6.0 if size.y < 500 or small else 12.0
    var h := 44.0 if use_touch else (30.0 if small else 34.0)
    var font_size := 11 if small else 13
    var labels := [str(model.jump), "Rewind", "Crouch", str(model.held)]
    action_labels = labels.duplicate()
    var widths: Array[float] = []
    var spacing := 3.0 if small else 5.0
    var total := pad * 2 + spacing * (ACTIONS.size() - 1)
    for i in ACTIONS.size():
        var id: String = ACTIONS[i]
        var w := key_width(id, small) + text_width(labels[i], font_size) + (9 if small else 13)
        if id == "cycle":
            w += 20 if small else 24
            if not str(model.status).is_empty() and not small:
                w += text_width(str(model.status), 11) + 7
        widths.append(w)
        total += w
    for i in [2, 1, 0]:
        if total <= size.x:
            break
        var compact := maxf(44.0 if use_touch else 28.0, key_width(ACTIONS[i],small) + 8)
        total -= widths[i] - compact
        widths[i] = compact
        action_labels[i] = ""
    var x := pad
    for i in ACTIONS.size():
        var box := Rect2(x, top, widths[i], h)
        put_button(ACTIONS[i], box, ("Holding " if ACTIONS[i] == "cycle" else "") + labels[i])
        x = box.end.x + spacing
    var clock_h := 53.0 if small or size.y < 430 else 65.0
    var weather_text := str(model.weatherLabel) + " " + str(int(model.weatherSeconds)) + " s"
    var clock_w := maxf(124.0 if small else 150.0, clock_h + 24 + text_width(weather_text, 10 if small else 12))
    var gap_w := maxf(69 if small else 87, text_width(str(model.region), 11) + 18 if not small else 0)
    var clock_x := roundf((size.x - clock_w) * .5)
    var second_row := small
    if not small and x + 6 > clock_x:
        clock_x = size.x - pad - gap_w - clock_w - 8
        if x + 6 > clock_x:
            second_row = true
    var cy := top + h + 4 if second_row else top
    if second_row:
        clock_x = pad
    boxes.clock = Rect2(clock_x, cy, clock_w, clock_h)
    boxes.gap = Rect2(size.x - pad - gap_w, cy, gap_w, 34 if small or str(model.region).is_empty() else 46)
    var info := str(model.feedback)
    if model.shield:
        info = "Shield ×1" + ("  " + info if not info.is_empty() else "")
    if small and not str(model.status).is_empty():
        info = str(model.status) + ("  " + info if not info.is_empty() else "")
    if not info.is_empty():
        var iw := minf(text_width(info, 11) + 12, size.x - 2 * pad)
        var iy: float = boxes.clock.end.y + 4 if second_row else top + h + 4
        boxes.feedback = Rect2(pad, iy, iw, 20)
    bottom_edge = maxf(boxes.clock.end.y, boxes.get("feedback", Rect2()).end.y)

func panel(r: Rect2, fill: Color = PAPER):
    draw_rect(r, INK)
    draw_rect(r.grow(-1), fill)

func label(text: String, r: Rect2, px: int, color: Color = INK, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_CENTER):
    var baseline := r.get_center().y + (face.get_ascent(px) - face.get_descent(px)) * .5
    draw_string(face, Vector2(r.position.x, roundf(baseline)), text, align, r.size.x, px, color)

func _draw():
    if book == null or model.is_empty():
        return
    if screen == "title":
        if not logo_in_world:
            var narrow := size.x < 580
            var id := "opening.logo_stack" if narrow else "opening.logo_wide"
            var w := minf(size.x * (.83 if narrow else .68), 800)
            var h := w * (50.0 / 140.0 if narrow else 26.0 / 260.0)
            book.sprite(self, id, Rect2((size.x - w) * .5, size.y * .085, w, h))
        var start_box: Rect2 = boxes.start
        var fade_top := maxf(size.y * .67, start_box.position.y - size.y * .16)
        draw_polygon(PackedVector2Array([Vector2(0,fade_top),Vector2(size.x,fade_top),size,Vector2(0,size.y)]),
            PackedColorArray([Color(0,0,0,0),Color(0,0,0,0),Color(0,0,0,.61),Color(0,0,0,.61)]))
        label("Press any key to start", start_box, 17, WHITE)
        return
    if screen == "result":
        var outcome := "You got your money back." if model.caught else "The thief got away."
        var bounds := Rect2(size * .5 - Vector2(minf(size.x*.47, 203), 70), Vector2(minf(size.x*.94, 406), 140))
        panel(bounds)
        book.sprite(self, "ui.capture" if model.caught else "ui.escape", Rect2(bounds.get_center().x - 13, bounds.position.y + 8, 26, 26))
        label(outcome, Rect2(bounds.position + Vector2(4, 32), Vector2(bounds.size.x - 8, 44)), 19)
        panel(boxes.retry, INK)
        label("Try again", boxes.retry, 16, WHITE)
        return
    if screen != "running" or not boxes.has("clock"):
        return
    var small := size.x < 600
    var px := 11 if small else 13
    var base_ids := ["ui.key_space", "ui.key_shift", "ui.key_ctrl", "ui.key_mouse"]
    if use_touch:
        base_ids = ["ui.key_touch_jump","ui.key_touch_rewind","ui.key_touch_crouch","ui.key_touch_use"]
    for i in ACTIONS.size():
        var id: String = ACTIONS[i]
        var r: Rect2 = boxes[id]
        panel(r, Color("#343434"))
        var iw := key_width(id, small)
        var key_size: Array = book.ui[base_ids[i]].size
        var ih: float = minf(r.size.y - 5, iw * float(key_size[1]) / float(key_size[0]))
        var pressed := bool((id == "jump" and jump_down) or (id == "rewind" and model.rewinding) or (id == "crouch" and model.crouching))
        var kx := r.get_center().x-iw*.5 if action_labels[i] == "" else r.position.x+4
        book.sprite(self, base_ids[i], Rect2(kx, r.get_center().y - ih*.5, iw, ih), int(pressed))
        var tr := Rect2(r.position.x + iw + 6, r.position.y, r.size.x - iw - 8, r.size.y)
        if id == "cycle":
            var inventory := {"gun":"stunner", "stone":"stone", "animal":"animal", "empty":"empty", "sling":"empty"}
            var sz := 17 if small else 21
            var slot := Rect2(tr.position.x, r.get_center().y - sz*.5, sz, sz)
            book.sprite(self, "ui.slot_" + str(inventory.get(model.item, "empty")), slot)
            if model.item == "sling":
                draw_rect(slot.grow(-3), PAPER)
                book.sprite(self, "item.slingshot", slot.grow(-3))
            tr.position.x += sz + 3
            tr.size.x -= sz + 3
        if not str(action_labels[i]).is_empty():
            label(action_labels[i], tr, px, WHITE, HORIZONTAL_ALIGNMENT_LEFT)
        if id == "cycle" and not small and not str(model.status).is_empty():
            label(str(model.status), tr.grow_side(SIDE_RIGHT, -3), 11, WHITE, HORIZONTAL_ALIGNMENT_RIGHT)
    var c: Rect2 = boxes.clock
    panel(c)
    var k := c.size.y - 4
    var dial := Rect2(c.position + Vector2(2,2), Vector2(k,k))
    book.sprite(self,"ui.dial",dial)
    for phase in ["clear","rain","storm","wind","after"]:
        book.sprite(self,"ui.sector_" + phase,dial)
    book.sprite(self,"ui.hand_weather",dial,0,float(model.weatherAngle))
    book.sprite(self,"ui.hand_remaining",dial,0,float(model.timeAngle))
    book.sprite(self,"ui.hub",dial)
    if model.rewinding:
        book.sprite(self, "ui.rewind", Rect2(dial.position + dial.size * .63, dial.size * .26))
    var label_x := dial.end.x + 3
    var line_box := Rect2(label_x,c.position.y + 2,c.end.x - label_x - 2,c.size.y * .46)
    var weather_sz := 15 if small else 18
    book.sprite(self, "ui.weather_" + str(model.weather), Rect2(line_box.position.x, line_box.get_center().y - weather_sz*.5, weather_sz, weather_sz))
    var weather_box := line_box.grow_side(SIDE_LEFT, -weather_sz - 2)
    label(str(model.weatherLabel) + " " + str(int(model.weatherSeconds)) + " s", weather_box, 10 if small else 12, INK, HORIZONTAL_ALIGNMENT_LEFT)
    var t := int(model.time)
    label("%d:%02d" % [floori(float(t)/60.0), t % 60], Rect2(label_x,c.position.y+c.size.y*.42,line_box.size.x,c.size.y*.49), 18 if small else 22, INK, HORIZONTAL_ALIGNMENT_LEFT)
    var g: Rect2 = boxes.gap
    panel(g)
    label("Gap " + str(model.gap) + " m", Rect2(g.position,Vector2(g.size.x,mini(31, int(g.size.y)))), 12)
    if not small and not str(model.region).is_empty():
        label(str(model.region),Rect2(g.position + Vector2(0,25),Vector2(g.size.x,18)),11)
    if boxes.has("feedback"):
        var feedback := str(model.feedback)
        if model.shield:
            feedback = "Shield ×1  " + feedback
        if small and not str(model.status).is_empty():
            feedback = str(model.status) + "  " + feedback
        panel(boxes.feedback)
        label(feedback.strip_edges(), boxes.feedback, 11)
    if not str(model.hint).is_empty():
        var hint_text := str(model.hint)
        var hw := minf(size.x - 12, text_width(hint_text, 13) + 18)
        var hint := Rect2((size.x - hw) * .5, size.y * .89, hw, 28)
        panel(hint,INK)
        label(hint_text,hint,13,WHITE)

