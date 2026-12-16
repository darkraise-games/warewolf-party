extends Node3D

# Visual palettes are keyed by name. Room IDs index the shared landscape data.
const COLORS = {
	"Hearthwood": ["517055", "1c4747", "39705a", "a3493c", "486182"],
	"Fernwater": ["448174", "234d4d", "73ac62", "378790", "a5463b"],
	"Briarwatch": ["506344", "253a4a", "6a893e", "774058", "516f97"],
	"Pinehaven": ["486546", "1b474a", "407d77", "b75f43", "487075"],
	"Amber Fields": ["af924e", "9b492b", "f5be44", "95453b", "697348"],
	"Red Orchard": ["98804f", "8e352b", "e96336", "7e3841", "c67539"],
	"Honeycross": ["a39147", "a97429", "e7bd37", "368886", "b64631"],
	"Cider Hill": ["84924a", "bf522b", "ff9140", "6d4369", "b6473a"],
	"Frostfell": ["c1d5e1", "476382", "f1f6ff", "456092", "904653"],
	"Silver Lake": ["a6cbcf", "396579", "e4f7f3", "417788", "844475"],
	"Winterbell": ["bbbedb", "555384", "ece9ff", "755680", "bc5550"],
	"Glacier Gate": ["97b7cb", "354763", "c4e5f0", "345472", "477085"],
	"Petalbrook": ["81a36c", "bf597a", "ffb8bf", "ac4753", "396a72"],
	"Peach Garden": ["a0a65f", "d77364", "ffd2b6", "ad403a", "4b5972"],
	"Lotus Bay": ["6a9785", "ae5477", "f29dae", "26787b", "994660"],
	"Silk Lantern": ["8f886e", "aa4366", "fe879e", "b33b39", "504373"],
	"Sunstone": ["d3a467", "657a44", "b2b851", "bc5833", "317e89"],
	"Mirage Wells": ["c99b69", "277966", "70b665", "258595", "99474b"],
	"Saffron Market": ["d6aa71", "74854a", "b9b74b", "a94732", "cd8530"],
	"Copper Mesa": ["be8053", "53774b", "8b983a", "6f444a", "34787a"],
	"Moonshard": ["625987", "473875", "b690fd", "51418e", "4987ad"],
	"Iris Hollow": ["68659a", "693693", "e697e7", "833883", "3a6687"],
	"Starfall": ["555777", "413367", "839afa", "563071", "2f8292"],
	"Mistspire": ["697690", "404170", "b4bbf1", "585785", "466ea8"],
	"Cedar Pass": ["467464", "173f41", "629964", "c47445", "416775"],
	"Barley Bend": ["c1a259", "81532a", "e6ab39", "9e4432", "538589"],
	"Rimewatch": ["b5dbe8", "314d6b", "eaf4ff", "5476af", "896592"],
	"Koi Crossing": ["77a574", "984951", "ffac9e", "b53f34", "34797b"],
	"Dunecrest": ["d1955d", "525a48", "98ab64", "ac4c39", "368d91"],
	"Eclipse Vale": ["5f588b", "38355b", "9d87db", "834383", "65b2b6"],
}
var MAPS = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json")).villages
var map
var sites = []
var doors = []
var crosses = []
var stops = []
const TIMBER = "593737"
const STONE = "a89992"
const LIGHT = "ffcb65"
var routes = preload("res://village_path.gd").new()
var rng = RandomNumberGenerator.new()
var selected = -1
var palette
var biome
var batches = {}
var surfaces = {}
var surface
var origin = Vector3.ZERO
var angle = 0.0


func setup(world):
	# Record scenery before actors spawn. Actor costumes share the primitive cache.
	for item in world.find_children("*", "GeometryInstance3D", true, false):
		if not item is MeshInstance3D and not item.has_meta("base_mesh"):
			continue
		var src = item.get_meta("base_mesh") if item.has_meta("base_mesh") else item.mesh
		if not src is PrimitiveMesh or not src.material:
			continue
		var color = src.material.albedo_color.to_html(false)
		if color not in surfaces:
			surfaces[color] = []
		surfaces[color].append(item)
	select(0)


func select(index):
	if index == selected:
		return
	selected = index if index >= 0 and index < MAPS.size() else 0
	map = MAPS[selected]
	palette = [map.name] + COLORS[map.name]
	sites.clear()
	doors.clear()
	crosses.clear()
	stops.clear()
	for i in 3:
		var p = Vector3(map.sites[i * 2] - map.x, 0, map.sites[i * 2 + 1] - map.z)
		sites.append(p)
		doors.append(p - p.normalized() * 4.6)
	biome = int(map.biome)
	rng.seed = 4733 + selected * 257
	for child in get_children():
		child.free()
	routes.build(map)
	var dyes = {
		"517055": palette[1],
		"1c4747": palette[2],
		"265951": Color(palette[2]).lerp(Color(palette[3]), .46),
		"39705a": palette[3],
		"3c6546": palette[2],
		"53744b": palette[3],
		"a3493c": palette[4],
		"486182": palette[5],
		"88506a": palette[4],
		"685a92": palette[5],
		"576b82": palette[5],
		"974e43": palette[4],
		"96654f": palette[4]
	}
	for key in dyes:
		var mat = StandardMaterial3D.new()
		mat.albedo_color = Color(dyes[key])
		for surface in surfaces.get(key, []):
			surface.material_override = null if selected == 0 else mat
	origin = Vector3.ZERO
	angle = 0
	surface = preload("res://village_surface.gd").new(map)
	preload("res://village_geography.gd").new().build(self)
	surface = null
	get_parent().arrange_square()
	flush()


# The renderer culls a MultiMesh as a unit. Group dense shapes around the
# council and in adjacent blocks, keeping the sparse details in one draw.
const BLOCK_SIZE = 48.0


func part(kind, pos, size, color, turn = Vector3.ZERO):
	if not batches.has(kind):
		batches[kind] = {}
	var basis3 = Basis(Vector3.UP, angle)
	var t = Transform3D(basis3 * Basis.from_euler(turn) * Basis.from_scale(size), origin + basis3 * pos)
	var block = Vector2i.ZERO
	if kind in ["ball", "round", "cone", "bough", "crown"]:
		block = Vector2i(roundi(t.origin.x / BLOCK_SIZE), roundi(t.origin.z / BLOCK_SIZE))
	var groups = batches[kind]
	if not groups.has(block):
		groups[block] = []
	groups[block].append([t, Color(color)])


# Round the skirts of each evergreen tier while keeping a pointed silhouette.
func bough_mesh(mat):
	var rings = []
	for profile in [Vector2(.39, -.5), Vector2(.5, -.41), Vector2(.35, -.16), Vector2(.012, .5)]:
		var ring = PackedVector3Array()
		for i in 10:
			var a = TAU * i / 10
			ring.append(Vector3(sin(a) * profile.x, profile.y, cos(a) * profile.x))
		rings.append(ring)
	return preload("res://refined_meshes.gd").new().solid(rings, mat, .82)


func flush():
	for kind in batches:
		var mesh
		var mat = StandardMaterial3D.new()
		mat.vertex_color_use_as_albedo = true
		match kind:
			"bough":
				mesh = bough_mesh(mat)
			"cone", "round", "spire", "hex", "glint", "pebble", "rim":
				mesh = CylinderMesh.new()
				mesh.height = 1
				# Straight sides need no intermediate horizontal subdivisions.
				mesh.rings = 0
				mesh.radial_segments = 5 if kind == "spire" else (20 if kind == "round" else 8)
				mesh.top_radius = 0 if kind in ["cone", "spire"] else .5
				if kind == "rim":
					mesh.radial_segments = 48
				if kind == "hex":
					mesh.radial_segments = 6
			"ball", "crown":
				mesh = SphereMesh.new()
				mesh.height = 1
				mesh.radial_segments = 12 if kind == "crown" else 8
				mesh.rings = 6 if kind == "crown" else 4
			"roof":
				mesh = PrismMesh.new()
			_:
				mesh = BoxMesh.new()
		if kind == "glow":
			mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		if mesh is PrimitiveMesh:
			mesh.material = mat
		for group in batches[kind].values():
			var mm = MultiMesh.new()
			mm.transform_format = MultiMesh.TRANSFORM_3D
			mm.use_colors = true
			mm.mesh = mesh
			mm.instance_count = group.size()
			for i in mm.instance_count:
				mm.set_instance_transform(i, group[i][0])
				mm.set_instance_color(i, group[i][1])
			var node = MultiMeshInstance3D.new()
			node.multimesh = mm
			if kind in ["glow", "flat", "glint", "pebble", "rim"]:
				node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			add_child(node)
	batches.clear()


func tree(p, s, broad = false):
	surface.mark(p, 3, minf(1, s * .83))
	part("box", p + Vector3.UP * s, Vector3(.36, 2, .36) * s, TIMBER)
	if broad or biome in [1, 3, 4, 5]:
		part("crown", p + Vector3.UP * s * 2.26, Vector3(2.9, 2.35, 2.5) * s, palette[2])
		for i in 3:
			var offset = Vector3(.78 * cos(i * 2.1), 2.75 + i * .26, .8 * sin(i * 2.1))
			part("crown", p + offset * s, Vector3(2.1, 1.85, 2) * s, palette[3])
	else:
		for i in 3:
			var w = 3.48 - .72 * i
			part(
				"bough",
				p + Vector3.UP * (1.92 + i * 1.04) * s,
				Vector3(w, 3.15, w) * s,
				palette[2 if i == 0 else 3]
			)


func lane(a, b):
	surface.lane(a, b)
	var dir = a.direction_to(b)
	var side = Vector3(dir.z, 0, -dir.x)
	var dirt = Color(surface.PATH_COLORS[biome])
	for i in floori(a.distance_to(b) * .54):
		var t = i * 1.85 + .75
		var spot = a + dir * t + side * sin(i * 5.12 + t) * .82
		if spot.length() < 7.8:
			continue
		var tint = dirt.lightened(.13 if i % 3 else .06)
		part("pebble", spot, Vector3(.28 + .16 * absf(sin(i * 7.2)), .024, .19), tint, Vector3.UP * i)


func landmark(kind):
	match kind:
		"p":  # Reed pond and fishing jetty
			routes.block(origin, 4.35)
			part("round", Vector3.ZERO, Vector3(8.9, .09, 8.9), "dfba84")
			part("round", Vector3.UP * .04, Vector3(8.1, .06, 8.1), "60baca" if biome == 2 else "388b9c")
			for i in 32:
				var a = i * .19635
				var p = Vector3(4 * cos(a), .19, 4 * sin(a))
				if abs(p.x) > 1.25 or p.z < 0:
					part("ball", p, Vector3(.84, .54, .85), STONE if i % 3 else palette[2])
				if i % 2:
					part("flat", p * .7, Vector3(.71, .025, .1), "99dbd5")
			for i in 9:
				part("box", Vector3(0, .12, 1.35 + i * .41), Vector3(1.85, .14, .38), "946347")
			for side in [-1, 1]:
				for z in [1.4, 3.6]:
					part("round", Vector3(side * .82, .35, z), Vector3(.19, .68, .19), TIMBER)
				for i in 8:
					var stem = Vector3(side * 3.3, .38, .37 * i - 1)
					part("box", stem, Vector3(.062, .75, .062), "81a64f")
					part("round", stem + Vector3.UP * .43, Vector3(.14, .34, .14), "9e583a")
		"t", "s":  # Watchtower or tiered pavilion
			routes.block(origin, 2.45)
			part("round", Vector3.UP * .22, Vector3(5, .49, 5), STONE)
			var tiers = 3 if kind == "s" else 1
			for i in 3:
				part("box", Vector3(0, .36 - i * .13, 2 + i * .32), Vector3(1.61, .17, .48), "d8c298")
			part("box", Vector3(0, 1.13, 1.56), Vector3(1.1, 1.56, .18), TIMBER)
			part("glow", Vector3(.33, 1.22, 1.67), Vector3.ONE * .14, LIGHT)
			var h = 2.1 if kind == "s" else 5.5
			for i in tiers:
				var y = i * h + .4
				var w = 3.1 - i * .48
				part(
					"round",
					Vector3(0, y + h * .5, 0),
					Vector3(w, h, w),
					"f2cf99" if tiers > 1 else STONE
				)
				part("round", Vector3(0, y + .11, 0), Vector3(w + .26, .22, w + .26), TIMBER)
				part("round", Vector3(0, y + h - .26, 0), Vector3(w + .2, .38, w + .2), TIMBER)
				for j in 8:
					var a = j * PI / 4
					var side = Vector3(sin(a), 0, cos(a))
					var height = y + h * (.55 if tiers == 1 else .44)
					if i != 0 or j != 0:
						part(
							"box",
							side * w * .5 + Vector3.UP * height,
							Vector3(.69, 1.24, .14),
							TIMBER,
							Vector3.UP * a
						)
						part(
							"glow",
							side * (w * .5 + .08) + Vector3.UP * height,
							Vector3(.38, .86, .13),
							LIGHT,
							Vector3.UP * a
						)
					part(
						"box",
						side.rotated(Vector3.UP, PI / 8) * w * .5 + Vector3.UP * (y + h * .5),
						Vector3(.16, h, .16),
						TIMBER,
						Vector3.UP * a
					)
				part("round", Vector3.UP * (y + h - .43), Vector3(w + 2, .21, w + 2), TIMBER)
				part(
					"cone",
					Vector3(0, y + h + .68, 0),
					Vector3(w + 2.3, 2.5, w + 2.3),
					palette[4 if i % 2 == 0 else 5]
				)
			part("box", Vector3(0, h * tiers + 2.76, 0), Vector3(.09, 2, .09), TIMBER)
			part("box", Vector3(.67, h * tiers + 3.31, 0), Vector3(1.31, .68, .09), palette[4])
			part(
				"box",
				Vector3(.67, h * tiers + 3.31, 0),
				Vector3(.38, .38, .12),
				"ffdb74",
				Vector3(0, 0, PI / 4)
			)
			part("spire", Vector3.UP * (h * tiers + 2.25), Vector3(.46, 1.83, .46), "eaae50")
		"h", "m":  # Cottage or striped open-air market
			routes.block(origin, 2.7)
			for x in [-1.86, 1.86]:
				for z in [-1.42, 1.42]:
					part("box", Vector3(x, 1.36, z), Vector3(.23, 2.72, .23), TIMBER)
			if kind == "h":
				part("box", Vector3(0, 1.33, 0), Vector3(3.72, 2.72, 2.84), "e4be8d")
				part("roof", Vector3(0, 3.55, 0), Vector3(4.76, 2.25, 4), palette[5])
				part("box", Vector3(0, .21, 0), Vector3(4.13, .46, 3.14), "887470")
				part("box", Vector3(0, .11, 1.8), Vector3(1.48, .24, .63), "ba9584")
				part("box", Vector3(0, 2.56, 0), Vector3(4.13, .2, 3.31), TIMBER)
				part("box", Vector3(0, 4.67, 0), Vector3(.21, .17, 4.2), TIMBER)
				for side in [-1, 1]:
					for j in 4:
						part(
							"box",
							Vector3(side * (.31 + .59 * j), 4.36 - .56 * j, 0),
							Vector3(.88, .13, 4.17),
							Color(palette[5]).darkened(j * .055),
							Vector3(0, 0, -side * .76)
						)
					part("box", Vector3(1.87 * side, 1.51, .12), Vector3(.15, 1.13, 1.3), TIMBER)
					part("glow", Vector3(1.96 * side, 1.51, .12), Vector3(.08, .84, .96), LIGHT)
					part("box", Vector3(2.02 * side, 1.51, .12), Vector3(.1, .97, .12), TIMBER)
					part("box", Vector3(side * 1.24, 1, 1.6), Vector3(1, .28, .42), "955741")
					for j in 5:
						part(
							"ball",
							Vector3(side * 1.24 + .17 * (j - 2), 1.17, 1.62),
							Vector3.ONE * .26,
							palette[4] if j % 2 else palette[2]
						)
				part("box", Vector3(-1.2, 4.82, -.68), Vector3(.83, .19, .82), TIMBER)
				part("box", Vector3(-1.2, 3.8, -.68), Vector3(.66, 2, .63), "805049")
				part("box", Vector3(0, 1, 1.46), Vector3(1.03, 2, .13), TIMBER)
				for x in [-1.19, 1.19]:
					part("glow", Vector3(x, 1.62, 1.46), Vector3(.83, .89, .14), LIGHT)
					part("box", Vector3(x, 1.62, 1.55), Vector3(.08, .91, .06), TIMBER)
					part("box", Vector3(x, 1.62, 1.55), Vector3(.87, .07, .06), TIMBER)
			else:
				for j in 3:
					part("box", Vector3(-1.24 + j * 1.24, .48, 1.48), Vector3(.95, .93, .12), "bf8050")
					part(
						"box",
						Vector3(-1.24 + j * 1.24, .48, 1.57),
						Vector3(.13, 1.28, .11),
						TIMBER,
						Vector3(0, 0, .81)
					)
				for side in [-1, 1]:
					part("glow", Vector3(side * 1.93, 1.81, 1.68), Vector3(.36, .5, .38), LIGHT)
					part("cone", Vector3(side * 1.93, 2.16, 1.68), Vector3(.62, .32, .62), TIMBER)
				part("box", Vector3(0, .49, 1), Vector3(3.7, .98, .94), "a16b43")
				for j in 11:
					var x = (j - 5) * .41
					var dye = palette[4] if j % 2 else "ffe5af"
					part("box", Vector3(x, 2.73, 0), Vector3(.41, .15, 3.91), dye, Vector3(.13, 0, 0))
					part("box", Vector3(x, 2.31, 1.92), Vector3(.41, .42, .14), dye)
					for k in 3:
						part(
							"ball",
							Vector3(x * .82, 1.1, .71 + k * .29),
							Vector3.ONE * .32,
							["e95232", "83b136", "e8ad34"][j % 3]
						)
		"f":  # Crops with space to walk between the beds
			for row in [-1, 0, 1]:
				part("flat", Vector3(row * 2, .015, 0), Vector3(1.37, .08, 6.2), "80523a")
				for i in 15:
					for side in [-1, 1]:
						var p = Vector3(row * 2 + .32 * side, .3, i * .39 - 2.78)
						part("box", p, Vector3(.08, .62, .08), "96a743")
						part(
							"ball",
							p + Vector3.UP * .3,
							Vector3(.29, .61, .32),
							"ffbf43" if row else "df782c"
						)
		"o", "c", "r":
			for i in 7:
				var a = (i - 3) * .77
				var p = Vector3(3.46 * sin(a), 0, -3.46 * cos(a))
				routes.block(origin + p.rotated(Vector3.UP, angle), 1.09)
				match kind:
					"o":
						tree(p, rng.randf_range(.68, 1.14), true)
						for j in 6:
							part(
								"ball",
								p + Vector3(1.15 * cos(j), 2, 1.15 * sin(j)),
								Vector3.ONE * .28,
								"ffa349"
							)
					"c":
						for j in 4:
							var h = rng.randf_range(1.63, 4.77)
							var at = p + Vector3(.52 * sin(j * 2), h * .5, .52 * cos(j * 2))
							part(
								"spire",
								at,
								Vector3(.87, h, .87),
								["81dcf5", "bd89e5", "6681ec"][j % 3],
								Vector3(.21 * j - .26, 0, .24)
							)
					"r":
						var h = 4.1 if i in [2, 3, 4] else 1.1 + i * .24
						part("round", p + Vector3.UP * h * .5, Vector3(.97, h, .97), STONE)
						for y in [.22, h]:
							part(
								"box",
								p + Vector3.UP * y,
								Vector3(1.35, .41, 1.35),
								"d2bc9e",
								Vector3.UP * (-a)
							)
			if kind == "r":
				for x in [-1, 1]:
					part(
						"box",
						Vector3(1.21 * x, 4.46, -2.96),
						Vector3(3.01, .55, 1.05),
						STONE,
						Vector3.UP * (-x * .38)
					)
