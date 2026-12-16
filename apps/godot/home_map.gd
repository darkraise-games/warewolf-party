extends Control

# The camera keeps height, so the landmark positions move with the village
# while the plaques, type and crest follow the player's HUD setting.
const Hearth = preload("res://hearth.gd")
const CREST = preload("res://hearth/map_crest.svg")
const CREST_SIZE = Vector2(450, 220)
const TAG_SIZE = Vector2(244, 70)
const PLAY_SIZE = Vector2(332, 112)
var view
var world
var crest
var tags = []
var targets = []


func build(game):
	name = "VillageMap"
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	game.stage.add_child(self)
	position = game.DESIGN * .5
	world = game.world
	view = game.village_view
	view.material.set_shader_parameter("menu_map", true)
	crest = Hearth.image(self, CREST, Vector2.ZERO, CREST_SIZE)
	crest.name = "MapTitle"
	var words = game.t("Werewolf\nLies by Firelight").split("\n")
	for i in words.size():
		# Reserve the edges of the subtitle for the brass stars.
		var width = 384 if i == 0 else 334
		var y = 86 if i == 0 else 131
		var size_px = 48 if i == 0 else 26
		if game.language.code == "vi":
			y = 91 if i == 0 else 132
			size_px = 38 if i == 0 else 24
		var label = game.hud.center(
			crest, words[i].to_upper(), Vector2((CREST_SIZE.x - width) / 2, y),
			Vector2(width, 70), size_px
		)
		if i == 1:
			label.add_theme_color_override("font_color", Color("ffdf92"))
		label.add_theme_color_override("font_outline_color", Color("331c21"))
		label.add_theme_constant_override("outline_size", 4)
		label.add_theme_color_override("font_shadow_color", Color("35161b"))
		label.add_theme_constant_override("shadow_offset_y", 4)
	add_action(game, "Story", game.chapters, "book")
	add_action(game, "Online", game.find_match, "globe")
	add_action(game, "Wardrobe", game.wardrobe, "shirt")
	add_action(game, "Play", game.play_menu, "fire", true)
	view.resized.connect(layout)
	view.view.size_changed.connect(layout)
	layout()


func _exit_tree():
	world.set_menu_camera(false)
	view.material.set_shader_parameter("menu_map", false)


func add_action(game, title, action, key, primary = false):
	var tag = game.button(self, title, action, primary, 0)
	tag.name = title
	game.hud.plaque(
		tag, key, primary, false, 49 if primary else 24,
		68 if primary else 37, 182 if primary else 148
	)
	tag.icon_alignment = HORIZONTAL_ALIGNMENT_LEFT
	for state in ["normal", "hover", "pressed", "hover_pressed", "disabled"]:
		var style = tag.get_theme_stylebox(state)
		if not primary:
			style.texture = preload("res://hearth/hud/menu.svg")
		style.content_margin_left = 42 if primary else 24
		style.content_margin_right = 37 if primary else 22
		style.content_margin_top = 5
		style.content_margin_bottom = 14 if primary else 11
	tag.size = PLAY_SIZE if primary else TAG_SIZE
	tags.append(tag)
	# Tapping the building or fire performs the same action as its label.
	var area = game.button(self, "", action, false, 0)
	area.self_modulate = Color.TRANSPARENT
	area.tooltip_text = game.t(title)
	area.accessibility_name = area.tooltip_text
	area.name = title + "Target"
	area.focus_mode = Control.FOCUS_NONE
	area.mouse_entered.connect(func(): tag.modulate = Color(1.25, 1.22, 1.15))
	area.mouse_exited.connect(func(): tag.modulate = Color.WHITE)
	move_child(area, 0)
	targets.append(area)


func project(point):
	var uv = world.cam.unproject_position(point) / Vector2(view.view.size)
	return (uv - Vector2(.5, .5)) * view.size


func layout():
	var height = view.size.y
	crest.position = Vector2(-CREST_SIZE.x * .5, 9 - height * .5)
	for i in world.markers.size():
		var center = project(world.markers[i].position)
		var limit = (view.size.x - TAG_SIZE.x) * .5 - 16
		center.x = clampf(center.x, -limit, limit)
		tags[i].position = (center - TAG_SIZE * .5).round()
		var house = project(Vector3((i - 1) * 8.55, 1.8, -11.4))
		var house_top = house.y - .10 * height
		if i == 1:
			house_top = maxf(house_top, ceilf(crest.get_rect().end.y))
		targets[i].size = Vector2(.17 * height, tags[i].position.y - house_top)
		targets[i].position = Vector2(house.x - .085 * height, house_top).round()
	tags[3].position = (Vector2(0, height * .35) - PLAY_SIZE * .5).round()
	targets[3].size = Vector2(.115, .105) * height
	targets[3].position = (project(Vector3.UP * .8) - targets[3].size * .5).round()
	queue_redraw()


func _draw():
	for i in [0, 2, 3]:
		var finish = tags[i].position + Vector2(tags[i].size.x * .5, 5)
		var start = finish - Vector2(0, 33 if i == 3 else 26)
		draw_line(start, finish, Color("381b20"), 7, true)
		draw_line(start, finish, Color("ffd476"), 3, true)
		draw_circle(start, 8, Color("431c1c"), true, -1, true)
		draw_circle(start, 5.5, Color("ffbd5c"), true, -1, true)
		draw_circle(start - Vector2(1, 1), 2.5, Color("fff4b7"), true, -1, true)

