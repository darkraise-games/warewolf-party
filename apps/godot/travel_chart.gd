extends Control

# A single travel graph in chart space drives the selectable roads and travel token.
signal picked(index)
signal arrived
const Globe = preload("res://world_globe.gd")
const Hearth = preload("res://hearth.gd")
const INK = Color("172239")
const GOLD = Color("ffcf70")
var plaque = Hearth.inset(0)
var graph = AStar2D.new()
var maps
var names = []
var origin = -1
var selected = -1
var route = PackedInt64Array()
var route_km = 0.0
var zoom = 1.0
var offset = Vector2.ZERO
var pressing = false
var dragged = false
var press_at = Vector2.ZERO
var hot = -1
var travel = -1.0


func build(game):
	name = "TravelChart"
	clip_contents = true
	size = Vector2(1002, 668)
	maps = game.world.land.MAPS
	origin = game.village_id
	mouse_exited.connect(func(): hover(-1))
	for i in maps.size():
		var plan = maps[i]
		names.append(game.t(plan.name))
		graph.add_point(i, Vector2(plan.atlas[0], plan.atlas[1]))
	for i in maps.size():
		for other in maps[i].links:
			if other > i:
				graph.connect_points(i, int(other))
	set_process(false)


func point(i):
	return offset + graph.get_point_position(i) * zoom * size / Globe.SIZE


func choose(index):
	selected = index
	route = graph.get_id_path(origin, index)
	route_km = 0.0
	for i in range(1, route.size()):
		route_km += distance(i)
	if not Rect2(Vector2.ZERO, size).grow(-48).has_point(point(index)):
		shift(size * .5 - point(index))
	queue_redraw()


func distance(i):
	return graph.get_point_position(route[i - 1]).distance_to(graph.get_point_position(route[i]))


func depart():
	pressing = false
	zoom_at(1.0, size * .5)
	travel = 0.0
	set_process(true)


func _process(delta):
	travel += delta * maxf(290, route_km / 3.5)
	queue_redraw()
	if travel >= route_km:
		set_process(false)
		arrived.emit()


func zoom_at(level, pivot):
	if travel >= 0:
		return
	var factor = clampf(level, 1, 3.5)
	offset = pivot + (offset - pivot) * factor / zoom
	zoom = factor
	shift(Vector2.ZERO)


func shift(delta):
	offset = (offset + delta).clamp(size * (1.0 - zoom), Vector2.ZERO)
	queue_redraw()


func hit(pos):
	var nearest = -1
	var best = 29.0
	for i in maps.size():
		var marker = point(i)
		var d = pos.distance_to(marker)
		if d < best:
			best = d
			nearest = i
	if nearest == -1:
		for i in maps.size():
			if label_rect(i).has_point(pos):
				return i
	return nearest


func hover(index):
	if hot != index:
		hot = index
		mouse_default_cursor_shape = CURSOR_POINTING_HAND if hot >= 0 else CURSOR_DRAG
		queue_redraw()


func _gui_input(event):
	if travel >= 0:
		return
	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				press_at = event.position
				pressing = true
				dragged = false
			else:
				if pressing and not dragged:
					var id = hit(event.position)
					if id >= 0:
						picked.emit(id)
				pressing = false
		elif event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
			zoom_at(zoom * (1.25 if event.button_index == MOUSE_BUTTON_WHEEL_UP else .8), event.position)
	elif event is InputEventMouseMotion:
		if pressing and (dragged or event.position.distance_to(press_at) > 7):
			dragged = true
			shift(event.relative)
		else:
			hover(hit(event.position))
	elif event is InputEventMagnifyGesture:
		zoom_at(zoom * event.factor, event.position)


func label_rect(i):
	var width = minf(
		150, Hearth.FACE.get_string_size(names[i], HORIZONTAL_ALIGNMENT_LEFT, -1, 19).x + 16
	)
	return Rect2(point(i) + Vector2(-width * .5, 16), Vector2(width, 26))


func village(i):
	var p = point(i)
	var active = i == selected
	var focus = active or i == hot
	var ring = GOLD if focus else (Color("9dfbe1") if i == origin else Color("efdeb0"))
	var radius = 18 if focus else 13
	draw_circle(p + Vector2(1, 3), radius + 3, Color("12203885"), true, -1, true)
	draw_circle(p, radius + 2, INK, true, -1, true)
	draw_circle(p, radius, ring, true, -1, true)
	draw_circle(p, radius - 2, Color("ffb246") if active else Color("1c3647"), true, -1, true)
	if active:
		draw_arc(p, 25, 0, TAU, 48, Color("ffea98"), 2.4, true)
		draw_colored_polygon([p + Vector2(-8, -34), p + Vector2(8, -34), p + Vector2(0, -23)], GOLD)
		draw_texture_rect(Hearth.ART.fire, Rect2(p - Vector2.ONE * 13, Vector2.ONE * 26), false)
	else:
		# Warm, lit cottage with a pitched roof.
		draw_rect(Rect2(p + Vector2(-5, -1), Vector2(10, 7)), ring)
		draw_colored_polygon([p + Vector2(-8, 0), p + Vector2(0, -7), p + Vector2(8, 0)], ring)
		draw_rect(Rect2(p + Vector2(-1, 2), Vector2(3, 5)), INK)
	var box = label_rect(i)
	var font_size = 19
	while (
		font_size > 12
		and (
			Hearth.FACE.get_string_size(names[i], HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
			> box.size.x - 8
		)
	):
		font_size -= 1
	if active:
		draw_rect(box.grow(1.4), INK)
		draw_rect(box, GOLD)
	else:
		draw_style_box(plaque, box.grow(2))
	draw_string(
		Hearth.FACE,
		box.position + Vector2(0, 19),
		names[i],
		HORIZONTAL_ALIGNMENT_CENTER,
		box.size.x,
		font_size,
		INK if active else Color("fff2cd")
	)


func scenery():
	# Small groves and mountain chains are fixed to the chart as it pans.
	var rng = RandomNumberGenerator.new()
	rng.seed = 117
	for i in maps.size():
		var biome = int(maps[i].biome)
		var p = point(i)
		for j in 3:
			var pos = (
				p
				+ (
					Vector2.from_angle(PI * (1.08 + j * .42) + rng.randf_range(-.26, .26))
					* rng.randf_range(42, 56)
					* zoom
				)
			)
			for k in 3:
				var at = pos + Vector2((k - 1) * 9, abs(k - 1) * 5) * zoom
				var w = (6 if biome in [2, 4, 5] else 4) * zoom
				var h = w * rng.randf_range(1.4, 2.35)
				var tint = Color(["205540", "8a4b20", "627c97", "873e57", "8f4326", "48375f"][biome])
				var tip = at - Vector2(0, h)
				if biome in [1, 3]:
					draw_line(at, at + Vector2.UP * h, tint, 2 * zoom)
					draw_circle(tip, w * 1.25, tint, true, -1, true)
					draw_circle(
						tip - Vector2(w * .4, w * .25), w * .95, tint.lightened(.36), true, -1, true
					)
					continue
				if biome == 0:
					draw_colored_polygon(
						[
							at - Vector2(w * 1.25, h * .5),
							tip - Vector2(0, h * .64),
							at + Vector2(w * 1.25, -h * .5)
						],
						tint
					)
				draw_colored_polygon([at - Vector2(w, 0), tip, at + Vector2(w, 0)], tint)
				draw_colored_polygon([at - Vector2(w, 0), tip, at], tint.lightened(.31))
				if biome == 2:
					draw_colored_polygon(
						[tip, tip + Vector2(w * .45, h * .45), tip + Vector2(-w * .45, h * .45)],
						Color("f7fcff")
					)


func _draw():
	draw_texture_rect(Globe.CHART, Rect2(offset, size * zoom), false)
	scenery()
	for i in maps.size():
		for other in maps[i].links:
			if other > i:
				var end = point(int(other))
				draw_line(point(i), end, Color("38233093"), 4, true)
				draw_dashed_line(point(i), end, Color("ffecb4"), 2, 6, true, true)
	for j in range(1, route.size()):
		var a = point(route[j - 1])
		var b = point(route[j])
		draw_line(a, b, Color("733322"), 8, true)
		draw_line(a, b, Color("ffae3c"), 5, true)
		draw_dashed_line(a, b, Color("fffac2"), 2, 7, true, true)
	for i in maps.size():
		if i != selected and i != hot:
			village(i)
	if hot >= 0 and hot != selected:
		village(hot)
	village(selected)
	if travel >= 0:
		var left = travel
		for i in range(1, route.size()):
			var length = distance(i)
			if left <= length:
				var p = point(route[i - 1]).lerp(point(route[i]), left / length)
				draw_circle(p, 17, INK, true, -1, true)
				draw_circle(p, 15, GOLD, true, -1, true)
				draw_texture_rect(
					Hearth.ART.wolf, Rect2(p - Vector2.ONE * 13, Vector2.ONE * 26), false, INK
				)
				break
			left -= length
