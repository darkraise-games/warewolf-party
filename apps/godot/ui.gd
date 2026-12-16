extends CanvasLayer
const Hearth = preload("res://hearth.gd")
const INK = Color("151628")
const CREAM = Color("fff1d4")
const GOLD = Color("f1bc70")
const MINT = Color("8cd8c0")
const MUTED = Color("bbb4c6")
var root = Control.new()
var stage = Control.new()
var title_font = SystemFont.new()
var world
var toast_box
var toast_generation = 0
var theme_music = AudioStreamPlayer.new()
var sound_on = true

const Glyph = preload("res://glyphs.gd")


func gap(parent):
	var node = Control.new()
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	parent.add_child(node)


func emblem(parent, key, tint = GOLD, px = 24):
	var img = TextureRect.new()
	img.texture = Glyph.icon(key, px)
	img.modulate = tint
	img.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	img.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(img)
	return img


func illustrated(b, key, tint = GOLD, px = 22):
	b.icon = Glyph.icon(key, px)
	b.add_theme_constant_override("h_separation", 9)
	for style in ["icon_normal_color", "icon_focus_color", "icon_pressed_color", "icon_hover_color"]:
		b.add_theme_color_override(style, tint)
	return b


func frame(parent, fill = "24263b", edge = "41435d", pad = 10):
	var card = PanelContainer.new()
	card.add_theme_stylebox_override("panel", skin(fill, edge, 11, pad))
	parent.add_child(card)
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return card


func chips(parent, total, occupied):
	var marks = row(parent, 5)
	for i in int(total):
		var tick = Panel.new()
		tick.add_theme_stylebox_override(
			"panel", skin("8cd8c0" if i < occupied else "3a3b53", "00000000", 4)
		)
		tick.custom_minimum_size.y = 7
		tick.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		marks.add_child(tick)


var language = preload("res://localization.gd").new()


func t(value):
	return language.t(value)


const HUD_SCALES = [70, 80, 90, 100, 110, 125, 150, 175, 200]
const DESIGN = Vector2(1440, 900)
var hud_percent = 100
var hud_margin = Vector2.ZERO


# Keep the same physical control sizes as the original 1280 x 800 window.
# The window draws text at display resolution. Small screens retain fit-to-screen.
func resize_hud():
	var window = get_window()
	var display = Vector2(window.size)
	if display.x <= 0 or display.y <= 0:
		return
	var factor = minf(8.0 / 9.0 * hud_percent / 100.0, minf(display.x / DESIGN.x, display.y / DESIGN.y))
	var canvas = Vector2i((display / factor).round()).max(Vector2i(DESIGN))
	if window.content_scale_size != canvas:
		window.content_scale_size = canvas
	position_hud()


func position_hud():
	hud_margin = ((get_viewport().get_visible_rect().size - DESIGN) * .5).max(Vector2.ZERO)
	if is_instance_valid(world) and "hud_height" in world:
		world.hud_height = DESIGN.y + hud_margin.y * 2
	for item in stage.get_children():
		if item.has_meta("hud_anchor"):
			item.position = item.get_meta("hud_origin") + item.get_meta("hud_anchor") * hud_margin
			if item.name == "LargeChat":
				resize_chat(item)


func pin(item, edge):
	item.set_meta("hud_origin", item.position)
	item.set_meta("hud_anchor", edge)
	item.position += edge * hud_margin
	if item.name == "LargeChat":
		resize_chat(item)


func resize_chat(item):
	var extra = Vector2(minf(hud_margin.x, 256), minf(hud_margin.y * 2, 420))
	item.size = Vector2(804, 544) + extra
	item.position.x -= extra.x


func pin_since(first, edge):
	for i in range(first, stage.get_child_count()):
		pin(stage.get_child(i), edge)


func setup():
	language.setup()
	title_font.font_names = PackedStringArray(["Georgia", "Cambria", "Times New Roman", "DejaVu Serif"])
	title_font.font_weight = 700
	add_child(root)
	root.size = Vector2(1440, 900)
	root.set_anchors_and_offsets_preset(Control.PRESET_CENTER, Control.PRESET_MODE_KEEP_SIZE)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(stage)
	stage.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	stage.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(theme_music)
	get_window().size_changed.connect(resize_hud)
	root.item_rect_changed.connect(position_hud)


func wipe():
	for n in stage.get_children():
		stage.remove_child(n)
		n.queue_free()


func skin(color, stroke = "00000000", radius = 10, pad = 0):
	var style = StyleBoxFlat.new()
	style.bg_color = Color(color)
	style.border_color = Color(stroke)
	style.set_border_width_all(1)
	style.set_corner_radius_all(radius)
	style.content_margin_left = pad
	style.content_margin_right = pad
	style.content_margin_top = pad * .79
	style.content_margin_bottom = pad * .79
	return style


func panel(parent, x, y, w, h, pad = 22, fill = "181929f8", edge = "614b43"):
	var box = PanelContainer.new()
	parent.add_child(box)
	box.position = Vector2(x, y)
	box.size = Vector2(w, h)
	var style = skin(fill, edge, 16, pad)
	style.shadow_color = Color("0807146e")
	style.shadow_size = 12
	box.add_theme_stylebox_override(
		"panel", Hearth.plate(Hearth.PANEL, pad, 24) if fill == "181929f8" else style
	)
	return column(box, 10)


func column(parent, space = 8):
	var col = VBoxContainer.new()
	parent.add_child(col)
	col.add_theme_constant_override("separation", space)
	col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return col


func row(parent, space = 8):
	var h = HBoxContainer.new()
	parent.add_child(h)
	h.add_theme_constant_override("separation", space)
	return h


func grid(parent, n):
	var g = GridContainer.new()
	parent.add_child(g)
	g.columns = n
	g.add_theme_constant_override("h_separation", 7)
	g.add_theme_constant_override("v_separation", 7)
	return g


func text(parent, value, sz = 18, color = CREAM, heading = false, wrap = false):
	return plain_text(parent, t(value), sz, color, heading, wrap)


func plain_text(parent, value, sz = 18, color = CREAM, heading = false, wrap = false):
	var l = Label.new()
	parent.add_child(l)
	l.text = str(value)
	if parent is HBoxContainer:
		l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_color_override("font_color", color)
	l.add_theme_font_size_override("font_size", Hearth.text_size(sz))
	if heading:
		l.add_theme_font_override("font", title_font)
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return l


func button(parent, value, action, primary = false, h = 46, translate_label = true, decorated = true):
	var b = Button.new()
	parent.add_child(b)
	b.text = t(value) if translate_label else value
	b.custom_minimum_size.y = h
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b.add_theme_font_size_override("font_size", Hearth.text_size(18))
	if decorated:
		Hearth.compact(b, primary)
		if h >= 46 and translate_label and value != "" and value != " ":
			Hearth.lettering(b, 19 if primary else 18, not primary)
	else:
		b.add_theme_stylebox_override("normal", skin("f2bf75", "ffe4a1", 9, 7))
		b.add_theme_stylebox_override("hover", skin("ffd898", "edc28d", 9, 7))
		b.add_theme_stylebox_override("pressed", skin("d69a56", "dba56b", 9, 7))
		b.add_theme_stylebox_override("focus", skin("00000000", "97e0cc", 9))
		for state in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
			b.add_theme_color_override(state, INK)
	b.pressed.connect(action)
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	return b


func dropdown(parent, height = 46, px = 18):
	var picker = OptionButton.new()
	parent.add_child(picker)
	picker.custom_minimum_size.y = height
	picker.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	picker.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	picker.add_theme_font_size_override("font_size", Hearth.text_size(px))
	picker.add_theme_icon_override("arrow", preload("res://hearth/arrow.svg"))
	picker.add_theme_constant_override("arrow_margin", 13)
	picker.add_theme_constant_override("h_separation", 9)
	Hearth.compact(picker, false)
	var popup = picker.get_popup()
	popup.add_theme_font_size_override("font_size", Hearth.text_size(px))
	popup.add_theme_stylebox_override("panel", Hearth.plate(Hearth.PANEL, 16, 22))
	popup.add_theme_stylebox_override("hover", Hearth.inset(8, Color(1.3, 1.35, 1.4)))
	popup.add_theme_color_override("font_color", CREAM)
	popup.add_theme_color_override("font_hover_color", GOLD)
	popup.add_theme_color_override("font_disabled_color", MUTED)
	popup.add_theme_constant_override("v_separation", 18)
	popup.add_theme_constant_override("h_separation", 9)
	popup.add_theme_icon_override("radio_checked", preload("res://hearth/checked.svg"))
	popup.add_theme_icon_override("radio_unchecked", preload("res://hearth/unchecked.svg"))
	return picker


func style_scroll(bar):
	bar.add_theme_stylebox_override("scroll", skin("0c2130", "355467", 5, 4))
	for state in ["grabber", "grabber_highlight", "grabber_pressed"]:
		bar.add_theme_stylebox_override(
			state, skin("c68646" if state == "grabber" else "f7c573", "ffe5a1", 5, 5)
		)


func field(parent, hint, value = "", limit = 16):
	var edit = LineEdit.new()
	parent.add_child(edit)
	edit.placeholder_text = t(hint)
	edit.text = value
	edit.max_length = limit
	edit.custom_minimum_size = Vector2(0, 46)
	edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	edit.add_theme_font_size_override("font_size", Hearth.text_size(18))
	edit.add_theme_stylebox_override("normal", Hearth.inset(14, Color(.59, .66, .76)))
	edit.add_theme_stylebox_override("focus", Hearth.inset(14))
	edit.add_theme_color_override("font_placeholder_color", MUTED)
	edit.add_theme_color_override("font_color", CREAM)
	edit.add_theme_color_override("caret_color", GOLD)
	edit.add_theme_color_override("selection_color", Color("347578"))
	return edit


func scroll(parent, h = 0):
	var s = ScrollContainer.new()
	parent.add_child(s)
	s.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	s.size_flags_vertical = Control.SIZE_EXPAND_FILL
	s.custom_minimum_size.y = h
	style_scroll(s.get_v_scroll_bar())
	return column(s)


func space(parent):
	var c = Control.new()
	parent.add_child(c)
	c.size_flags_vertical = Control.SIZE_EXPAND_FILL
	return c


func overlay(tint = "080b19b9", persistent = false):
	# Modal controls keep their centered design coordinates. The dimmer covers
	# the entire viewport, including the extra village visible on wide displays.
	var veil = Control.new()
	(root if persistent else stage).add_child(veil)
	veil.size = root.size
	var shade = ColorRect.new()
	shade.color = Color(tint)
	veil.add_child(shade)
	var layout = func():
		shade.position = -root.position
		shade.size = get_viewport().get_visible_rect().size
	layout.call()
	root.item_rect_changed.connect(layout)
	veil.tree_exiting.connect(func(): root.item_rect_changed.disconnect(layout))
	return veil


func notice(value):
	if is_instance_valid(toast_box):
		toast_box.queue_free()
	toast_generation += 1
	var n = toast_generation
	var col = panel(root, 345, 15, 750, 60, 16, "28253d", "bd8a59")
	toast_box = col.get_parent()
	text(col, value, 18, GOLD, false, true).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	await get_tree().create_timer(3.6).timeout
	if n == toast_generation and is_instance_valid(toast_box):
		toast_box.queue_free()
