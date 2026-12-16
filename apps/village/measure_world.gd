extends SceneTree

# Run with a real renderer. Advance animation by a fixed step independent of wall time.
const FRAMES = 120
var world = preload("res://world.gd").new()
var screen = preload("res://village_view.gd").new()
var output = ""
var results = []


func _initialize():
	run.call_deferred()


func median(values):
	values.sort()
	return values[values.size() / 2]


func sample(label):
	for i in 60:
		world._process(1.0 / 60)
		await RenderingServer.frame_post_draw
	var frames = []
	var primitives = []
	var draws = []
	var start = Time.get_ticks_usec()
	for i in FRAMES:
		world._process(1.0 / 60)
		await RenderingServer.frame_post_draw
		var now = Time.get_ticks_usec()
		frames.append((now - start) / 1000.0)
		start = now
		primitives.append(int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)))
		draws.append(int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)))
	var row = {
		"scene": label,
		"frame_ms": median(frames),
		"p95_ms": frames[ceili(.95 * FRAMES) - 1],
		"primitives": median(primitives),
		"draws": median(draws)
	}
	if output:
		screen.view.get_texture().get_image().save_png(output + "/" + label + ".png")
	results.append(row)
	print(JSON.stringify(row))
	return row


func run():
	if DisplayServer.get_name() == "headless":
		printerr("Run with a 3D renderer and --disable-vsync")
		quit(1)
		return
	if OS.get_cmdline_user_args():
		output = ProjectSettings.globalize_path("res://../../" + OS.get_cmdline_user_args()[0])
		if DirAccess.make_dir_recursive_absolute(output) != OK:
			quit(1)
			return
	screen.attach(root, world, 1)
	await world.ready
	world.set_process(false)
	var players = []
	for i in 16:
		players.append({"id": "p%d" % i, "skin": i % 12, "name": "Guest %d" % i, "alive": true})
	var state = {"players": players.slice(0, 6), "phase": "HOME", "rev": -1, "me": "p0"}
	world.show_state(state)
	print(
		Engine.get_version_info().string,
		" ",
		RenderingServer.get_current_rendering_method(),
		" ",
		screen.view.size,
		" Medium"
	)
	await sample("menu")
	state.players = players
	state.phase = "DAY_DISCUSSION"
	state.round = 1
	state.rev = 1
	world.show_state(state)
	world.rig.reset(world)
	var times = []
	for i in 101:
		var start = Time.get_ticks_usec()
		world.show_state(state)
		times.append(Time.get_ticks_usec() - start)
	var snapshot = median(times)
	print("Median 16-player world snapshot (us) ", snapshot)
	await sample("council")
	world.rig.panorama(world)
	await sample("map")
	for index in [9, 23]:
		state.village = index
		state.rev += 1
		world.show_state(state)
		world.rig.reset(world)
		await sample("council-%d" % index)
		world.rig.action(world, "rotate")
		world.rig.pan(world, Vector2(930, -460), 800)
		world.rig.apply(world)
		await sample("street-%d" % index)
	var loads = []
	for index in world.land.MAPS.size():
		var start = Time.get_ticks_usec()
		world.land.select(index)
		loads.append((Time.get_ticks_usec() - start) / 1000.0)
	var build = median(loads)
	print("Median village build (ms) ", build)
	if output:
		var f = FileAccess.open(output + "/world.json", FileAccess.WRITE)
		f.store_string(
			JSON.stringify({"scenes": results, "snapshot_us": snapshot, "build_ms": build}, "  ")
		)
	quit()
