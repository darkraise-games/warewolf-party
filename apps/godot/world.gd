extends Node3D

signal picked(id: String)
signal walked(x: float, z: float)
signal examined(place: int)
const CLOAKS = [
	"da6953",
	"269a9a",
	"cc9342",
	"8a66af",
	"4774a7",
	"85a34c",
	"a04458",
	"39775d",
	"d68870",
	"896044",
	"7788ba",
	"c6a96a"
]
var PLACES = []
var title_scenery = []
var buildings = [null, null, null]
const MENU_PLACES = [Vector3(-7.25, 0, -7.3), Vector3(0, 0, -7.55), Vector3(7.25, 0, -7.3)]
const VILLAGE_SIZE = 24.6
const OVERVIEW_SIZE = 30.0
var touring = false
var previewing = false
var land = preload("res://village_land.gd").new()
var rig = preload("res://village_camera.gd").new()
var district = preload("res://village_district.gd").new()
var hud_height = 900.0
const LANDMARKS = ["Inn", "Chapel", "Mill"]
const Path = preload("res://village_path.gd")
const ZERO = Vector3.ZERO
var cam = Camera3D.new()
var sun = DirectionalLight3D.new()
var flame = OmniLight3D.new()
var campfire = preload("res://campfire.gd").new()
var env = Environment.new()
var rng = RandomNumberGenerator.new()
var cache = {}
var geometry = preload("res://refined_meshes.gd").new()
var use_refined = ProjectSettings.get_setting("village/refined_geometry", true)
var actors = {}
var sparks = []
var embers: MultiMeshInstance3D
var flames = []
var markers = []
var beacon = Sprite3D.new()


func update_language(language):
	for i in range(markers.size()):
		markers[i].text = language.t(LANDMARKS[i]).to_upper()
	away = language.t("  · Away")


var away = "  · Away"
var main_id = "p0"
var phase = ""
var selected = []
var clock = 0.0
var light_level = 0.18
var reduced = false
var economy = false
var seen = -1
var move_delay = 0.0
var snow: MultiMeshInstance3D
var ghost_mat = StandardMaterial3D.new()
var weather = false
var travel = -1
var footprints = []
var keyboard_walk = false
var input_enabled = true
var wide_view = false
var menu_camera = false
var focus_names = false
var hovered = ""
var inspecting = 0.0
var council = preload("res://council_motion.gd").new()
var paused = false
var zoom: Tween
var listener_material = StandardMaterial3D.new()


func group(parent, pos):
	var node = Node3D.new()
	parent.add_child(node)
	node.position = pos
	return node


func primitive(kind, color, glow):
	var key = str(kind, color, glow)
	if not cache.has(key):
		var mesh
		if kind == "box":
			mesh = BoxMesh.new()
		elif kind == "ball":
			mesh = SphereMesh.new()
			mesh.radial_segments = 10
			mesh.rings = 6
			mesh.height = 1.0
		elif kind == "roof":
			mesh = PrismMesh.new()
		else:
			mesh = CylinderMesh.new()
			mesh.height = 1
			mesh.rings = 0
			mesh.radial_segments = 9 if kind != "disk" else 40
			mesh.top_radius = 0 if kind == "cone" else (0.32 if kind == "coat" else 0.5)
		var mat = StandardMaterial3D.new()
		mat.albedo_color = Color(color)
		mat.roughness = 0.94
		if glow:
			mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mesh.material = mat
		cache[key] = mesh
	return cache[key]


func particles(kind, color, count):
	var node = MultiMeshInstance3D.new()
	var mm = MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = primitive(kind, color, true)
	mm.instance_count = count
	node.multimesh = mm
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.visible = false
	add_child(node)
	return node


func shape(parent, kind, pos, size, color, glow = false):
	var item = MeshInstance3D.new()
	item.mesh = primitive(kind, color, glow)
	parent.add_child(item)
	item.position = pos
	item.scale = size
	if glow or kind == "disk":
		item.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return item


func box(parent, pos, size, color):
	return shape(parent, "box", pos, size, color)


func lamp(pos, power):
	var post = group(self, pos)
	box(post, Vector3(0, 1.15, 0), Vector3(.12, 2.3, .12), "45303a")
	box(post, Vector3(0, 2.2, 0), Vector3(.55, .12, .55), "4a3640")
	shape(post, "box", Vector3(0, 2.5, 0), Vector3(.36, .55, .36), "ffd17d", true)
	shape(post, "cone", Vector3(0, 2.95, 0), Vector3(.82, .43, .82), "374054")
	var bulb = OmniLight3D.new()
	post.add_child(bulb)
	bulb.position.y = 2.5
	bulb.light_color = Color("ff9b52")
	bulb.omni_range = 5
	bulb.light_energy = power


func cabin(pos, angle, color, chapel = false):
	var house = group(self, pos)
	house.rotation.y = angle
	var wall = "cfa777" if not chapel else "a09aa3"
	var timber = "503336"
	box(house, Vector3(0, 1.45, 0), Vector3(4.4, 2.9, 3.9), wall)
	box(house, Vector3(0, .22, 0), Vector3(4.65, .45, 4.15), "766477")
	for side in [-1, 1]:
		for depth in [-1, 1]:
			box(house, Vector3(2.14 * side, 1.6, 1.91 * depth), Vector3(.18, 3, .18), timber)
		box(house, Vector3(1.35 * side, 1.6, 2), Vector3(.94, 1.13, .18), timber)
		for j in [-1, 1]:
			shape(
				house,
				"box",
				Vector3(1.35 * side + .19 * j, 1.6, 2.11),
				Vector3(.31, .82, .05),
				"ffcb77",
				true
			)
		box(house, Vector3(1.35 * side, 1.65, 2.15), Vector3(.82, .08, .06), timber)
		box(house, Vector3(1.35 * side, .99, 2.12), Vector3(1.08, .13, .36), timber)
	box(house, Vector3(0, 1, 2), Vector3(1.13, 2.02, .2), timber)
	for i in range(4):
		box(house, Vector3(-.34 + i * .23, .93, 2.11), Vector3(.2, 1.8, .06), "855342")
	box(house, Vector3(0, .12, 2.32), Vector3(1.53, .24, .58), "96807a")
	shape(house, "roof", Vector3(0, 3.85, 0), Vector3(4.37, 2.25, 3.9), wall)
	for side in [-1, 1]:
		var slope = box(house, Vector3(1.31 * side, 3.83, 0), Vector3(3.8, .32, 4.92), color)
		slope.rotation.z = side * -.8
		for j in range(4):
			box(house, Vector3((.4 + j * .65) * side, 4.98 - j * .67, 0), Vector3(.32, .18, 5.04), color)
	box(house, Vector3(0, 5.21, 0), Vector3(.34, .3, 5.13), timber)
	box(house, Vector3(0, 2.8, 2), Vector3(4.5, .19, .16), timber)
	if chapel:
		box(house, Vector3(0, 5, 0), Vector3(1.6, 2.65, 1.6), wall)
		shape(house, "cone", Vector3(0, 7.45, 0), Vector3(2.64, 3.1, 2.64), color)
		shape(house, "ball", Vector3(0, 6, .81), Vector3(.8, .8, .1), "ffd272", true)
	else:
		box(house, Vector3(1.48, 4.22, -.97), Vector3(.66, 2.35, .74), "835044")
		box(house, Vector3(1.48, 5.39, -.97), Vector3(.83, .25, .9), timber)

	return house


func pine(pos, size):
	var tree = group(self, pos)
	tree.scale = Vector3.ONE * size
	shape(tree, "log", Vector3(0, .85, 0), Vector3(.47, 1.7, .47), "48373a")
	for i in range(3):
		shape(tree, "cone", Vector3(0, 2.1 + i * 1.04, 0), Vector3(3.6 - i * .73, 3.1, 3.6 - i * .73), ["1c4747", "265951", "39705a"][i]).rotation.y = (
			rng.randf_range(0, 2)
		)


func _ready():
	rng.seed = 891
	listener_material.albedo_color = Color("56d7b9")
	listener_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	add_child(cam)
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = VILLAGE_SIZE
	cam.position = Vector3(5.75, 20, 21.55)
	cam.rotation_degrees.x = -42
	cam.current = true
	add_child(sun)
	sun.rotation_degrees = Vector3(-51, -42, 0)
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 54
	env.background_mode = Environment.BG_COLOR
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_energy = .71
	ghost_mat.albedo_color = Color("80ccdb91")
	ghost_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ghost_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	env.fog_enabled = true
	env.fog_density = .003
	env.fog_light_color = Color("9e9dad")
	cam.environment = env
	box(self, Vector3(0, -.21, 0), Vector3(1024, .36, 1024), "517055")
	var first = get_child_count()
	for side in [-1, 1]:
		buildings[1 + side] = cabin(
			Vector3(8.55 * side, 0, -11.4), -.29 * side, "a3493c" if side == -1 else "486182"
		)
		pine(Vector3(4.7 * side, 0, -12.3), 1.28)
		pine(Vector3(11.5 * side, 0, -6.4), 1.15)
		pine(Vector3(8.7 * side, 0, 11.7), 1.22)
		pine(Vector3(6.3 * side, 0, 13.4), 1.12)
		lamp(Vector3(5.25 * side, 0, -8.25), 2.8)
		lamp(Vector3(8.4 * side, 0, 8.6), 1.8)
		for i in range(7):
			box(self, Vector3(side * (3.1 + .78 * i), .57, 8.4), Vector3(.18, 1.14, .2), "715045")
		for h in [.39, .85]:
			box(self, Vector3(side * 5.46, h, 8.4), Vector3(5.25, .12, .16), "845840")
	buildings[1] = cabin(Vector3(0, 0, -11.55), 0, "49496b", true)
	district.build(self)
	PLACES = MENU_PLACES.duplicate()
	shape(self, "disk", Vector3(0, -.025, 0), Vector3(15.8, .08, 13.7), "ad8567")
	shape(self, "disk", Vector3(0, .002, 0), Vector3(14.9, .05, 12.92), "856c5c")
	for i in range(28):
		var a = TAU * i / 28
		var paving = shape(
			self,
			"log",
			Vector3(cos(a) * 7.55, .026, sin(a) * 6.48),
			Vector3(1.53, .08, .73),
			["856d63", "73625d", "8c7362"][i % 3]
		)
		paving.rotation.y = -a + PI / 2
	for i in range(220):
		var a = rng.randf() * TAU
		var r = sqrt(rng.randf()) * 10
		var pt = Vector3(cos(a) * r, .034, sin(a) * r * .87)
		if r > 7.9:
			if absf(pt.x) < 2 or absf(pt.z) < 1.35 or (pt.z < -4 and absf(pt.x) > 4):
				continue
			shape(self, "coat", pt, Vector3(.48, rng.randf_range(.2, .63), .49), "729146")
		else:
			shape(self, "log", pt, Vector3(rng.randf_range(.18, .8), .02, rng.randf_range(.15, .44)), ["a18568", "b19170", "866e61"][i % 3]).rotation.y = a
	for i in range(44):
		var a = rng.randf_range(0, TAU)
		var pos = Vector3(cos(a) * 8.26, .09, sin(a) * 7.26)
		if abs(pos.x) > 2.9 and abs(pos.z) > 1.4 and (pos.z > -4 or abs(pos.x) < 4):
			shape(self, "ball", pos, Vector3(.56, .57, .54), "456b46")
			for j in range(3):
				var b = TAU * j / 3
				shape(
					self,
					"ball",
					pos + Vector3(.2 * cos(b), .31, .2 * sin(b)),
					Vector3.ONE * .13,
					["efa656", "ffbb83", "debce4"][i % 3]
				)
	for child in get_children().slice(first):
		if child not in buildings:
			title_scenery.append(child)
	add_child(campfire)
	campfire.build(self)
	embers = particles("ball", "ffd075", 56)
	for i in embers.multimesh.instance_count:
		sparks.append(Basis.from_scale(Vector3.ONE * rng.randf_range(.023, .075)))
	add_child(flame)
	flame.position.y = 1.7
	flame.light_color = Color("ff9147")
	flame.omni_range = 11.2
	snow = particles("box", "8aa5bd", 85)
	for i in range(3):
		var tag = Label3D.new()
		add_child(tag)
		tag.position = PLACES[i] + Vector3.UP * 1.55
		tag.text = LANDMARKS[i].to_upper()
		tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		tag.no_depth_test = true
		tag.font_size = 37
		tag.modulate = Color("ffe5a8")
		tag.pixel_size = .012
		tag.visible = false
		markers.append(tag)
	if use_refined:
		geometry.apply_to(self, false)
		geometry.batch_static(campfire, campfire.get_children())
		title_scenery = geometry.batch_static(self, title_scenery)
		for house in buildings:
			geometry.batch_static(house, house.get_children())
	beacon.texture = preload("res://hearth/hud/fire.svg")
	beacon.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	beacon.no_depth_test = true
	beacon.visible = false
	beacon.position.y = 4
	add_child(beacon)
	add_child(land)
	land.setup(self)
	footprints = Path.footprints(self)


const Dress = preload("res://costume.gd")


static func costume(skin, look = -1):
	var i = int(skin)
	return int(look) if int(look) >= 0 and int(look) < 96 else (i % 4) * 5 + (i % 6) * 16


func character(p, at):
	var node = group(self, at)
	var skin = int(p.skin)
	var cloth = CLOAKS[skin]
	var look = costume(skin, p.get("look", -1))
	var face = ["f1b584", "c18058", "f8cbab", "99583c"][(look / 4) % 4]
	var hair = ["442c32", "bd653a", "392634", "d2b26d", "756055", "583f37"][look / 16]
	var shadow = shape(node, "disk", Vector3(0, .09, 0), Vector3(1.12, .019, .73), "51423f")
	var body = group(node, ZERO)
	# Keep the center of rotation at the belt so gestures never swing the feet.
	var chest = group(body, Vector3.UP * .72)
	var torso = group(chest, Vector3.DOWN * .72)
	var limbs = []
	var knees = []
	var boots = []
	var elbows = []
	for side in [-1, 1]:
		var hip = group(body, Vector3(.19 * side, .67, 0))
		var knee = group(hip, Vector3.DOWN * .29)
		var boot = group(knee, Vector3.DOWN * .29)
		limbs.append(hip)
		knees.append(knee)
		boots.append(boot)
		box(hip, Vector3(0, -.145, 0), Vector3(.245, .335, .27), "423646")
		box(knee, Vector3(0, -.134, 0), Vector3(.236, .30, .26), "423646")
		box(boot, Vector3(0, 0, .05), Vector3(.29, .26, .44), "35252d")
		var arm = group(torso, Vector3(.4 * side, 1.1, 0))
		var elbow = group(arm, Vector3.DOWN * .24)
		limbs.append(arm)
		elbows.append(elbow)
		shape(arm, "coat", Vector3(0, -.112, 0), Vector3(.30, .31, .34), cloth)
		shape(elbow, "coat", Vector3(0, -.081, 0), Vector3(.32, .28, .36), cloth)
		shape(elbow, "ball", Vector3(0, -.25, 0), Vector3(.26, .29, .27), face)
	shape(torso, "coat", Vector3(0, .89, 0), Vector3(.98, .86, .84), cloth)
	shape(torso, "log", Vector3(0, .81, 0), Vector3(.85, .15, .75), "54323a")
	box(torso, Vector3(0, .8, .38), Vector3(.16, .14, .08), "efc16c")
	shape(torso, "log", Vector3(0, 1.28, 0), Vector3(.94, .18, .89), "e8bf84")
	var eyes = []
	var head = group(torso, Vector3(0, 1.8, 0))
	shape(head, "ball", ZERO, Vector3(1.06, 1.04, 1.02), face)
	shape(head, "ball", Vector3(0, .13, -.13), Vector3(1.23, 1.14, 1.09), hair)
	for i in [-1, 1]:
		var eye = group(head, Vector3(.19 * i, .025, .47))
		eyes.append(eye)
		shape(eye, "ball", ZERO, Vector3(.104, .16, .085), "261e30")
		shape(eye, "ball", Vector3(.004 * i, .043, .039), Vector3.ONE * .035, "fff9ef", true)
		shape(head, "ball", Vector3(.32 * i, -.1, .395), Vector3(.16, .08, .078), "cf7964")
		shape(head, "ball", Vector3(.45 * i, .12, .22), Vector3(.25, .5, .37), hair)
	shape(head, "ball", Vector3(-.18, .39, .29), Vector3(.8, .31, .4), hair).rotation.z = .24
	match look % 4:
		0:
			shape(head, "coat", Vector3(0, .61, 0), Vector3(1.22, .29, 1.12), cloth)
			shape(head, "ball", Vector3(.1, .82, 0), Vector3.ONE * .24, "f3c071")
		1:
			shape(head, "ball", Vector3(.37, .57, -.2), Vector3.ONE * .55, hair)
			shape(head, "ball", Vector3(.45, .36, .34), Vector3.ONE * .28, "ffcf85")
		2:
			shape(head, "log", Vector3(0, .44, 0), Vector3(1.48, .09, 1.41), cloth)
			shape(head, "coat", Vector3(0, .68, 0), Vector3(1.03, .47, 1), cloth)
		3:
			for i in [-1, 1]:
				shape(head, "ball", Vector3(.51 * i, -.23, -.12), Vector3(.38, .91, .41), hair)
	var appearance = Dress.appearance(p)
	Dress.dress(self, torso, elbows, appearance.outfit, cloth)
	Dress.adorn(self, head, appearance.accessory, cloth, look % 4)
	var label = Label3D.new()
	node.add_child(label)
	label.pixel_size = .011
	label.font_size = 39
	label.position = Vector3(0, .08, .77)
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = true
	label.outline_size = 12
	label.outline_modulate = Color("141324")
	var ring = MeshInstance3D.new()
	node.add_child(ring)
	if not cache.has("selection"):
		var torus = TorusMesh.new()
		torus.inner_radius = .72
		torus.outer_radius = .86
		torus.rings = 36
		torus.ring_segments = 6
		torus.material = StandardMaterial3D.new()
		torus.material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		torus.material.albedo_color = Color("61ffe2")
		cache.selection = torus
	ring.mesh = cache.selection
	ring.position.y = .11
	ring.visible = false
	var cue = shape(node, "disk", Vector3(0, .055, 0), Vector3(1.91, .021, 1.61), "ff944c", true)
	cue.visible = false
	var badge = group(node, Vector3(0, 3.18, 0))
	badge.visible = false
	for i in range(-2, 3):
		shape(
			badge, "box", Vector3(i * .155, 0, 0), Vector3(.105, .56 - abs(i) * .16, .12), "75ffe6", true
		)
	if use_refined:
		geometry.apply_to(node, true)
	return {
		"skin": p.skin,
		"look": look,
		"outfit": appearance.outfit,
		"accessory": appearance.accessory,
		"node": node,
		"body": body,
		"head": head,
		"label": label,
		"ring": ring,
		"cue": cue,
		"badge": badge,
		"speaking": false,
		"listener_material": listener_material,
		"limbs": limbs,
		"chest": chest,
		"knees": knees,
		"boots": boots,
		"elbows": elbows,
		"eyes": eyes,
		"mouth": shape(head, "ball", Vector3(0, -.14, .494), council.MOUTH_SIZE, "723945"),
		"pace": 0.0,
		"speed": 0.0,
		"steer": 0.0,
		"attention": 0.0,
		"partner": "",
		"home_beat": -1,
		"shadow": shadow,
		"goal": at,
		"path": [],
		"roaming": false,
		"home": at,
		"alive": true,
		"rise": 0.0,
		"step": 0.0,
		"time": rng.randf() * 6
	}


func show_state(state):
	previewing = false
	touring = false
	land.select(int(state.get("village", 0)))
	if menu_camera != (state.phase == "HOME"):
		set_menu_camera(state.phase == "HOME")
	var resized = land.routes.set_hearth(campfire.fit(state.players.size(), menu_camera))
	var new_phase = phase != state.phase or seen != int(state.rev)
	phase = state.phase
	seen = int(state.rev)
	main_id = state.me
	paused = state.get("paused", false)
	council.collect(state, new_phase)
	if new_phase:
		rig.reset(self)
		for actor in actors.values():
			actor.attention = 0.0
		cancel_route()
		keyboard_walk = false
		inspecting = 0.0
		weather = state.get("explore", false) or int(state.get("round", 0)) % 3 == 2
		if zoom:
			zoom.kill()
		cam.size = VILLAGE_SIZE
		if not reduced and not menu_camera:
			cam.size = VILLAGE_SIZE + 1.6
			zoom = create_tween().set_trans(Tween.TRANS_SINE)
			zoom.tween_property(cam, "size", VILLAGE_SIZE, 1.15)
	for mark in markers:
		mark.visible = state.get("canSearch", false)
	if travel >= 0 and not markers[travel].visible:
		cancel_route()
	var ids = []
	for i in range(state.players.size()):
		var p = state.players[i]
		ids.append(p.id)
		var large = state.players.size() > 12
		var angle = (
			TAU * (i + 0.5) / state.players.size()
			if large
			else TAU * i / state.players.size() + (.2 if state.players.size() >= 9 else 0.0)
		)
		var r = 1.29 if state.players.size() > 8 else 1.09
		var home = Vector3(sin(angle) * 5.0 * r, 0, cos(angle) * (4.42 if large else 3.94) * r)
		if phase == "HOME":
			home.z += 1.04
		if (
			actors.has(p.id)
			and (
				actors[p.id].skin != p.skin
				or actors[p.id].look != costume(p.skin, p.get("look", -1))
				or actors[p.id].outfit != p.get("outfit", 0)
				or actors[p.id].accessory != p.get("accessory", 0)
			)
		):
			actors[p.id].node.queue_free()
			actors.erase(p.id)
		var spawned = not actors.has(p.id)
		if spawned:
			actors[p.id] = character(p, home if phase == "HOME" else home * 1.28)
		var a = actors[p.id]
		if resized and not menu_camera:
			# A lobby can grow while someone is walking near the fire.
			a.node.position = land.routes.destination(a.home, a.node.position)
			if a.roaming:
				route(p.id, a.goal)
		if new_phase or (a.home != home and not a.roaming):
			if a.node.position.length() > 9:
				a.node.position = home
				a.speed = 0
			a.goal = home
			a.path = land.routes.plan(a.node.position, home) if phase != "HOME" else []
			a.roaming = false
		a.node.scale = Vector3.ONE * (1.09 if large else 1.16)
		a.home = home
		if a.alive and not p.alive:
			a.rise = 0.0 if reduced else .95
		elif p.alive:
			a.rise = 0.0
		if spawned or a.alive != p.alive:
			set_life_state(a, p.alive)
		a.winner = phase == "GAME_OVER" and state.get("winnerIds", []).has(p.id)
		var display_name = p.name
		if large or state.get("deck") in ["crossroads", "custom"]:
			display_name = "%d %s" % [i + 1, p.name.left(7)]
		a.label.font_size = 32 if large else 39
		a.label.text = ("» " if p.id == main_id else "") + display_name + ("  +" if not p.alive else "")
		if a.winner:
			a.label.text = "★ " + a.label.text
		if not p.get("online", true):
			a.label.text += away
		a.tint = (
			Color("ffdc86")
			if p.id == main_id or a.winner
			else (Color.WHITE if p.alive else Color("a5e7ec"))
		)
		a.label.modulate = a.tint
		a.label.visible = phase != "HOME"
	for id in actors.keys():
		if not ids.has(id):
			actors[id].node.queue_free()
			actors.erase(id)
	for id in state.get("destinations", {}):
		var dest = state.destinations[id]
		if id != main_id or travel < 0:
			route(id, Vector3(dest.x, 0, dest.z))


# Only a spawn, elimination or revival changes the costume's render state.
func set_life_state(actor, alive):
	actor.alive = alive
	actor.shadow.visible = alive
	actor.body.scale = Vector3.ONE * (1.0 if alive else .73)
	for child in actor.body.find_children("*", "MeshInstance3D", true, false):
		child.material_override = null if alive else ghost_mat
		child.cast_shadow = (
			GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			if alive
			else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		)


func free_walk():
	return (
		touring
		or phase in ["LOBBY", "DAY_DISCUSSION", "GAME_OVER"]
		or (actors.has(main_id) and not actors[main_id].alive)
	)


func route(id, pos):
	if actors.has(id):
		var a = actors[id]
		a.path = land.routes.across(a.node.position, pos)
		a.goal = a.path.back()
		a.roaming = true


func cancel_route():
	travel = -1
	for foot in footprints:
		foot.visible = false


func greet(target):
	# Selection is local feedback, never a network cue or a hint about hidden roles.
	if reduced or main_id == target or not actors.has(main_id) or not actors.has(target):
		return
	for id in [main_id, target]:
		actors[id].partner = target if id == main_id else main_id
		actors[id].attention = 1.15


func walk_to(pos, landmark = -1):
	cancel_route()
	keyboard_walk = false
	inspecting = 0.0
	travel = landmark
	route(main_id, pos)
	var a = actors[main_id]
	if (
		landmark < 0
		and a.goal.length() > 8
		and (rig.overview or not rig.active or rig.focus.distance_to(a.node.position) < 8)
	):
		rig.action(self, "follow")
	Path.show_path(footprints, a.node.position, a.path)
	walked.emit(a.goal.x, a.goal.z)


func inspect_nearby():
	if paused or not input_enabled or not actors.has(main_id):
		return
	for i in range(PLACES.size()):
		if markers[i].visible and actors[main_id].node.position.distance_to(PLACES[i]) < 1.8:
			walk_to(PLACES[i], i)
			return


func actor_at(point):
	var dist = (
		64.0
		* VILLAGE_SIZE
		/ cam.size
		* (get_viewport().size.y / 900.0 if get_viewport() is SubViewport else 1.0)
	)
	var hit = ""
	for id in actors:
		var d = cam.unproject_position(actors[id].node.position + Vector3.UP * 1.29).distance_to(point)
		if d < dist:
			hit = id
			dist = d
	return hit


func click(point):
	if paused or not input_enabled or not actors.has(main_id):
		return
	var scale_px = get_viewport().size.y / 900.0 if get_viewport() is SubViewport else 1.0
	if rig.overview and cam.unproject_position(beacon.position).distance_to(point) < 25 * scale_px:
		rig.reset(self)
		return
	if free_walk():
		for i in range(3):
			if (
				markers[i].visible
				and cam.unproject_position(markers[i].position).distance_to(point) < 59 * scale_px
			):
				walk_to(PLACES[i], i)
				return
	var hit = actor_at(point)
	if not touring and hit != "":
		picked.emit(hit)
		return
	if not free_walk():
		return
	var pos = Plane(Vector3.UP, 0).intersects_ray(
		cam.project_ray_origin(point), cam.project_ray_normal(point)
	)
	if pos == null:
		return
	walk_to(pos)


func arrange_square():
	# Only the title plaques require a fixed projection. Actual rooms use the
	# doors and approach points defined by their own geography.
	land.visible = not menu_camera
	for item in title_scenery:
		item.visible = menu_camera
	for i in 3:
		var house = buildings[i]
		if menu_camera:
			house.position = Vector3((i - 1) * 8.55, 0, -11.55 if i == 1 else -11.4)
			house.rotation.y = (1 - i) * .29
			PLACES[i] = MENU_PLACES[i]
		else:
			house.position = land.sites[i]
			house.rotation.y = atan2(-house.position.x, -house.position.z)
			PLACES[i] = land.doors[i]
		markers[i].position = PLACES[i] + Vector3.UP * 1.55


func set_menu_camera(active):
	menu_camera = active
	if phase == "HOME":
		land.routes.set_hearth(campfire.fit(actors.size(), menu_camera))
	arrange_square()
	cam.position.z = 20.3 if active else 21.55
	if active:
		cam.position.x = 0.0


func framing(size):
	if touring or wide_view or menu_camera:
		return 0.0
	return size * (263 if previewing else (209 if phase == "HOME" else 221)) / hud_height


func _process(delta):
	if paused:
		return
	env.fog_density = minf(.003, .18 / maxf(1, cam.size)) if rig.active else .003
	beacon.visible = rig.overview
	if rig.active:
		rig.apply(self)
		beacon.pixel_size = cam.size * .052 / beacon.texture.get_width()
	else:
		if reduced and zoom and zoom.is_running():
			zoom.kill()
			cam.size = VILLAGE_SIZE
		if not zoom or not zoom.is_running():
			var target_size = OVERVIEW_SIZE if wide_view else VILLAGE_SIZE
			cam.size = target_size if reduced else move_toward(cam.size, target_size, delta * 13)
		if menu_camera or (phase == "HOME" and not touring and not previewing):
			var offset = framing(VILLAGE_SIZE)
			cam.position.x = offset if reduced else move_toward(cam.position.x, offset, delta * 16)
		else:
			rig.council(self)
	if not reduced and not economy:
		district.sails.rotation.z += delta * .26
	council.advance(delta)
	clock += delta
	var day = touring or previewing or phase in ["DAY_DISCUSSION", "DAY_VOTING", "GAME_OVER"]
	light_level = move_toward(
		light_level, 1.0 if day else (.135 if phase == "HOME" else .06), delta * .8
	)
	var mood = campfire.palette
	sun.light_color = Color(campfire.MOON[mood]).lerp(Color("ffdfaa"), light_level)
	sun.light_energy = lerpf(.42, .48 if land.biome in [2, 3] else .62, light_level)
	env.ambient_light_color = Color(campfire.AMBIENT[mood]).lerp(Color("a3b0c5"), light_level)
	env.ambient_light_energy = lerpf([.71, .61, .53, .31][mood], .71, light_level)
	ghost_mat.albedo_color = Color("bff2ffbf" if mood >= 2 else "80ccdb91")
	flame.light_energy = (6.7 if phase == "HOME" else 4.3 * campfire.power) + (.0 if reduced else sin(clock * 9) * .35)
	campfire.animate(clock, reduced)
	snow.visible = weather and not reduced and not economy
	if snow.visible:
		var slant = Basis(Vector3.BACK, .16) * Basis.from_scale(Vector3(.017, .22, .017))
		for i in snow.multimesh.instance_count:
			var point = Vector3(
				-11 + fmod(3.17 * i + clock * 1.6, 22),
				10 - fmod(2.23 * i + clock * 9, 10),
				sin(i * .85) * 9
			)
			snow.multimesh.set_instance_transform(i, Transform3D(slant, point))
	embers.visible = not reduced
	var count = 12 if economy else sparks.size()
	if embers.multimesh.visible_instance_count != count:
		embers.multimesh.visible_instance_count = count
	for i in count if embers.visible else 0:
		var t = fmod(i * .37 + clock * .54, 1.0)
		var point = (
			campfire.scale * Vector3(cos(i + clock) * (.4 + t * .8), .81 + 2.7 * t, sin(i * 2.8) * .63)
			if i < 24
			else Vector3(cos(i * 2.35) * 8 + sin(clock + i), 1.1 + sin(clock + i) * .7, sin(i * 8.1) * 6)
		)
		embers.multimesh.set_instance_transform(i, Transform3D(sparks[i], point))
	move_delay -= delta
	inspecting = maxf(0, inspecting - delta)
	for id in actors:
		var a = actors[id]
		var pos = a.node.position
		if phase == "HOME" and not reduced and not (touring and id == main_id):
			var beat = floori((clock + a.time) / 4.6)
			if beat != a.home_beat:
				a.home_beat = beat
				var angle = beat * 2.4 + a.time
				a.goal = a.home + Vector3(sin(angle), 0, cos(angle)) * .56
		if (
			id == main_id
			and input_enabled
			and free_walk()
			and not get_tree().root.gui_get_focus_owner() is LineEdit
		):
			var input = Vector3(
				float(Input.is_key_pressed(KEY_D)) - float(Input.is_key_pressed(KEY_A)),
				0,
				float(Input.is_key_pressed(KEY_S)) - float(Input.is_key_pressed(KEY_W))
			)
			if input.length() > 0:
				if not keyboard_walk:
					cancel_route()
				keyboard_walk = true
				inspecting = 0.0
				if not rig.following and (pos.length() > 7 or rig.active):
					rig.action(self, "follow")
				route(id, pos + input.normalized().rotated(Vector3.UP, rig.yaw) * .39)
				if move_delay < 0:
					walked.emit(a.goal.x, a.goal.z)
					move_delay = .11
			elif keyboard_walk:
				keyboard_walk = false
				route(id, pos)
				walked.emit(a.goal.x, a.goal.z)
		while not a.path.is_empty() and pos.distance_to(a.path.front()) < .06:
			a.path.pop_front()
		var diff = (a.goal if a.path.is_empty() else a.path.front()) - pos
		var distance = diff.length()
		var moving = distance > .06
		var speed = 1.55 if phase == "HOME" and not touring else 5.25
		var desired = minf(speed, sqrt(34.0 * distance)) if moving else 0.0
		a.speed = move_toward(a.speed, desired, delta * 19)
		var turn_error = 0.0
		if moving:
			var dir = diff / distance
			var bearing = atan2(dir.x, dir.z)
			turn_error = wrapf(bearing - a.body.rotation.y, -PI, PI)
			a.body.rotation.y = (
				bearing if reduced else lerp_angle(a.body.rotation.y, bearing, 1.0 - exp(-delta * 15))
			)
			var travel_step = minf(delta * a.speed, distance)
			a.node.position = pos + dir * travel_step
			# Advance by distance, including at low frame rates.
			a.step = fposmod(a.step + travel_step * PI / .64, TAU)
		a.steer = lerpf(
			a.steer, clampf(turn_error, -1, 1) if not reduced else 0.0, 1.0 - exp(-delta * 9)
		)
		a.pace = (
			0.0 if reduced or not a.alive else move_toward(a.pace, 1.0 if moving else 0.0, delta * 7)
		)
		if id == main_id:
			for foot in footprints:
				if foot.visible and (not moving or pos.distance_to(foot.position) < .58):
					foot.visible = false
			if travel >= 0 and input_enabled and pos.distance_to(PLACES[travel]) < .12:
				var place = travel
				cancel_route()
				inspecting = 1.3
				examined.emit(place)
		a.ring.visible = selected.has(id) or (touring and id == main_id)
		council.pose(a, id, actors, moving, clock, delta, reduced, phase == "GAME_OVER")
		if focus_names and phase == "DAY_DISCUSSION":
			a.label.visible = id in [main_id, hovered] or a.cue.visible or a.ring.visible or a.speaking
		a.badge.visible = a.speaking
		if a.speaking:
			a.badge.scale.y = 1.0 if reduced else 1.0 + .27 * sin(clock * 16 + a.time)
			if not reduced:
				a.head.rotation.x += .095 * sin(clock * 13 + a.time)
		if id == main_id and inspecting > 0 and not reduced:
			var weight = sin(PI * inspecting / 1.3)
			a.chest.rotation.x = weight * .48
			a.head.rotation.x = weight * .38
			a.limbs[3].rotation.x = -weight * .93
