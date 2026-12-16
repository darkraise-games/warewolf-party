extends Control

const Dress = preload("res://costume.gd")
const HAIR = ["442c32", "bd653a", "392634", "d2b26d", "756055", "583f37"]
const SKIN = ["f1b584", "c18058", "f8cbab", "99583c"]
const STYLES = ["Winter cap", "Topknot", "Wide brim", "Twin braids"]
const CLOTH = [
	"Ember", "Tide", "Honey", "Iris", "River", "Fern", "Berry", "Pine", "Coral", "Oak", "Dusk", "Wheat"
]
var game
var data
var model
var studio
var clock = 0.0
var angle = -.22
var dragging = false
var title
var subtitle
var swatches = []
var hat
var selectors = {}
var slot_buttons = []
var store_buttons = []
var turn = 0.0


func setup(owner, traveler, personal):
	game = owner
	data = traveler
	game.stage.add_child(self)
	size = Vector2(540, 796)
	position = Vector2(165, 51) if personal else Vector2(190, 51)
	mouse_default_cursor_shape = Control.CURSOR_DRAG
	var canvas = TextureRect.new()
	canvas.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	canvas.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(canvas)
	canvas.position = Vector2(27, 81)
	canvas.size = Vector2(486, 500)
	canvas.mouse_filter = Control.MOUSE_FILTER_IGNORE
	studio = SubViewport.new()
	var tier = game.world.geometry.detail
	studio.size = Vector2i(486, 500) * [1, 1, 2, 3][tier]
	studio.own_world_3d = true
	studio.transparent_bg = true
	studio.msaa_3d = [Viewport.MSAA_DISABLED, Viewport.MSAA_2X, Viewport.MSAA_4X, Viewport.MSAA_4X][tier]
	canvas.add_child(studio)
	canvas.texture = studio.get_texture()
	var cam = Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = 3.34
	cam.environment = Environment.new()
	cam.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	cam.environment.ambient_light_color = Color("ddd5ff")
	cam.environment.ambient_light_energy = .68
	studio.add_child(cam)
	cam.position = Vector3(0, 2.55, 6)
	cam.look_at(Vector3(0, 1.47, 0))
	for i in range(2):
		var lamp = DirectionalLight3D.new()
		studio.add_child(lamp)
		lamp.rotation_degrees = Vector3(-38, -34 if i == 0 else 142, 0)
		lamp.light_energy = 1.05 if i == 0 else 1.65
		lamp.light_color = Color("ffdfb5") if i == 0 else Color("9cdaff")
	label_at("T H E    H O L L O W", 27, 18, game.GOLD)
	title = label_at("", 587, 39, game.CREAM, true)
	rename_traveler(data.name)
	subtitle = label_at("", 644, 17, game.MINT)
	if personal:
		var stats = [data.won, data.played, preload("res://story_progress.gd").total(data)]
		for i in range(3):
			label_at(str(int(stats[i])), 695, 29, game.CREAM, true, i)
			label_at(["WINS", "MATCHES", "STARS"][i], 735, 14, game.GOLD, false, i)
	else:
		label_at(
			"Spirit" if not data.alive else "At the fire" if data.get("online", true) else "Away",
			704,
			25,
			game.CREAM,
			true
		)
	refresh()


func label_at(s, y, font_size, color, heading = false, slot = -1):
	var label = game.text(self, s, font_size, color, heading)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.clip_text = true
	label.position = Vector2(19 if slot < 0 else 21 + slot * 166, y)
	label.size.x = 502 if slot < 0 else 166
	return label


func rename_traveler(value):
	title.text = value if value else "Aster"


func dressing_room(owner):
	var draft = owner.profile.duplicate(true)
	setup(owner, draft, true)
	var col = game.panel(game.stage, 753, 38, 620, 824, 26)
	var header = game.row(col)
	game.text(header, "Wardrobe", 34, game.CREAM, true)
	game.gap(header)
	var shuffle = game.button(header, "Shuffle", randomize_look, false, 42)
	shuffle.size_flags_horizontal = Control.SIZE_SHRINK_END
	game.text(col, "Drag to rotate. Equip to save your changes.", 17, game.MUTED, false, true)
	var outfits = game.row(col, 16)
	choose_piece(game.column(outfits), "OUTFIT", "outfit", Dress.OUTFITS)
	choose_piece(game.column(outfits), "ACCESSORY", "accessory", Dress.EXTRAS)
	wardrobe(col)
	game.space(col)
	game.text(col, "SAVED LOOKS", 15, game.GOLD)
	var slots = game.row(col)
	for i in range(Dress.SLOTS):
		var stack = game.column(slots)
		var b = game.button(stack, "", try_on.bind(i), false, 76)
		b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		slot_buttons.append(b)
		var write = game.button(stack, "Store", store_look.bind(i), false, 38)
		store_buttons.append(write)
	reflect_draft()
	game.space(col)
	var actions = game.row(col)
	game.button(actions, "Cancel", done.bind(false))
	game.button(actions, "Equip", done.bind(true), true)


func choose_piece(col, label, key, items):
	game.text(col, label, 15, game.GOLD)
	var picker = game.dropdown(col, 48)
	picker.name = key
	for item in items:
		picker.add_item(game.t(item))
	selectors[key] = picker
	picker.item_selected.connect(select_piece.bind(key))


func select_piece(index, key):
	data[key] = index
	turn = 0 if game.world.reduced else .42
	refresh()


func randomize_look():
	for key in Dress.FIELDS:
		data[key] = randi_range(0, Dress.FIELDS[key] - 1)
	reflect_draft()


func try_on(index):
	if index < data.favorites.size() and data.favorites[index] != null:
		data.merge(data.favorites[index], true)
		reflect_draft()


func store_look(index):
	if data.favorites.size() <= index:
		data.favorites.resize(index + 1)
	data.favorites[index] = Dress.appearance(data)
	reflect_draft()


func reflect_draft():
	for key in selectors:
		selectors[key].select(int(data[key]))
	for i in range(slot_buttons.size()):
		var item = data.favorites[i] if i < data.favorites.size() else null
		var label = game.t("Empty") if item == null else game.t(Dress.OUTFITS[int(item.outfit)])
		var b = slot_buttons[i]
		b.text = str(i + 1) + "  ·  " + label
		b.tooltip_text = label
		b.disabled = item == null
		b.add_theme_color_override(
			"font_color",
			game.CREAM if item == null else Color(game.world.CLOAKS[int(item.skin)]).lightened(.48)
		)
		store_buttons[i].text = game.t("Store" if item == null else "Replace")
	refresh()


func done(equip):
	if equip:
		game.profile.merge(Dress.appearance(data), true)
		game.profile.favorites = data.favorites.duplicate(true)
		game.save()
	game.home()


func wardrobe(col):
	game.text(col, "CLOAK", 15, game.GOLD)
	palette(col, game.world.CLOAKS, 0, 6)
	var row = game.row(col)
	game.button(row, "‹", change.bind(1, -1), false, 40)
	hat = game.text(row, "", 17, game.CREAM)
	hat.custom_minimum_size.x = 200
	hat.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	game.button(row, "›", change.bind(1, 1), false, 40)
	var two = game.row(col, 22)
	var left = game.column(two)
	var right = game.column(two)
	game.text(left, "HAIR", 15, game.GOLD)
	game.text(right, "COMPLEXION", 15, game.GOLD)
	palette(left, HAIR, 2, 6)
	palette(right, SKIN, 3, 4)
	refresh_controls()


func palette(col, colors, part, columns):
	var grid = game.grid(col, columns)
	for i in range(colors.size()):
		var b = game.button(grid, " ", change.bind(part, i), false, 35)
		b.add_theme_font_size_override("font_size", 14)
		b.add_theme_color_override(
			"font_color", game.CREAM if Color(colors[i]).get_luminance() < .35 else game.INK
		)
		b.draw.connect(draw_selection.bind(b))
		swatches.append([b, part, i, colors[i]])


func draw_selection(b):
	if b.get_meta("chosen", false):
		var c = b.size * .5
		b.draw_colored_polygon(
			PackedVector2Array(
				[c + Vector2(0, -6), c + Vector2(6, 0), c + Vector2(0, 6), c + Vector2(-6, 0)]
			),
			b.get_theme_color("font_color")
		)


func change(part, index):
	var look = game.world.costume(data.skin, data.look)
	match part:
		0:
			data.skin = index
		1:
			look = (look & ~3) + posmod(look + index, 4)
		2:
			look = (look & 15) + index * 16
		3:
			look = (look & ~12) + index * 4
	data.look = look
	turn = .42 if not game.world.reduced else 0.0
	game.sounds.cue("choose")
	refresh()


func refresh_controls():
	var look = game.world.costume(data.skin, data.get("look", -1))
	var values = [int(data.skin), look % 4, look / 16, (look / 4) % 4]
	subtitle.text = (
		(game.t("%s cloak    /    %s") % [game.t(CLOTH[values[0]]), game.t(STYLES[values[1]])]).to_upper()
	)
	if data.get("outfit", 0) or data.get("accessory", 0):
		var outfit = game.t(Dress.OUTFITS[int(data.get("outfit", 0))])
		var extra = game.t(Dress.EXTRAS[int(data.get("accessory", 0))])
		subtitle.text = (outfit + "    /    " + extra if data.get("accessory", 0) else outfit).to_upper()
	if not hat:
		return
	hat.text = game.t(STYLES[values[1]])
	for s in swatches:
		var active = s[2] == values[s[1]]
		s[0].set_meta("chosen", active)
		s[0].queue_redraw()
		for state in ["normal", "hover", "pressed"]:
			var swatch = game.skin(s[3], "fff3c8" if active or state != "normal" else "65556c", 7, 2)
			swatch.set_border_width_all(3 if state != "normal" else (2 if active else 1))
			s[0].add_theme_stylebox_override(state, swatch)


func refresh():
	refresh_controls()
	if model:
		model.node.hide()
		model.node.queue_free()
	model = game.world.character(data, Vector3.ZERO)
	model.node.reparent(studio, false)
	for n in [model.label, model.shadow, model.cue, model.ring, model.badge]:
		n.hide()
	model.node.rotation.y = angle
	if game.world.reduced:
		studio.render_target_update_mode = SubViewport.UPDATE_ONCE
	model.body.position.y = .05
	game.world.council.legs(model, 0.0)
	model.limbs[1].rotation.z = -.23
	model.limbs[3].rotation.z = .23
	queue_redraw()


func _gui_input(event):
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		dragging = event.pressed
	if dragging and event is InputEventMouseMotion:
		angle += event.relative.x * .011
		if game.world.reduced:
			model.node.rotation.y = angle
			studio.render_target_update_mode = SubViewport.UPDATE_ONCE


func _process(delta):
	if game.world.reduced:
		return
	clock += delta
	turn = maxf(0.0, turn - delta)
	model.node.rotation.y = angle + turn * sin(turn * 15.0)
	if not game.world.reduced and not dragging:
		model.node.rotation.y += .11 * sin(clock * 1.2)
		model.head.rotation.z = .045 * cos(clock * 1.6)
		model.chest.position.y = .72 + .018 * sin(clock * 2.7)
		model.chest.rotation.y = .1 * sin(clock * 1.65)
		model.head.rotation.y = .16 * cos(clock * 1.35)
		game.world.council.expression(model, clock, 0.0, false)
		var wave = smoothstep(0, .55, clock) * smoothstep(0, .65, 2.4 - clock)
		model.limbs[3].rotation.z = .23 + 1.45 * wave
		model.elbows[1].rotation.z = wave * (.91 + .37 * sin(clock * 12.5))
		model.elbows[0].rotation.x = -.26 + .10 * sin(clock * 2.7)


func _draw():
	var accent = Color(game.world.CLOAKS[int(data.skin)])
	var box = game.skin("141729fc", "e3b878", 26)
	box.shadow_size = 24
	box.shadow_color = Color("0b0a1da0")
	draw_style_box(box, Rect2(Vector2.ZERO, size))
	draw_style_box(game.skin("1b1e36", "73604b", 20), Rect2(9, 9, 522, 778))
	for x in [108, 432]:
		var star = PackedVector2Array()
		for i in range(8):
			star.append(Vector2(x, 40) + Vector2.RIGHT.rotated(TAU * i / 8) * (7 if i % 2 == 0 else 2.6))
		draw_colored_polygon(star, game.GOLD)
	var center = Vector2(270, 322)
	draw_circle(center, 233, Color("292e4a").lerp(accent, .18))
	draw_arc(center, 241, 0, TAU, 120, Color("9c825e"), 1.7, true)
	draw_arc(center, 232, 0, TAU, 120, Color("ddbd84"), 1.3, true)
	draw_circle(Vector2(386, 226), 55, Color("ffe1a2"))
	draw_circle(Vector2(402, 212), 52, Color("292e4a").lerp(accent, .18))
	for i in range(45):
		var point = center + Vector2.RIGHT.rotated(i * 2.41) * (99 + i * 37 % 119)
		draw_circle(point, 1.15 + (i % 3) * .46, Color("fff1caa9"))
	for i in range(13):
		var x = 72 + i * 33
		var y = 386 + (i * 17) % 43 + 43 * sin(i * .52)
		var h = 57 + i * 37 % 119
		for j in range(3):
			var pt = Vector2(x, y + j * 22)
			var r = (20 + j * 9) * h / 132
			draw_colored_polygon(
				PackedVector2Array([pt - Vector2(r, 0), pt - Vector2(0, h * .6), pt + Vector2(r, 0)]),
				Color("191e35")
			)
	for i in range(3):
		draw_colored_polygon(
			PackedVector2Array(
				[
					Vector2(25, 475 + i * 35),
					Vector2(215, 424 + i * 57),
					Vector2(515, 464 + i * 18),
					Vector2(515, 574),
					Vector2(25, 574)
				]
			),
			[Color("202744"), Color("242a45"), Color("1b1e36")][i]
		)
	draw_set_transform(Vector2(270, 549), 0, Vector2(1, .17))
	draw_circle(Vector2.ZERO, 146, Color("101427"))
	draw_arc(Vector2.ZERO, 147, 0, TAU, 90, Color("b08b64"), 4, true)
	draw_set_transform(Vector2.ZERO, 0)
	for y in [65, 681]:
		draw_line(Vector2(56, y), Vector2(484, y), Color("766044"), 1.2)
		draw_colored_polygon(
			PackedVector2Array(
				[Vector2(261, y), Vector2(270, y - 5), Vector2(279, y), Vector2(270, y + 5)]
			),
			game.GOLD
		)
