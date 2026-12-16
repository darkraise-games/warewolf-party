extends SceneTree

# Run with godot --path apps/godot --headless --script ../village/check_geometry.gd
const Village = preload("res://world.gd")


func _initialize():
	run.call_deferred()


func run():
	var world = Village.new()
	root.add_child(world)
	var cast = []
	for i in range(12):
		cast.append({"id": "p%d" % i, "name": "Traveler", "alive": true, "skin": i})
	var state = {"phase": "HOME", "rev": -1, "players": cast.slice(0, 6), "me": "p0"}
	world.show_state(state)
	# Match the review's first rendered frame, after hiding rain and selection rings.
	await process_frame
	await process_frame
	if not world.use_refined or not verify_menu(world):
		return fail("The game did not load the approved village and traveler geometry")
	state.players = cast
	state.phase = "DAY_DISCUSSION"
	state.rev = 1
	world.show_state(state)
	var heads = []
	for p in cast:
		var actor = world.actors[p.id]
		var head = actor.head.get_child(0).mesh
		if not head is SphereMesh or head.radial_segments != 20:
			return fail("Missing refined head on " + p.id)
		if not actor.boots[0].get_child(0).mesh is ArrayMesh:
			return fail("Missing beveled boots on " + p.id)
		heads.append(head)
	# Recreate the entire cast with different cloaks, as in a rematch.
	for i in range(cast.size()):
		cast[i].skin = (i + 1) % cast.size()
		cast[i].alive = i % 2 == 0
	state.rev = 2
	state.phase = "NIGHT"
	world.show_state(state)
	await process_frame
	for p in cast:
		var face = world.actors[p.id].head.get_child(0)
		if face.mesh != heads[p.skin]:
			return fail("The replacement traveler did not reuse its mesh")
		if (face.material_override == world.ghost_mat) == p.alive:
			return fail("Incorrect spirit material on " + p.id)
	# An elimination or revival may arrive without replacing the actor.
	var face = world.actors.p0.head.get_child(0)
	for alive in [false, false, true, true]:
		cast[0].alive = alive
		world.show_state(state)
		if (
			(face.material_override == world.ghost_mat) == alive
			or world.actors.p0.shadow.visible != alive
		):
			return fail("Stale material or shadow after a life change")
	var roof = world.buildings[0].find_children("*", "MultiMeshInstance3D", true, false)
	if roof.is_empty():
		return fail("Missing instanced inn details")
	world.geometry.detail = 2
	world.geometry.refresh(world)
	for item in roof:
		if (
			item.multimesh.mesh
			!= world.geometry.mesh_for(item.get_meta("base_mesh"), item.get_meta("source_scale"), false)
		):
			return fail("Stale scenery after a quality change")
	print("Verified Refined Low Poly, 12 cloaks, mesh reuse and spirit rendering")
	quit()


func verify_menu(world):
	var total = 0
	var counts = {}
	var beveled_environment = false
	var beveled_clothes = false
	for node in world.find_children("*", "GeometryInstance3D", true, false):
		if not node.is_visible_in_tree() or not (node is MeshInstance3D or node is MultiMeshInstance3D):
			continue
		var mesh = node.mesh if node is MeshInstance3D else node.multimesh.mesh
		if mesh is ArrayMesh:
			if world.actors.p0.body.is_ancestor_of(node):
				beveled_clothes = true
			elif world.buildings[0].is_ancestor_of(node):
				beveled_environment = true
		if not counts.has(mesh):
			var arrays = mesh.surface_get_arrays(0)
			var indices = arrays[Mesh.ARRAY_INDEX]
			counts[mesh] = (indices.size() if indices != null else arrays[Mesh.ARRAY_VERTEX].size()) / 3
		total += counts[mesh] * (node.multimesh.instance_count if node is MultiMeshInstance3D else 1)
	print("Menu mesh triangles including off-camera instances: ", total)
	return beveled_environment and beveled_clothes


func fail(message):
	push_error(message)
	quit(1)
