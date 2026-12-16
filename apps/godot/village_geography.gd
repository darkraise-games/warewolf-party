extends RefCounted

# Build visible terrain and its walking surface together. Positions on the
# plans run east and south. All points in the scene are relative to the fire.
var land
var map
var routes
var rng
var colors
var lots = AStarGrid2D.new()
var segments = []
var wet = {}
const WOOD = "774932"
const GOLD = "efb94c"


func point(x, z):
	return Vector3(x - map.x, 0, z - map.z)


func cell(p):
	return Vector2i(roundi(p.x), roundi(p.z))


func build(scene):
	land = scene
	map = land.map
	routes = land.routes
	rng = land.rng
	colors = land.palette
	lots.region = routes.grid.region
	lots.update()
	# At the map scale, broad patches of contrasting ground define neighborhoods.
	for i in floori(map.width * map.depth / 190):
		var pos = point(rng.randf() * map.width, rng.randf() * map.depth)
		var s = rng.randf_range(6, 19)
		land.surface.meadow(pos, s, rng.randf_range(.35, 1.0))
	for f in map.terrain:
		if f[0] in ["lake", "isle", "abyss"]:
			basin(f)
		elif f[0] in ["river", "rift"]:
			for i in range(2, f.size() - 2, 2):
				channel(point(f[i], f[i + 1]), point(f[i + 2], f[i + 3]), f[1], f[0] == "rift")
	for road in map.roads:
		for i in range(1, road.size() - 2, 2):
			link(point(road[i], road[i + 1]), point(road[i + 2], road[i + 3]), road[0])
	for i in 3:
		var door = land.doors[i]
		link(door.normalized() * 6.6, door, "-")
		land.lane(door, land.sites[i])
		include(land.sites[i], 4.1)
	# Leave the entire seating ring passable. Buildings and obstacles are placed
	# after bridges so later road segments cannot clear their footprints.
	routes.block(Vector3.ZERO, 9, false)
	for p in land.sites:
		routes.block(p, 3.1)
	routes.block(Vector3.ZERO, routes.hearth)
	include(Vector3.ZERO, 10.5)
	for f in map.terrain:
		match f[0]:
			"wall", "ridge", "lanterns", "colonnade":
				for j in range(1, f.size() - 2, 2):
					barrier(f[0], point(f[j], f[j + 1]), point(f[j + 2], f[j + 3]))
			"farm":
				farmland(point(f[1], f[2]), f[3], f[4])
			"lake", "isle", "abyss", "river", "rift", "grove", "orchard":
				pass
			_:
				monument(f)
	for segment in segments:
		street(segment[0], segment[1], segment[2])
	for f in map.terrain:
		if f[0] in ["orchard", "grove"]:
			grove(point(f[1], f[2]), int(f[3]), f[0] == "orchard")
	countryside()
	preload("res://village_square.gd").new().build(land)
	land.origin = Vector3.ZERO
	land.angle = 0
	land.surface.finish(land)
	routes.keep_connected()


func include(p, r):
	var d = ceili(r)
	var rect = Rect2i(cell(p) - Vector2i(d, d), Vector2i.ONE * (2 * d + 1)).intersection(lots.region)
	if rect.has_area():
		lots.fill_solid_region(rect, true)


func vacant(p, r):
	var center = cell(p)
	for x in range(center.x - r, center.x + r + 1):
		for z in range(center.y - r, center.y + r + 1):
			if not lots.is_in_bounds(x, z):
				return false
			var c = Vector2i(x, z)
			if lots.is_point_solid(c) or routes.grid.is_point_solid(c):
				return false
	return true


func basin(f):
	var p = point(f[3], f[4])
	var rx = f[1]
	var rz = f[2]
	var island = f[0] == "isle"
	var dark = f[0] == "abyss"
	land.surface.ravine = land.surface.ravine or dark
	land.surface.basin(p, rx, rz, island)
	for x in range(maxi(0, int(f[3] - rx)), mini(int(map.width), int(f[3] + rx)) + 1):
		var h = rz * sqrt(maxf(0, 1 - pow((x - f[3]) / rx, 2)))
		for z in range(maxi(0, ceili(f[4] - h)), mini(int(map.depth), floori(f[4] + h)) + 1):
			var id = cell(point(x, z))
			routes.grid.set_point_solid(id, not island)
			if island:
				wet.erase(id)
			else:
				wet[id] = true
	if not island:
		for i in mini(340, int(rx * rz * .16)):
			var a = i * 2.4
			var d = rng.randf_range(.12, .94)
			var xz = p + Vector3(rx * d * cos(a), -.007, rz * d * sin(a))
			land.surface.glints.append(
				[
					xz,
					Vector3(rng.randf_range(.4, 2.1) * .84, .003, .085),
					"90c9d4" if not dark else "b399ed",
					Vector3.ZERO
				]
			)


func channel(a, b, r, ravine):
	var delta = b - a
	var rot = Vector3.UP * atan2(delta.x, delta.z)
	land.surface.ravine = land.surface.ravine or ravine
	land.surface.lane(a, b, r)
	for j in range(ceili(delta.length()) + 1):
		var p = a + delta.normalized() * j
		routes.block(p, r + .2)
		if j % 2 == 0:
			var shimmer = (
				p + Vector3(rng.randf_range(-r * .69, r * .69), -.003, 0).rotated(Vector3.UP, rot.y)
			)
			land.surface.glints.append(
				[shimmer, Vector3(.085, .003, 1.02), "77658e" if ravine else "84c7cf", rot]
			)
	for x in range(floori(minf(a.x, b.x) - r - 1), ceili(maxf(a.x, b.x) + r + 1)):
		for z in range(floori(minf(a.z, b.z) - r - 1), ceili(maxf(a.z, b.z) + r + 1)):
			var id = Vector2i(x, z)
			if routes.grid.is_in_boundsv(id) and routes.grid.is_point_solid(id):
				wet[id] = true


func link(a, b, mix):
	var delta = b - a
	var count = ceili(delta.length() / .65)
	var turn = atan2(delta.x, delta.z)
	land.lane(a, b)
	segments.append([a, b, mix])
	var over = false
	for i in range(count + 1):
		var p = a.lerp(b, float(i) / count)
		include(p, 1.5)
		if (
			wet.has(cell(p))
			or wet.has(cell(p + delta.normalized()))
			or wet.has(cell(p - delta.normalized()))
		):
			if not over:
				land.crosses.append(p)
			over = true
			routes.block(p, 1.68, false)
			land.part(
				"box",
				p + Vector3.UP * .033,
				Vector3(4, .076, .62),
				WOOD if i % 3 else "946246",
				Vector3.UP * turn
			)
			if i % 5 == 0:
				for side in [-1, 1]:
					var post = p + Vector3(side * 1.88, .41, 0).rotated(Vector3.UP, turn)
					land.part("box", post, Vector3(.25, .82, .25), land.TIMBER)
					land.part("glow", post + Vector3.UP * .48, Vector3(.3, .21, .3), land.LIGHT)
		else:
			over = false


func street(a, b, mix):
	if mix == "-":
		return
	var dir = a.direction_to(b)
	var right = Vector3(dir.z, 0, -dir.x)
	var n = floori(a.distance_to(b) / 5)
	for i in n:
		var side = 1 if i % 2 else -1
		var sidewalk = a.lerp(b, (i + .5) / n)
		var choice = mix[(i + rng.randi_range(0, 2)) % mix.length()]
		var r = 4 if choice in ["o", "c", "r", "p"] else 3
		var p = sidewalk + right * side * (r + 5)
		if not vacant(p, r):
			side = -side
			p = sidewalk + right * side * (r + 5)
			if not vacant(p, r):
				continue
		var access = sidewalk.lerp(p, 0.5)
		if wet.has(cell(access)) or wet.has(cell(sidewalk)) or routes.grid.is_point_solid(cell(access)):
			continue
		include(p, r)
		land.lane(sidewalk, p)
		land.angle = atan2(-side * right.x, -side * right.z)
		land.origin = p
		land.landmark(choice)
		land.stops.append(p)
		land.origin = Vector3.ZERO
		land.angle = 0
		var lamp = sidewalk + right * side * 1.8 + dir * 1.9
		if not wet.has(cell(lamp)):
			land.part("box", lamp + Vector3.UP, Vector3(.16, 2, .16), WOOD)
			land.part("glow", lamp + Vector3.UP * 2, Vector3(.45, .65, .45), land.LIGHT)
			land.part("cone", lamp + Vector3.UP * 2.48, Vector3(.95, .42, .95), colors[4])


func barrier(kind, a, b):
	var length = a.distance_to(b)
	var dir = a.direction_to(b)
	var side = Vector3(dir.z, 0, -dir.x)
	var turn = Vector3.UP * atan2(dir.x, dir.z)
	var n = ceili(length / 2.7)
	for i in n + 1:
		var p = a.lerp(b, float(i) / n)
		if kind in ["lanterns", "colonnade"]:
			for hand in [-1, 1]:
				var base = p + side * hand * 2.43
				if base.length() < 10:
					continue
				if kind == "lanterns":
					land.part("box", base + Vector3.UP * 2, Vector3(.15, 4, .15), WOOD)
					land.part(
						"glow",
						base + Vector3.UP * 3.33,
						Vector3(.73, 1, .73),
						"ff6a34" if i % 2 else "ffd06d"
					)
				else:
					land.part("round", base + Vector3.UP * 2, Vector3(1, 4, 1), "ddb474")
					land.part("box", base + Vector3.UP * 4, Vector3(1.44, .46, 1.44), "a86844")
					routes.block(base, .85)
			if kind == "lanterns" and p.length() > 10:
				land.part("box", p + Vector3.UP * 3.99, Vector3(5.1, .06, .08), WOOD, turn)
				land.part("glow", p + Vector3.UP * 3.5, Vector3(.76, .9, .76), "ffb155")
			continue
		if p.length() < 11 or lots.is_point_solid(cell(p)):
			continue
		if kind == "ridge":
			var h = rng.randf_range(6, 12)
			land.part("cone", p + Vector3.UP * h * .48, Vector3(9, h, 9), colors[2])
			land.part(
				"cone",
				p + Vector3.UP * h * .83,
				Vector3(3.32, h * .36, 3.32),
				"e3e0ea" if land.biome == 2 else colors[3]
			)
			routes.block(p, 3.5)
			include(p, 4)
		else:
			var h = 3.6 if land.biome == 0 else 2.2
			land.part("box", p + Vector3.UP * h * .5, Vector3(1.1, h, 2.83), "907a71", turn)
			land.part("box", p + Vector3.UP * h, Vector3(1.47, .42, 2.88), colors[5], turn)
			land.part("box", p + Vector3.UP * (h + .47), Vector3(1.22, .64, 1.36), "c69d73", turn)
			routes.block(p, 1.55)
			include(p, 2)


func monument(f):
	var p = point(f[1], f[2])
	var kind = f[0]
	var radius = f[3] if f.size() > 3 else 4
	include(p, radius + 1)
	land.stops.append(p)
	match kind:
		"boat":
			land.part("ball", p + Vector3.UP * .23, Vector3(2.9, 1.22, 7.3), WOOD)
			land.part("box", p + Vector3.UP * 3, Vector3(.16, 6, .16), land.TIMBER)
			land.part("roof", p + Vector3(0, 3.7, .42), Vector3(4.4, 3.7, .25), "fff0cb")
			land.part("box", p + Vector3(.74, 5.8, 0), Vector3(1.64, .62, .11), colors[4])
		"fort", "bell", "mill", "beacon":
			var tint = "e0c9a3" if kind != "fort" else "918896"
			var width = 6 if kind == "fort" else 4
			land.part("round", p + Vector3.UP * 4, Vector3(width, 8, width), tint)
			for h in [1, 4, 7.6]:
				land.part("round", p + Vector3.UP * h, Vector3(width + .6, .79, width + .6), colors[4])
			for i in 8:
				var a = i * PI / 4
				var v = Vector3(sin(a), 0, cos(a))
				land.part(
					"glow",
					p + v * width * .5 + Vector3.UP * 6,
					Vector3(.48, 1.4, .21),
					land.LIGHT,
					Vector3.UP * a
				)
				if kind == "fort":
					land.part(
						"box",
						p + v * 3.1 + Vector3.UP * 8.4,
						Vector3(1.25, 1.34, 1.15),
						tint,
						Vector3.UP * a
					)
			if kind == "fort":
				land.part("cone", p + Vector3.UP * 10, Vector3(5, 6, 5), colors[5])
			else:
				for x in [-1, 1]:
					for z in [-1, 1]:
						land.part(
							"box",
							p + Vector3(x, 9, z) * Vector3(1.36, 1, 1.36),
							Vector3(.25, 3, .25),
							WOOD
						)
				land.part("glow", p + Vector3.UP * 9.3, Vector3.ONE * 1.71, "ffe994")
				land.part("cone", p + Vector3.UP * 11.8, Vector3(7, 3.6, 7), colors[4])
			if kind == "mill":
				for i in 4:
					var arm = Vector3(0, 0, i * PI / 2 + .63)
					land.part(
						"box",
						p + Vector3(0, 6, 2.7) + Vector3.UP.rotated(Vector3.BACK, arm.z) * 2.5,
						Vector3(.8, 5, .26),
						"ffdda1",
						arm
					)
			routes.block(p, width * .5 + .55)
		"oak":
			land.tree(p, 3.55, true)
			for i in 15:
				var a = i * TAU / 15
				land.part(
					"glow",
					p + Vector3(3.6 * cos(a), 4.5 + sin(i * 3), 3.6 * sin(a)),
					Vector3(.5, .85, .5),
					land.LIGHT
				)
			routes.block(p, 1.45)
		"crystal":
			for i in 11:
				var a = i * TAU / 11
				var h = 4 + i * .6
				land.part(
					"spire",
					p + Vector3(2.48 * sin(a), h * .45, 2.48 * cos(a)),
					Vector3(2, h, 2),
					["b589ff", "68c4f5", "5478db"][i % 3],
					Vector3(.32, a, .22)
				)
			land.part("spire", p + Vector3.UP * 7, Vector3(4, 15, 4), "ace5ff")
			routes.block(p, 3.9)
		"temple", "mesa":
			var temple = kind == "temple"
			for j in 7:
				var w = radius * 2 * (1 - j * (.128 if temple else .067))
				var tint = (
					["9c5236", "b86542", "d77b4b"][j % 3] if not temple else ["b57a42", "dca55d"][j % 2]
				)
				land.part(
					"box" if temple else "round",
					p + Vector3.UP * (j + .5) * 1.45,
					Vector3(w, 1.47, w),
					tint
				)
			if temple:
				land.part("box", p + Vector3.UP * 11, Vector3(4, 2, 4), GOLD)
				land.part("box", p + Vector3(0, 11, 2.1), Vector3(1.4, 2, .2), "653338")
				for i in range(-radius, radius + 1):
					for j in range(-radius, radius + 1):
						var c = cell(p + Vector3(i, 0, j))
						if routes.grid.is_in_boundsv(c):
							routes.grid.set_point_solid(c)
			else:
				routes.block(p, radius)
		"hives", "tent":
			for i in 6:
				var a = i * PI / 3
				var at = p + Vector3(3 * cos(a), 0, 3 * sin(a))
				if kind == "tent":
					land.part(
						"cone",
						at + Vector3.UP * 2,
						Vector3(4.2, 4.7, 4.2),
						colors[4] if i % 2 else "fff1b4"
					)
					routes.block(at, 1.96)
				else:
					for j in 4:
						land.part(
							"round",
							at + Vector3.UP * (.23 + j * .46),
							Vector3(1.8 - .19 * j, .45, 1.8 - .19 * j),
							GOLD if j % 2 else "bc702d"
						)
					routes.block(at, 1.24)


func farmland(p, w, h):
	include(p, maxf(w, h) * .5)
	land.part("flat", p, Vector3(w, .012, h), "916040")
	for i in floori(w / 1.42):
		var row = p + Vector3(i * 1.42 - w * .5 + .78, .21, 0)
		land.part("box", row, Vector3(1.06, .45, h - .8), ["d49827", "f8bb40", "de8e2d"][i % 3])
		for j in floori(h * .64):
			land.part(
				"ball", row + Vector3(0, .23, 1.47 * j - h * .5 + 1.33), Vector3(1, .65, 1.4), "ffcf55"
			)


func grove(p, r, orderly):
	for i in range(-r, r, 4):
		for j in range(-r, r, 4):
			var q = p + Vector3(i, 0, j)
			if not orderly:
				q += Vector3(rng.randf_range(-1, 1), 0, rng.randf_range(-1, 1))
			if q.distance_to(p) < r and vacant(q, 1):
				land.tree(q, rng.randf_range(.85, 1.4), orderly)
				routes.block(q, .93)
				include(q, 1)


func countryside():
	var area = map.width * map.depth
	var ocean = map.name in ["Lotus Bay", "Starfall"]
	# Fade the horizon into a broken mountain silhouette and thick woods.
	for i in 4:
		var a = point(0, 0)
		var b = point(map.width, 0)
		if i % 2:
			b = point(0, map.depth)
		var normal = Vector3.LEFT if i % 2 else Vector3.FORWARD
		if i >= 2:
			var shift = -normal * (map.width if i % 2 else map.depth)
			a += shift
			b += shift
			normal = -normal
		for j in ceili(a.distance_to(b) / 1.65):
			var p = a + a.direction_to(b) * j * 1.65
			if ocean or wet.has(cell(p)):
				continue
			var wave = sin(j * .25 + i * 2.8) + .45 * cos(j * .71)
			var bank = p + normal * (6 + wave * 2.6)
			if land.biome == 4:
				if j % 4 == 0:
					var h = 3 + absf(wave) * 4
					var ridge = bank + normal * 8
					var sand = Color(colors[1]).darkened(.08 + .12 * absf(wave))
					land.part("ball", ridge, Vector3(18, h * 1.7, 18), sand)
					if map.name == "Copper Mesa" and j % 8 == 0:
						land.part(
							"round", ridge + Vector3.UP * h * .65, Vector3(11, h * 1.9, 11), "b56a46"
						)
				land.part("ball", bank, Vector3(3, 1.9, 3), "aa6e45")
			elif (
				(land.biome == 2 and map.name != "Winterbell")
				or map.name in ["Mistspire", "Moonshard", "Cider Hill"]
			):
				if j % 5 == 0:
					var h = 10 + 7 * wave + 6 * absf(sin(j * .74))
					var base = bank + normal * 10
					var tint = Color(colors[2]).lerp(Color("908399"), .43)
					land.part("cone", base + Vector3.UP * (h * .45), Vector3(22, h, 22), tint)
					if land.biome == 2:
						land.part(
							"cone", base + Vector3.UP * (h * .79), Vector3(8.4, h * .36, 8.4), "e9e1ea"
						)
				land.tree(p + normal * rng.randf_range(2.1, 8), rng.randf_range(.74, 1.92))
			elif map.name in ["Briarwatch", "Winterbell", "Peach Garden", "Silk Lantern"]:
				var turn = Vector3.UP * (PI / 2 if i % 2 == 0 else 0.0)
				var pos = p + normal * 2
				var h = 2.7 if j % 11 else 5.4
				land.part("box", pos + Vector3.UP * h * .5, Vector3(1.7, h, 1.66), "937871", turn)
				land.part("box", pos + Vector3.UP * h, Vector3(2, .46, 1.66), colors[5], turn)
				if j % 11 == 0:
					land.part("cone", pos + Vector3.UP * 6.6, Vector3(4.2, 2.7, 4.2), colors[4])
				if j % 2 == 0:
					land.tree(bank + normal * 2, 1.45)
			else:
				var tint = Color(colors[2]).lerp(Color(colors[1]), .54)
				land.part("ball", bank + normal * 7, Vector3(15, 10 + wave * 3, 16), tint)
				land.tree(bank, rng.randf_range(.97, 2.13))
				if wave > -.35:
					land.tree(p + normal * rng.randf_range(1.84, 3.77), rng.randf_range(.6, 1.16))
	for i in floori(area / 8):
		var p = point(rng.randf() * map.width, rng.randf() * map.depth)
		if not vacant(p, 1):
			continue
		if i % 7 == 0:
			land.tree(p, rng.randf_range(.65, 1.37))
			routes.block(p, 1)
			include(p, 1)
		else:
			land.part("spire", p + Vector3.UP * .14, Vector3(.37, .54, .31), colors[2])
			land.part(
				"ball",
				p + Vector3(.13, .28, .06),
				Vector3(.26, .22, .26),
				[colors[3], "ffc07d", "ee9eb8"][i % 3]
			)
