extends RefCounted

const PITCHES = [42, 65, 84, 31]
var overview = false
var maximum = 200.0
var pitch = 42.0
var active = false
var following = false
var focus = Vector3.ZERO
var yaw = 0.0
var view = 0
var size = 24.6
var pointers = {}
var start = Vector2.ZERO
var dragged = false
var orbit = false


func cancel():
	pointers.clear()
	dragged = false
	orbit = false


func reset(world):
	cancel()
	active = false
	overview = false
	world.sun.directional_shadow_max_distance = 54
	following = false
	focus = Vector3.ZERO
	view = 0
	yaw = deg_to_rad(world.land.map.bearing)
	pitch = world.land.map.elevation
	maximum = maxf(world.land.map.width, world.land.map.depth) * 1.24
	if world.zoom:
		world.zoom.kill()
	var cam = world.cam
	cam.rotation_degrees = Vector3(-42, 0, 0)
	cam.size = world.OVERVIEW_SIZE if world.wide_view else world.VILLAGE_SIZE
	cam.position = Vector3(world.framing(cam.size), 20, 20.3 if world.menu_camera else 21.55)
	if not world.menu_camera and (world.touring or world.previewing or world.phase != "HOME"):
		council(world)


func council(world):
	var cam = world.cam
	cam.rotation = Vector3(-deg_to_rad(pitch), yaw, 0)
	cam.position = cam.basis.z * 39 + cam.basis.x * world.framing(cam.size)


func panorama(world):
	reset(world)
	activate(world)
	overview = true
	view = 1
	pitch = 62 if world.touring else 69
	yaw = deg_to_rad(world.land.map.bearing * .34)
	apply(world)


func fit_map(world):
	var plan = world.land.map
	var w = abs(cos(yaw)) * plan.width + abs(sin(yaw)) * plan.depth
	var h = abs(sin(yaw)) * plan.width + abs(cos(yaw)) * plan.depth
	var viewport = world.cam.get_viewport().size
	var aspect = float(viewport.x) / maxf(1, viewport.y)
	var sidebar = 655 if world.previewing else (435 if not world.wide_view and not world.touring else 0)
	var usable = maxf(.8, aspect - sidebar / world.hud_height)
	size = maxf((w + 8) / usable, (h + 13) * sin(deg_to_rad(pitch)) * 1.29)
	maximum = maxf(maximum, size)
	focus = Vector3(plan.width * .5 - plan.x, 0, plan.depth * .5 - plan.z)
	if world.previewing or world.touring:
		focus -= Vector3.BACK.rotated(Vector3.UP, yaw) * size * (.079 if world.previewing else .026)


func apply(world):
	if overview:
		fit_map(world)
	if following and world.actors.has(world.main_id):
		focus = world.actors[world.main_id].node.position
	var cam = world.cam
	cam.size = size
	cam.rotation = Vector3(-deg_to_rad(pitch), yaw, 0)
	cam.position = focus + cam.basis.z * maxf(55, size * 1.2) + cam.basis.x * world.framing(size)


func activate(world):
	if not active:
		if world.zoom:
			world.zoom.kill()
		active = true
		world.sun.directional_shadow_max_distance = 96
		size = world.cam.size
		focus = Vector3(0, 0, -.66)


func action(world, what, amount = 1.0):
	activate(world)
	if what == "map":
		panorama(world)
		return
	overview = false
	match what:
		"in":
			size /= pow(1.23, amount)
		"out":
			size *= pow(1.23, amount)
		"rotate":
			yaw = wrapf(yaw + amount * PI / 4, -PI, PI)
		"view":
			view = (view + 1) % PITCHES.size()
			pitch = PITCHES[view] if view else world.land.map.elevation
		"follow":
			following = true
			size = minf(size, 34)
		"reset":
			reset(world)
			return
	size = clampf(size, 9, maximum)
	apply(world)


func pan(world, delta, height):
	activate(world)
	following = false
	overview = false
	var offset = Vector3(delta.x, 0, delta.y / sin(deg_to_rad(pitch)))
	focus -= offset.rotated(Vector3.UP, yaw) * size / height
	focus = world.land.routes.clamp_to_map(focus)
	apply(world)


# Start only on clicks that the HUD did not consume. Finish in _input so
# releasing a drag over a button can never leave the camera attached.
func begin(game, event):
	var world = game.world
	if event is InputEventKey and event.pressed and not event.echo:
		if game.get_viewport().gui_get_focus_owner() is LineEdit:
			return
		match event.keycode:
			KEY_PLUS, KEY_EQUAL, KEY_KP_ADD:
				action(world, "in")
			KEY_MINUS, KEY_KP_SUBTRACT:
				action(world, "out")
			KEY_Q:
				action(world, "rotate", -1)
			KEY_R:
				action(world, "rotate")
			KEY_M:
				action(world, "map")
			KEY_C:
				action(world, "view")
			KEY_F:
				action(world, "follow")
			KEY_HOME:
				action(world, "reset")
	elif event is InputEventMagnifyGesture:
		activate(world)
		overview = false
		size = clampf(size / maxf(.1, event.factor), 9, maximum)
		apply(world)
	elif (
		event is InputEventMouseButton
		and event.pressed
		and event.device != InputEvent.DEVICE_ID_EMULATION
	):
		match event.button_index:
			MOUSE_BUTTON_WHEEL_UP:
				action(world, "in")
			MOUSE_BUTTON_WHEEL_DOWN:
				action(world, "out")
			MOUSE_BUTTON_LEFT, MOUSE_BUTTON_RIGHT, MOUSE_BUTTON_MIDDLE:
				start = event.position
				pointers[-1] = start
				orbit = event.button_index != MOUSE_BUTTON_LEFT
				dragged = orbit
	elif event is InputEventScreenTouch and event.pressed:
		pointers[event.index] = event.position
		start = event.position
		dragged = pointers.size() > 1


func track(game, event):
	if pointers.is_empty() or event.device == InputEvent.DEVICE_ID_EMULATION:
		return
	if not (
		event is InputEventMouseMotion
		or event is InputEventScreenDrag
		or event is InputEventScreenTouch
		or event is InputEventMouseButton
	):
		return
	var id = event.index if event is InputEventScreenDrag or event is InputEventScreenTouch else -1
	if not pointers.has(id):
		return
	var world = game.world
	if event is InputEventMouseButton or event is InputEventScreenTouch:
		if event.pressed:
			return
		pointers.erase(id)
		if not dragged and event.position.distance_to(start) < 9 and world.input_enabled:
			world.click(game.village_view.render_point(event.position))
		if pointers.is_empty():
			cancel()
		return
	var old = pointers[id]
	pointers[id] = event.position
	if pointers.size() == 2:
		var other = pointers.values()[1 if pointers.keys()[0] == id else 0]
		activate(world)
		overview = false
		size = clampf(
			size * maxf(12, old.distance_to(other)) / maxf(12, event.position.distance_to(other)),
			9,
			maximum
		)
		apply(world)
	elif dragged or event.position.distance_to(start) >= 9:
		var delta = event.position - (old if dragged else start)
		dragged = true
		if orbit:
			action(world, "rotate", -delta.x * .008)
		else:
			pan(world, delta, game.village_view.size.y)
