extends SceneTree


# Stage a close view of the ordinary village rig, using the same paths and public
# gestures as a day discussion. Sample at fixed steps for repeatable captures.
func _initialize():
	run.call_deferred()


func run():
	var folder = ProjectSettings.globalize_path("res://../../.superpowers/hearth/frames/").simplify_path()
	DirAccess.make_dir_recursive_absolute(folder)
	var world = preload("res://world.gd").new()
	world.geometry.detail = 2
	root.msaa_3d = Viewport.MSAA_4X
	root.add_child(world)
	world.set_process(false)
	world.wide_view = true
	world.light_level = 1
	var cast = [
		{"id": "p0", "name": "Aster", "skin": 0, "alive": true},
		{"id": "p1", "name": "Briar", "skin": 1, "outfit": 2, "alive": true}
	]
	world.show_state({"phase": "DAY_DISCUSSION", "round": 1, "me": "p0", "rev": 1, "players": cast})
	world.council.clear()
	world.zoom.kill()
	world.cam.size = 4.95
	world.cam.position = Vector3(0, 2.93, 7.75)
	world.cam.look_at(Vector3(0, 1.52, 3.65))
	for a in world.actors.values():
		a.path.clear()
		a.goal = Vector3(-3.86, 0, 3.22) if a == world.actors.p0 else Vector3(1.78, 0, 3.28)
		a.node.position = a.goal
		a.label.visible = false
	for i in range(300):
		match i:
			12:
				world.walk_to(Vector3(-1.36, 0, 3.8))
			48:
				world.greet("p1")
			96:
				world.council.pending.append({"kind": "accuse", "seq": 1, "speaker": "p0", "target": "p1"})
			172:
				world.council.pending.append({"kind": "defend", "seq": 2, "speaker": "p1", "target": "p0"})
			250:
				world.walk_to(Vector3(-3.6, 0, 2.44))
		world._process(1.0 / 30)
		await RenderingServer.frame_post_draw
		var err = root.get_texture().get_image().save_jpg(folder.path_join("step%04d.jpg" % i), .96)
		if err != OK:
			quit(1)
			return
	print("Rendered 300 frames")
	quit()
