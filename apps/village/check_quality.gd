extends SceneTree

const Render = preload("res://village_view.gd")
var game
var failed = false


func _initialize():
	run.call_deferred()


func check(value, why):
	if not value:
		failed = true
		push_error(why)


func shot(label):
	await process_frame
	await process_frame
	if DisplayServer.get_name() != "headless":
		await create_timer(.35).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://exports/" + label + ".png")


func check_map():
	var map = game.stage.get_node("VillageMap")
	var title = map.crest.get_global_rect()
	var screen = root.get_visible_rect()
	check(screen.encloses(title), "Map title clipped")
	check(absf(title.get_center().x - screen.size.x / 2.0) < 1, "Map title off center")
	check(game.world.menu_camera and game.world.cam.position.x == 0, "Village off center")
	for tag in map.tags:
		var bounds = tag.get_global_rect()
		check(screen.encloses(bounds), "Map button clipped " + tag.name)
		check(not title.intersects(bounds), "Map title covers " + tag.name)
		for other in map.tags:
			if tag != other:
				check(not bounds.intersects(other.get_global_rect()), "Map buttons overlap")
	for area in map.targets:
		check(not title.intersects(area.get_global_rect()), "Title triggers " + area.name)


func check_destinations():
	# Exercise the unavailable-service screen without contacting the beta host.
	game.lan.remote = ""
	for place in ["Story", "Online", "Wardrobe", "Play"]:
		var map = game.stage.get_node("VillageMap")
		var target = map.get_node(place + "Target")
		var point = target.get_global_rect().get_center()
		for down in [true, false]:
			var event = InputEventMouseButton.new()
			event.position = point
			event.button_index = MOUSE_BUTTON_LEFT
			event.pressed = down
			root.push_input(event, true)
		await process_frame
		check(not game.world.menu_camera and not game.stage.has_node("VillageMap"), "Tap " + place)
		match place:
			"Story":
				check(game.stage.find_children("*", "Label", true, false).any(
					func(l): return l.text == game.t("Firelight Journal")
				), "Inn did not open Story")
			"Online":
				check(game.stage.find_children("*", "Label", true, false).any(
					func(l): return l.text == game.t("Find a match")
				), "Chapel did not open Online")
			"Wardrobe":
				check(game.mode == "wardrobe", "Mill did not open Wardrobe")
			"Play":
				check(game.mode == "play", "Campfire did not open Play")
		game.home()
		await process_frame


func run():
	check(Render.resolution(Vector2i(3840, 2160), 3) == Vector2i(3840, 2160), "4K target")
	check(Render.resolution(Vector2i(1920, 1080), 3) == Vector2i(3840, 2160), "4K downsample")
	check(Render.resolution(Vector2i(5120, 2880), 3) == Vector2i(3840, 2160), "4K limit")
	check(Render.resolution(Vector2i(1280, 800), 3) == Vector2i(3456, 2160), "4K 16:10")
	var verify_2k = "--verify-2k" in OS.get_cmdline_user_args()
	if verify_2k:
		root.borderless = true
		root.size = Vector2i(2560, 1440)
		await process_frame
	check(Render.resolution(Vector2i(2560, 1440), 2) == Vector2i(2560, 1440), "2K target")
	check(Render.resolution(Vector2i(3840, 2160), 1) == Vector2i(1920, 1080), "Medium cap")
	check(Render.resolution(Vector2i(1280, 800), 2) == Vector2i(2304, 1440), "16:10 aspect")
	game = preload("res://village.tscn").instantiate()
	root.add_child(game)
	var end = Time.get_ticks_msec() + 12000
	while game.catalog.is_empty() and Time.get_ticks_msec() < end:
		await process_frame
	if game.catalog.is_empty():
		quit(1)
		return
	check(game.stage.find_child("HomeSettings", true, false) != null, "Home settings gear")
	await process_frame
	check_map()
	await check_destinations()
	if "--check-window" in OS.get_cmdline_user_args():
		game.hud_percent = 100
		game.resize_hud()
		var play = game.stage.find_child("Play", true, false)
		var gear = game.stage.find_child("HomeSettings", true, false)
		for display in [
			Vector2i(1280, 800), Vector2i(1920, 1080), Vector2i(2560, 1440), Vector2i(2560, 1080), Vector2i(960, 540)
		]:
			root.size = display
			await shot("home-%d" % display.x)
			check_map()
			var pixels_per_unit = root.size.x / root.get_visible_rect().size.x
			var width = play.get_global_rect().size.x * pixels_per_unit
			var expected = play.size.x * minf(8.0 / 9.0, minf(display.x / 1440.0, display.y / 900.0))
			print("Window ", root.size, " button width ", width, " margin ", game.hud_margin)
			check(absf(width - expected) < 1.1, "Button resized with display")
			check(gear.global_position.x < 365, "Gear not pinned")
		root.size = Vector2i(1920, 1080)
		await process_frame
		game.set_hud_scale(game.HUD_SCALES.find(125))
		await shot("home-scaled")
		check_map()
		check(absf(root.size.x / root.get_visible_rect().size.x - 10.0 / 9.0) < .01, "Manual scaling")
		game.set_hud_scale(game.HUD_SCALES.find(100))
		game.stage.find_child("Play", true, false).pressed.emit()
		await shot("play-menu")
		check(game.mode == "play", "Missing mode selector")
		game.home()
	game.stage.find_child("HomeSettings", true, false).pressed.emit()
	await process_frame
	check(game.stage.find_child("HudScale", true, false) != null, "Missing HUD scale")
	check(not game.cloud.snapshot().has("hud_scale"), "Scale should stay local")
	for index in [0, 1, 3, 2] if verify_2k else [0, 1, 2, 3]:
		var picker = game.stage.find_child("RenderQuality", true, false)
		check(picker.get_popup().get_theme_stylebox("panel") is StyleBoxTexture, "Unstyled dropdown")
		picker.select(index)
		picker.item_selected.emit(index)
		await process_frame
		var view = game.village_view.view
		check(
			game.profile.quality == index and view.size == Render.resolution(root.size, index),
			"View size"
		)
		check(
			game.world.actors.demo0.head.get_child(0).mesh.radial_segments == [14, 20, 32, 40][index],
			"Stale actor mesh"
		)
		check(game.world.sun.shadow_enabled == (index != 0), "Shadow quality")
		check(
			game.stage.get_child(0).studio.size.y == [500, 500, 1000, 1500][index], "Preview resolution"
		)
		check(not game.cloud.snapshot().has("quality"), "Device setting included in cloud save")
		print(
			"Quality ",
			index,
			" · ",
			view.size,
			" pixels · ",
			game.world.actors.demo0.head.get_child(0).mesh.radial_segments,
			" segments"
		)
	if verify_2k:
		check(game.village_view.view.size == Vector2i(2560, 1440), "Expected full 2K render")
	var last = game.stage.find_child("RenderQuality", true, false)
	if DisplayServer.get_name() != "headless":
		last.show_popup()
		await shot("quality-selector")
		last.get_popup().hide()
	game.wardrobe()
	await shot("quality-wardrobe")
	game.home()
	await shot("quality-home")
	game.deck = "classic"
	game.configure(true)
	await shot("quality-setup")
	game.home()
	var world = game.world
	var cast = []
	for i in range(8):
		cast.append({"id": "p%d" % i, "alive": true, "name": "Traveler", "skin": i, "outfit": i % 6})
	world.show_state(
		{"phase": "DAY_DISCUSSION", "players": cast, "rev": 1, "me": "p0", "round": 1, "lines": []}
	)
	world.input_enabled = true
	var hits = []
	world.picked.connect(func(id): hits.append(id))
	await process_frame
	var point = world.cam.unproject_position(world.actors.p1.node.position + Vector3.UP * 1.29)
	var logical = point * game.village_view.size / Vector2(game.village_view.view.size)
	world.click(game.village_view.render_point(logical))
	check(hits == ["p1"], "2K player selection")
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print("Verified graphics settings, render targets, preview, model detail and click mapping")
	quit(1 if failed else 0)
