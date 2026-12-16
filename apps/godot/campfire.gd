extends Node3D

# Local units match the title scene. Scale the fire bed more than the height
# so that the far seats remain visible even at the lower village camera angles.
const STONE_EDGE = 1.26
const WALK_MARGIN = .59
var heights = []
var tongues = []
var light: OmniLight3D
var palette = 0
var power = 1.0
var meshes = []
const LIGHTS = ["ff9147", "54cfff", "fa465d", "ffc367"]
const MOON = ["91aaff", "7193e8", "e16682", "545584"]
const AMBIENT = ["3c467d", "253866", "402344", "171830"]


func set_stage(index):
	var next = 3 if index == 29 else 2 if index >= 20 else 1 if index >= 9 else 0
	if next == palette:
		return
	palette = next
	light.light_color = Color(LIGHTS[palette])
	power = [1.0, 1.16, 1.32, 1.65][palette]
	for i in tongues.size():
		tongues[i].mesh = meshes[palette][0 if i < 6 else 1 if i < 10 else 2]



func build(world):
	light = world.flame
	tongues = world.flames
	world.shape(self, "disk", Vector3.UP * .13, Vector3(2.28, .072, 2.28), "3c2a32")
	world.shape(self, "disk", Vector3.UP * .19, Vector3(1.78, .055, 1.78), "e3431e", true)
	for i in 16:
		var dir = Vector3.BACK.rotated(Vector3.UP, TAU * i / 16)
		var tint = ["554654", "79616a", "635461", "67515a"][i % 4]
		world.shape(
			self,
			"ball",
			dir * 1.01 + Vector3.UP * (.20 + .025 * sin(i * 4)),
			Vector3(.49, .46, .49),
			tint
		)
		world.shape(self, "ball", dir * .69 + Vector3.UP * .224, Vector3(.23, .105, .23), "ff9628", true)
	# Two stacked pairs of logs. The lighter cut ends stay visible above the coals.
	for layer in 2:
		var axis = Vector3.BACK.rotated(Vector3.UP, .54 + layer * PI / 2)
		for side in [-1, 1]:
			var mid = axis.cross(Vector3.UP) * side * .30 + Vector3.UP * (.34 + .215 * layer)
			var log_node = world.shape(self, "log", mid, Vector3(.245, 1.76, .245), "4b2822")
			log_node.rotation = Vector3(PI / 2, .54 + layer * PI / 2, 0)
			for end in [-1, 1]:
				var cap = world.shape(
					self, "log", mid + axis * end * .886, Vector3(.176, .018, .176), "bf6740"
				)
				cap.rotation = log_node.rotation
	var outer = fire_mesh(["e73c14", "ff6112", "ff8621", "ffc139"])
	var heart = fire_mesh(["ffbc23", "ffdf51", "ffb41c", "ff650f"])
	var core = fire_mesh(["fffbdc", "fff9a0", "ffe451", "ffb51e"])
	meshes = [[outer, heart, core]]
	for colors in [
		["294ae4", "258dff", "54e5ff", "d1fcff"],
		["9e164a", "ff2345", "ff6248", "ffbb91"],
		["e45818", "ff941f", "ffdc73", "fff9ec"]
	]:
		meshes.append([
			fire_mesh(colors),
			fire_mesh([colors[1], colors[2], colors[3], colors[1]]),
			fire_mesh(["ffffff", colors[3], colors[2], colors[1]])
		])
	for i in 6:
		add_tongue(outer, TAU * i / 6, .47, .245, .94 + .26 * sin(i * 4.2))
	for i in 4:
		add_tongue(heart, TAU * i / 4 + .46, .315, .302, 1.48 + .21 * cos(i * 3.1))
	add_tongue(core, .42, 0, .396, 1.97)
	animate(0, true)


# Each row gives height, radius and sideways bend. A crooked taper gives the
# flame a readable silhouette from any angle without a camera-facing sprite.
func fire_mesh(colors):
	var st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var mat = StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.vertex_color_use_as_albedo = true
	mat.vertex_color_is_srgb = true
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	st.set_material(mat)
	var rings = [Vector3(0, .62, 0), Vector3(.21, 1, 0), Vector3(.55, .58, .36), Vector3(1, .003, -.32)]
	const SIDES = 7
	for j in rings.size():
		var row = rings[j]
		for i in SIDES:
			var a = i * TAU / SIDES
			st.set_color(Color(colors[j]))
			st.add_vertex(Vector3(cos(a) * row.y + row.z, row.x, sin(a) * row.y))
			if j > 0:
				var left = (j - 1) * SIDES + i
				var right = (j - 1) * SIDES + (i + 1) % SIDES
				for index in [left, left + SIDES, right, right, left + SIDES, right + SIDES]:
					st.add_index(index)
	return st.commit()


func add_tongue(mesh, angle, distance_from_center, radius, height):
	var part = MeshInstance3D.new()
	part.mesh = mesh
	part.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(part)
	part.position = Vector3(cos(angle) * distance_from_center, .34, sin(angle) * distance_from_center)
	part.rotation.y = -angle
	part.scale = Vector3(radius, height, radius)
	tongues.append(part)
	heights.append(height)


func fit(players, menu):
	var size_factor = clampf((players - 6) / 10.0, 0, 1)
	var width = 1.0 if menu else lerpf(1.36, 1.96, size_factor)
	var height = .92 if menu else lerpf(1.13, 1.49, size_factor)
	if scale.is_equal_approx(Vector3(width, height, width)):
		return STONE_EDGE * width + WALK_MARGIN
	scale = Vector3(width, height, width)
	light.position.y = 1.7 * height
	light.omni_range = 11.2 if menu else 11.2 + size_factor * 1.1
	return STONE_EDGE * width + WALK_MARGIN


func animate(clock, reduced):
	for i in tongues.size():
		var part = tongues[i]
		var phase = clock * (5.6 + .24 * i) + i * 2.4
		var pulse = 0.0 if reduced else sin(phase) * .12 + sin(phase * 1.67) * .065
		part.scale.y = heights[i] * (1.0 + pulse)
		part.rotation.z = 0 if reduced else sin(phase * .64) * .137
