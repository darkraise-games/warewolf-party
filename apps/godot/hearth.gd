extends RefCounted

const FACE = preload("res://hearth/HollowCarved.ttf")
const BLUE = preload("res://hearth/blue.svg")
const AMBER = preload("res://hearth/amber.svg")
const PANEL = preload("res://hearth/frame.svg")
const MEDAL = preload("res://hearth/medal.svg")
const DIAL = preload("res://hearth/dial.svg")
const ART = {
	"fire": preload("res://hearth/fire.svg"),
	"vote": preload("res://hearth/gavel.svg"),
	"talk": preload("res://hearth/talk.svg"),
	"shield": preload("res://hearth/shield.svg"),
	"wolf": preload("res://hearth/wolf.svg")
}
const Glyph = preload("res://glyphs.gd")


static func plate(texture, pad = 12, bevel = 18, tint = Color.WHITE):
	var style = StyleBoxTexture.new()
	style.texture = texture
	style.modulate_color = tint
	for side in [SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM, SIDE_LEFT]:
		style.set_texture_margin(side, 24)
		style.set_expand_margin(side, 0)
		style.set_content_margin(side, pad if side in [SIDE_LEFT, SIDE_RIGHT] else pad * .78)
	# Preserve the end caps on compact and wide buttons alike.
	style.set_texture_margin(SIDE_TOP, bevel)
	style.set_texture_margin(SIDE_BOTTOM, bevel + 3)
	return style


static func inset(pad = 10, tint = Color.WHITE):
	var style = plate(preload("res://hearth/inset.svg"), pad, 10, tint)
	style.set_texture_margin(SIDE_LEFT, 13)
	style.set_texture_margin(SIDE_RIGHT, 13)
	style.content_margin_top = 5
	style.content_margin_bottom = 5
	return style


static func compact(b, active):
	if active:
		button(b, true, 0)
	else:
		b.add_theme_stylebox_override("normal", inset())
		b.add_theme_stylebox_override("hover", inset(10, Color(1.3, 1.35, 1.4)))
		b.add_theme_stylebox_override("pressed", inset(10, Color(.76, .84, .90)))
		b.add_theme_stylebox_override("hover_pressed", inset())
		b.add_theme_stylebox_override("disabled", inset(10, Color(.55, .6, .66)))
		for state in ["font_color", "font_pressed_color", "font_hover_color", "font_focus_color"]:
			b.add_theme_color_override(state, Color("fff1ca"))
	b.add_theme_color_override("font_disabled_color", Color("a3bbbf"))
	var focus = StyleBoxFlat.new()
	focus.bg_color = Color.TRANSPARENT
	focus.border_color = Color("9cf8dc")
	focus.set_border_width_all(2)
	focus.set_corner_radius_all(10)
	b.add_theme_stylebox_override("focus", focus)


static func panel(col, pad = 18):
	col.get_parent().add_theme_stylebox_override("panel", plate(PANEL, pad, 24))
	return col


static func image(parent, texture, at, dimensions):
	var pic = TextureRect.new()
	parent.add_child(pic)
	pic.texture = texture
	pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	pic.position = at
	pic.size = dimensions
	pic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return pic


# Hollow Carved reserves headroom for stacked accents. Center the 700-unit
# capital letters on their line without shrinking the line or clipping accents.
static var centered_faces = {}


static func centered_face(px):
	var lift = roundi((FACE.get_ascent(px) - FACE.get_descent(px) - .7 * px) / 2.0)
	if not centered_faces.has(lift):
		var variant = FontVariation.new()
		variant.base_font = FACE
		variant.spacing_top = -lift
		variant.spacing_bottom = lift
		centered_faces[lift] = variant
	return centered_faces[lift]


# Enlarge small print most. Cap the increase for headings inside illustrated frames.
static func text_size(base: int) -> int:
	return base + mini(5, roundi(base * .2))


static func lettering(label, px, shadow = true, limit = 0):
	px = text_size(px)
	while (
		limit > 0 and px > 13
		and FACE.get_string_size(label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x > limit
	):
		px -= 1
	var centered = label is Button or label.vertical_alignment == VERTICAL_ALIGNMENT_CENTER
	label.add_theme_font_override("font", centered_face(px) if centered else FACE)
	label.add_theme_font_size_override("font_size", px)
	if shadow:
		label.add_theme_color_override("font_shadow_color", Color("100d17cc"))
		label.add_theme_constant_override("shadow_offset_y", maxi(2, px / 16))
		label.add_theme_constant_override("shadow_offset_x", 1)
	return label


static func fit(label, px, limit):
	return lettering(label, px, true, limit)


static func button(b, primary = false, px = 22, key = "", icon_size = 28, stacked = false):
	var base = AMBER if primary else BLUE
	for state in ["normal", "hover", "pressed", "hover_pressed", "disabled"]:
		var tint = Color.WHITE
		match state:
			"hover":
				tint = Color(1.25, 1.23, 1.19)
			"pressed", "hover_pressed":
				tint = Color(.83, .77, .72)
			"disabled":
				tint = Color(.62, .62, .62)
		var style = plate(base, 8, 18, tint)
		# The lower edge of the wooden frame projects below its face.
		style.content_margin_top = 4
		style.content_margin_bottom = 9
		if stacked:
			style.content_margin_top = 12
			style.content_margin_bottom = 11
		b.add_theme_stylebox_override(state, style)
	for state in ["font_color", "font_hover_color", "font_focus_color", "font_pressed_color"]:
		b.add_theme_color_override(state, Color("442019" if primary else "fff1ca"))
	if px:
		lettering(b, px, not primary)
	if key:
		var icon = ART.get(key)
		if not icon:
			icon = Glyph.icon(key, icon_size)
			for state in [
				"icon_normal_color", "icon_hover_color", "icon_focus_color", "icon_pressed_color"
			]:
				b.add_theme_color_override(state, Color("582615" if primary else "ffdb8b"))
		b.icon = icon
		b.add_theme_constant_override("icon_max_width", icon_size)
		if stacked:
			b.expand_icon = true
			b.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
			b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
			b.add_theme_constant_override("v_separation", 0)
		else:
			b.add_theme_constant_override("h_separation", 10)
			b.icon_alignment = HORIZONTAL_ALIGNMENT_LEFT
			for state in ["normal", "hover", "pressed", "hover_pressed", "disabled"]:
				var box = b.get_theme_stylebox(state)
				box.content_margin_left = 30 if icon_size >= 28 else 18
				box.content_margin_right = 22 if icon_size >= 28 else 15
	return b


static func portrait(parent, person, pixels, colors):
	var badge = Control.new()
	parent.add_child(badge)
	badge.custom_minimum_size = Vector2.ONE * pixels
	badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var style = preload("res://world.gd").costume(person.skin, person.get("look", -1))
	var face = Color(["f1b584", "c18058", "f8cbab", "99583c"][(style / 4) % 4])
	var hair = Color(["442c32", "bd653a", "392634", "d2b26d", "756055", "583f37"][style / 16])
	var dye = Color(colors[int(person.skin)])
	badge.draw.connect(
		func():
			badge.draw_set_transform(Vector2.ZERO, 0, Vector2.ONE * pixels / 100.0)
			badge.draw_circle(Vector2(50, 50), 49, Color("522f22"), true, -1, true)
			badge.draw_circle(Vector2(50, 50), 46, Color("ffda83"), true, -1, true)
			badge.draw_circle(Vector2(50, 50), 41, dye.darkened(.48), true, -1, true)
			badge.draw_circle(Vector2(50, 68), 22, dye)
			badge.draw_circle(Vector2(50, 44), 34, hair)
			badge.draw_circle(Vector2(50, 50), 27, face, true, -1, true)
			badge.draw_arc(Vector2(50, 55), 10, .85, 2.3, 12, Color("8b4739"), 2, true)
			for side in [-1, 1]:
				badge.draw_circle(Vector2(50 + 12 * side, 51), 3.9, Color("302131"))
				badge.draw_circle(Vector2(49 + 12 * side, 50), 1.4, Color.WHITE)
				if person.get("accessory", 0) == 1:
					badge.draw_arc(Vector2(50 + 12 * side, 51), 10, 0, TAU, 16, Color("673720"), 2.5, true)
			badge.draw_arc(Vector2(50, 49), 28, PI * 1.08, PI * 1.93, 16, hair, 14, true)
			if style % 4 in [0, 2]:
				badge.draw_arc(Vector2(50, 46), 27, PI * 1.15, PI * 1.85, 16, dye, 16, true)
				badge.draw_line(Vector2(14, 34), Vector2(86, 34), dye.lightened(.24), 7, true)
				if style % 4 == 0:
					badge.draw_circle(Vector2(50, 11), 7, Color("ffcd69"))
			elif style % 4 == 1:
				badge.draw_circle(Vector2(73, 21), 13, hair)
			else:
				for x in [20, 80]:
					badge.draw_circle(Vector2(x, 65), 10, hair)
	)
	return badge
