extends SceneTree

const Room = preload("res://nearby_room.gd")
var failed = false


func check(ok, message):
	if not ok:
		push_error(message)
		failed = true


func _initialize():
	run.call_deferred()


func check_surface():
	var surface = preload("res://village_surface.gd").new(
		{"x": 10, "z": 10, "width": 20, "depth": 20, "terrain": [["lake", 9, 9, 10, 18]]}
	)
	var center = (surface.origin.y * surface.size.x + surface.origin.x) * 4
	var row = surface.size.x * 4
	surface.basin(Vector3(0, 0, 8), 9, 9, false)
	check(surface.pixels[center + 13 * row + 1] == 255, "Clipped lake at map boundary")
	surface.basin(Vector3(0, 0, 8), 3, 3, true)
	check(surface.pixels[center + 8 * row + 1] == 0, "Flooded island")
	var shore = surface.pixels[center + 5 * row + 1]
	check(shore > 0 and shore < 255, "Missing fractional shore coverage")
	surface.lane(Vector3.LEFT * 7, Vector3.RIGHT * 7)
	surface.lane(Vector3.BACK * 7, Vector3.FORWARD * 7, 2.5)
	check(surface.pixels[center] == 255 and surface.pixels[center + 1] == 255, "Lost bridge crossing")
	check(surface.pixels[center + 3 * row] == 0, "Road too wide")


func check_atlas(game, picker, count):
	var reduced = game.profile.reduced
	game.profile.reduced = false
	game.open_atlas(picker)
	var atlas = game.atlas
	var chart = atlas.chart
	check(not game.camera_enabled() and not picker.is_visible_in_tree(), "Atlas did not capture input")
	for i in count:
		atlas.select(i)
		atlas.globe.focus(i, true)
		check(
			chart.hit(chart.point(i)) == i and chart.hit(chart.label_rect(i).get_center()) == i,
			"Wrong map pin"
		)
		check(atlas.globe.nearest(atlas.globe.marker(i)) == i, "Lost globe marker")
		check(
			chart.selected == i and atlas.list.selected == i and atlas.globe.selected == i,
			"Inconsistent selection"
		)
		check(game.village_id == 0 and game.world.land.selected == 0, "Preview changed village")
		for j in count:
			var route = chart.graph.get_id_path(i, j)
			check(not route.is_empty() and route[0] == i and route[-1] == j, "Disconnected world")
			var p = atlas.globe.marker(j)
			check(
				p.distance_to(atlas.globe.size * .5) < atlas.globe.size.x * .45, "Village behind globe"
			)
	chart.zoom_at(2.5, chart.point(count - 1))
	chart.shift(Vector2(-95, 10))
	check(chart.zoom > 1 and chart.hit(chart.point(count - 1)) == count - 1, "Zoom lost pin")
	atlas.begin()
	check(chart.travel == 0 and chart.zoom == 1 and chart.route.size() > 2, "No connected journey")
	atlas.dismiss()
	check(
		game.village_id == 0 and game.camera_enabled() and picker.is_visible_in_tree(),
		"Cancel changed village"
	)
	game.open_atlas(picker)
	atlas = game.atlas
	atlas.step(-1)
	atlas.begin()
	atlas.chart._process(4.0)
	check(
		game.atlas == null and game.village_id == count - 1 and game.mini_globe.selected == count - 1,
		"Arrival mismatch"
	)
	game.profile.reduced = true
	game.open_atlas(picker)
	game.atlas.step(1)
	game.atlas.begin()
	check(
		game.atlas == null and game.village_id == 0 and picker.selected == 0,
		"Reduced motion did not skip travel"
	)
	game.profile.reduced = reduced


func run():
	check_surface()
	var game = preload("res://village.tscn").instantiate()
	root.add_child(game)
	while game.catalog.is_empty():
		await process_frame
	var data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	for bad in [-1, data.villages.size(), "0", false, 2.1]:
		check(Room.new().setup(data, {"village": bad}) != "", "Accepted invalid village")
	game.village_tour()
	var w = game.world
	var picker = game.stage.find_child("VillagePicker", true, false)
	var count = data.villages.size()
	check(count == 30 and picker.item_count == count, "Missing destinations")
	var plans = {}
	var areas = {}
	var camps = {}
	var views = {}
	for i in count:
		game.select_village(i, picker)
		var room = Room.new()
		check(room.setup(data, {"village": float(i)}) == "", "Room rejected village")
		room.add_player({})
		check(room.snapshot("display").village == i and room.rematch().village == i, "Room lost village")
		check(w.land.selected == i and picker.selected == i, "Wrong preview")
		check(game.sounds.village == w.land.map.name, "Wrong village soundtrack")
		var plan = w.land.map
		var floor_mesh = w.land.get_node_or_null("VillageSurface")
		check(floor_mesh != null, "Missing terrain in " + plan.name)
		if floor_mesh:
			var field = floor_mesh.mesh.material.get_shader_parameter("field")
			check(
				field.get_width() >= plan.width and field.get_height() >= plan.depth,
				"Truncated terrain in " + plan.name
			)
		var paths = w.land.routes
		var camera = w.rig
		plans[JSON.stringify(plan.roads)] = true
		areas[plan.width * plan.depth] = true
		camps[Vector2(plan.x, plan.z)] = true
		views[Vector2(plan.bearing, plan.elevation)] = true
		check(camera.overview and camera.focus.length() > 9, "Map centered on camp in " + plan.name)
		check(paths.connected > 7000, "Too little walkable terrain in " + plan.name)
		check(paths.grid.region.size == Vector2i(plan.width + 1, plan.depth + 1), "Wrong map bounds")
		for goal in w.PLACES:
			var path = paths.across(Vector3(0, 0, 4), goal)
			check(path.back() == goal, "Blocked clue at %s in %s" % [goal, plan.name])
		for road in plan.roads:
			for j in range(1, road.size(), 2):
				var goal = Vector3(road[j] - plan.x, 0, road[j + 1] - plan.z)
				var path = paths.across(Vector3(0, 0, 4), goal)
				check(path.back().distance_to(goal) < 5, "Broken road in %s at %s" % [plan.name, goal])
		for crossing in w.land.crosses:
			check(
				paths.across(Vector3(0, 0, 4), crossing).back().distance_to(crossing) < 2,
				"Bridge inaccessible in " + plan.name
			)
		print(plan.name, " reachable ", paths.connected, " streetside sites ", w.land.stops.size())
	check(
		areas.size() == count and views.size() == count and camps.size() == count,
		"Repeated dimensions, view or camp"
	)
	check(plans.size() == count, "Duplicate layout")
	game.select_village(count, picker)
	check(w.land.selected == 0, "Picker did not wrap")
	check_atlas(game, picker, count)
	w.rig.action(w, "reset")
	var first = InputEventScreenTouch.new()
	first.index = 0
	first.position = Vector2(430, 300)
	first.pressed = true
	game._unhandled_input(first)
	var second = first.duplicate()
	second.index = 1
	second.position.x += 150
	game._unhandled_input(second)
	var pinch = InputEventScreenDrag.new()
	pinch.index = 1
	pinch.position = second.position + Vector2(200, 0)
	game._input(pinch)
	check(w.cam.size < w.VILLAGE_SIZE, "Pinch did not zoom in")
	for touch in [first, second]:
		touch.pressed = false
		game._input(touch)
	check(w.rig.pointers.is_empty() and w.actors[w.main_id].path.is_empty(), "Pinch caused a walk")
	var click = InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.position = Vector2(320, 300)
	click.pressed = true
	game._unhandled_input(click)
	var motion = InputEventMouseMotion.new()
	motion.position = Vector2(500, 300)
	game._input(motion)
	click.pressed = false
	game._input(click)
	check(w.rig.focus.x < 0 and w.actors[w.main_id].path.is_empty(), "Drag also walked")
	w.rig.action(w, "reset")
	for i in 4:
		w.rig.action(w, "view")
		w.rig.action(w, "rotate")
		var target = Vector3(4, 0, 3)
		w.click(w.cam.unproject_position(target))
		check(w.actors[w.main_id].goal.distance_to(target) < .01, "Rotated tap failed")
	w.rig.action(w, "in", 30)
	check(w.cam.size == 9, "Close zoom limit")
	w.rig.action(w, "out", 50)
	check(is_equal_approx(w.cam.size, w.rig.maximum), "Overview zoom limit")
	w.rig.pan(w, Vector2(4000, -1000), 800)
	check(w.land.routes.clamp_to_map(w.rig.focus) == w.rig.focus, "Pan escaped map")
	w.rig.action(w, "follow")
	var goal = Vector3(53, 0, -50)
	w.walk_to(goal)
	for i in 1700:
		w._process(1.0 / 60)
	check(w.actors[w.main_id].node.position.distance_to(goal) < .1, "Tour walk failed")
	check(w.rig.focus.distance_to(goal) < .1, "Camera did not follow")
	game.home()
	var traveler = w.actors[w.main_id]
	check(
		traveler.node.position == traveler.home and traveler.path.is_empty(), "Tour walk survived exit"
	)
	check(not w.rig.active and not w.touring and w.menu_camera, "Camera did not reset")
	check(game.sounds.village.is_empty(), "Tour soundtrack survived exit")
	game.configure(false)
	picker = game.stage.find_child("VillagePicker", true, false)
	game.open_atlas(picker)
	game.atlas.select(count - 1)
	game.atlas.begin()
	check(game.atlas == null and game.mini_globe.selected == count - 1, "Setup globe did not update")
	game.create(false)
	for frame in 200:
		if not game.state.is_empty():
			break
		await process_frame
	check(
		game.state.get("village") == count - 1 and w.land.selected == count - 1,
		"Room and preview differ"
	)
	check(not w.rig.active and not w.previewing, "Preview camera stuck")
	check(game.sounds.village == w.land.map.name, "Wrong lobby soundtrack")
	if not failed:
		print(
			"Verified all 30 villages, 900 village pairs, globe pins, navigation, travel, cameras and room selection"
		)
	quit(1 if failed else 0)
