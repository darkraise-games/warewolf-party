extends Control

const CHART = preload("res://art/world_atlas.png")
const SIZE = Vector2(1200, 800)
const SPAN = Vector2(2.56, 2.04)
static var miniature: Texture2D
var maps
var selected = -1
var turn = Vector2.ZERO
var sphere = TextureRect.new()
var motion: Tween


func build(parent, plans, diameter, index):
	name = "WorldGlobe"
	mouse_filter = MOUSE_FILTER_IGNORE
	size = Vector2.ONE * diameter
	parent.add_child(self)
	maps = plans
	# Downsample once so distant coastlines stay stable as the globe turns.
	if not miniature:
		var terrain = CHART.get_image()
		if terrain:
			terrain.resize(600, 400, Image.INTERPOLATE_LANCZOS)
			terrain.generate_mipmaps()
			miniature = ImageTexture.create_from_image(terrain)
		else:
			miniature = CHART
	sphere.texture = miniature
	sphere.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	sphere.texture_filter = TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	sphere.material = ShaderMaterial.new()
	sphere.material.shader = preload("res://world_globe.gdshader")
	sphere.material.set_shader_parameter("span", SPAN)
	sphere.mouse_filter = MOUSE_FILTER_IGNORE
	sphere.show_behind_parent = true
	add_child(sphere)
	sphere.size = size * .90
	sphere.position = size * .05
	focus(index, true)


func angles(index):
	var location = maps[index].atlas
	return (Vector2(location[0], location[1]) / SIZE - Vector2(.5, .5)) * SPAN


func focus(index, immediate):
	selected = index
	if motion:
		motion.kill()
	# Limit tilt to keep even the most distant settlements on the visible face.
	var target = angles(index) * Vector2(.20, .16)
	if immediate:
		orient(target)
	else:
		motion = create_tween()
		motion.tween_method(orient, turn, target, .45).set_trans(Tween.TRANS_SINE).set_ease(
			Tween.EASE_IN_OUT
		)


func orient(value):
	turn = value
	sphere.material.set_shader_parameter("turn", turn)
	queue_redraw()


func marker(index):
	var geo = angles(index)
	var lon = geo.x - turn.x
	var y = sin(geo.y) * cos(turn.y) - cos(geo.y) * cos(lon) * sin(turn.y)
	return size * .5 + Vector2(cos(geo.y) * sin(lon), y) * size.x * .45


func nearest(point):
	var best = -1
	var distance = 16.0
	for i in maps.size():
		var d = point.distance_to(marker(i))
		if d < distance:
			best = i
			distance = d
	return best


func _draw():
	var radius = size.x * .45
	var center = size * .5
	draw_arc(center, radius + 3, 0, TAU, 110, Color("142035"), 8, true)
	draw_arc(center, radius + 4, 0, TAU, 110, Color("e1ac60"), 2, true)
	draw_arc(center, radius, 0, TAU, 110, Color("9ad5c4"), 1.5, true)
	for i in 32:
		var axis = Vector2.from_angle(TAU * i / 32)
		draw_line(
			center + axis * (radius + 5),
			center + axis * (radius + (9 if i % 4 == 0 else 6)),
			Color("f2c277"),
			2,
			true
		)
	for i in maps.size():
		if i != selected:
			var p = marker(i)
			draw_circle(p, clampf(radius * .03, 2.7, 4), Color("102639"), true, -1, true)
			draw_circle(p, clampf(radius * .019, 1.55, 2.6), Color("fff1b7"), true, -1, true)
	var pos = marker(selected)
	draw_circle(pos, 11, Color("ffac334d"), true, -1, true)
	draw_circle(pos, 8, Color("4f2516"), true, -1, true)
	draw_circle(pos, 6, Color("ff8229"), true, -1, true)
	draw_circle(pos, 3.5, Color("fff9c4"), true, -1, true)
	draw_arc(pos, 9, 0, TAU, 32, Color("fff0a5"), 1.7, true)
