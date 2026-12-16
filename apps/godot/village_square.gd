extends RefCounted

# Keep the seating radius clear while giving every council its own gathering place.
# Floor, trim, landmark at the edge, ground pattern orientation.
const COURTS = {
	"Hearthwood": ["earth", "b47a4c", "fir", 12],
	"Fernwater": ["boardwalk", "876a46", "reed", 26],
	"Briarwatch": ["flagstone", "915a54", "banner", 45],
	"Pinehaven": ["pier", "965438", "cargo", -20],
	"Amber Fields": ["earth", "cd9a44", "grain", 5],
	"Red Orchard": ["lawn", "b26b39", "apple", 32],
	"Honeycross": ["honeycomb", "eaa83e", "hive", 0],
	"Cider Hill": ["boardwalk", "9d5b36", "barrel", -28],
	"Frostfell": ["ice", "8291b6", "fir", 13],
	"Silver Lake": ["pier", "815a49", "beacon", 90],
	"Winterbell": ["mosaic", "4c628f", "arch", 2],
	"Glacier Gate": ["flagstone", "529cb2", "ice", 23],
	"Petalbrook": ["petal", "d8787d", "cherry", 16],
	"Peach Garden": ["lawn", "ed9c78", "gate", -35],
	"Lotus Bay": ["petal", "48a79e", "reed", 0],
	"Silk Lantern": ["boardwalk", "a43536", "lantern", 90],
	"Sunstone": ["mosaic", "de883d", "pillar", 45],
	"Mirage Wells": ["earth", "edbc73", "palm", 0],
	"Saffron Market": ["carpet", "a73837", "tent", 15],
	"Copper Mesa": ["flagstone", "b45b39", "mesa", -18],
	"Moonshard": ["ice", "8351c2", "shard", 32],
	"Iris Hollow": ["petal", "ac71cc", "iris", 12],
	"Starfall": ["mosaic", "6d65bc", "star", 17],
	"Mistspire": ["carpet", "59578a", "spire", 45],
	"Cedar Pass": ["lawn", "928347", "fir", -18],
	"Barley Bend": ["earth", "d99c53", "grain", 35],
	"Rimewatch": ["ice", "74bad9", "ice", 12],
	"Koi Crossing": ["boardwalk", "b7543e", "cherry", 26],
	"Dunecrest": ["carpet", "d56430", "pillar", 27],
	"Eclipse Vale": ["mosaic", "613296", "shard", -22]
}
var land
var trim
var style
var motif
var angle


func build(scene):
	land = scene
	var court = COURTS[land.map.name]
	style = court[0]
	trim = Color(court[1])
	motif = court[2]
	angle = deg_to_rad(court[3])
	flooring()
	# Gaps are the actual streets and clue approaches.
	for i in 18:
		var a = i * TAU / 18 + angle
		var p = Vector3(sin(a), 0, cos(a)) * (9.9 + .68 * sin(i * 2.8))
		if not clear(p):
			continue
		var toward_camera = cos(a - deg_to_rad(land.map.bearing))
		if toward_camera < .6 or i % 2 == 0:
			landmark(p, a, toward_camera > .45)
		else:
			garden(p)
	for i in 82:
		var a = i * 2.4
		var p = Vector3(sin(a), 0, cos(a)) * (7.6 + fmod(i * 1.63, 4.6))
		if clear(p):
			for j in 3:
				var at = p + Vector3(.25 * cos(j * 2), .12, .25 * sin(j * 2))
				land.part(
					"ball", at, Vector3(.34, .36, .31), land.palette[2] if j else trim.lightened(.29)
				)


func clear(p):
	for site in land.sites:
		if (
			p.distance_to(site) < 4.25
			or p.distance_to(Geometry3D.get_closest_point_to_segment(p, Vector3.ZERO, site)) < 2.35
		):
			return false
	for road in land.map.roads:
		for i in range(1, road.size() - 2, 2):
			var a = Vector3(road[i] - land.map.x, 0, road[i + 1] - land.map.z)
			var b = Vector3(road[i + 2] - land.map.x, 0, road[i + 3] - land.map.z)
			if Geometry3D.get_closest_point_to_segment(p, a, b).distance_to(p) < 2.05:
				return false
	return not land.routes.grid.is_point_solid(Vector2i(roundi(p.x), roundi(p.z)))


func tile(pos, w, h, color, turn = 0.0):
	land.part(
		"flat", pos.rotated(Vector3.UP, angle), Vector3(w, .008, h), color, Vector3.UP * (angle + turn)
	)


func flooring():
	var edge = trim.darkened(.33)
	match style:
		"pier", "boardwalk":
			for i in range(-10, 11):
				var half = 6.6 if style == "pier" else sqrt(57 - i * i * .44)
				tile(
					Vector3(0, .032, i * .66),
					half * 2,
					.633,
					["a47653", "946448", "916245", "b18460"][i % 4]
				)
				for side in [-1, 1]:
					tile(Vector3((half - .32) * side, .043, i * .66), .1, .1, "483331")
			for side in [-1, 1]:
				tile(Vector3(0, .049, side * 6.73), 13.5 if style == "pier" else 8, .28, edge)
		"flagstone", "honeycomb":
			for i in range(-6, 7):
				for j in range(-6, 7):
					var p = Vector3((i + .5 * (j % 2)) * 1.33, .029, j * 1.18)
					if p.length() > 7.94:
						continue
					if style == "honeycomb":
						land.part(
							"hex",
							p,
							Vector3(1.49, .021, 1.49),
							trim.darkened(absf(sin(i + j * 8)) * .26)
						)
					else:
						var c = Color("988880").lerp(trim, .17 + .35 * abs(sin(i * 17 + j * 12)))
						tile(p, 1.28, 1.13, c)
		"mosaic", "carpet":
			tile(Vector3.UP * .025, 14, 14, edge)
			tile(Vector3.UP * .036, 13.55, 13.55, "eabf81")
			tile(Vector3.UP * .044, 13.18, 13.18, trim)
			for i in 4:
				var a = i * PI / 2
				for j in range(-6, 7):
					tile(Vector3(j, .054, 6.18).rotated(Vector3.UP, a), .43, .43, "ffe0a3", PI / 4)
			if style == "mosaic":
				tile(Vector3.UP * .057, 10, 10, edge)
				tile(Vector3.UP * .066, 9.3, 9.3, "ba977c")
			tile(Vector3.UP * .074, 6.4, 6.4, "fed380", PI / 4)
			tile(Vector3.UP * .085, 6.09, 6.09, trim, PI / 4)
		"petal", "ice":
			land.part("rim", Vector3.UP * .025, Vector3(13, .01, 13), edge)
			for i in 10:
				var a = i * PI / 5 + angle
				var p = Vector3(0, .034, 4.76).rotated(Vector3.UP, a)
				land.part(
					"round",
					p,
					Vector3(3.86, .01, 6.08),
					trim.lightened(.22 + .18 * (i % 2)),
					Vector3.UP * a
				)
			land.part("rim", Vector3.UP * .049, Vector3(10.7, .011, 10.7), trim)
			land.part(
				"rim",
				Vector3.UP * .06,
				Vector3(10.2, .009, 10.2),
				"aec6d7" if style == "ice" else "c89979"
			)
		_:
			var dye = Color(land.palette[1]).darkened(.12) if style == "lawn" else trim.darkened(.18)
			land.surface.clearing = dye
			for i in 48:
				var a = i * 2.41
				var r = sqrt(i / 48.0) * 6.7
				if r > 2.35:
					land.part(
						"pebble",
						Vector3(r * sin(a), .007, r * cos(a) * .89),
						Vector3(.36, .017, .16),
						dye.lightened(.12),
						Vector3.UP * a
					)
			for i in 44:
				var a = i * TAU / 44
				var p = Vector3(7.68 * sin(a), .017, 6.72 * cos(a))
				if clear(p):
					land.part(
						"pebble",
						p,
						Vector3(.94, .095, .36),
						edge.lerp(dye, .24 + .24 * sin(i)),
						Vector3.UP * a
					)


func garden(p):
	for j in 5:
		var q = p + Vector3(.52 * cos(j), .28, .5 * sin(j))
		land.part("ball", q, Vector3(.9, .67, .86), land.palette[2])
		land.part("ball", q + Vector3.UP * .34, Vector3.ONE * .33, trim.lightened(.4))


func lantern(p):
	land.part("box", p + Vector3.UP * 1.18, Vector3(.18, 2.36, .18), land.TIMBER)
	land.part("glow", p + Vector3.UP * 2.36, Vector3(.56, .75, .54), "ffba58")
	land.part("cone", p + Vector3.UP * 2.92, Vector3(1.18, .54, 1.18), trim)


func landmark(p, a, low):
	if low and motif not in ["cargo", "grain", "barrel", "hive", "reed"]:
		garden(p)
		return
	var turn = Vector3.UP * a
	var side = Vector3.RIGHT.rotated(Vector3.UP, a)
	match motif:
		"fir", "cherry", "apple", "iris", "palm":
			land.tree(p, .81, motif != "fir")
			garden(p)
			if motif == "apple":
				for i in 8:
					land.part("ball", p + Vector3(cos(i), 1.85, sin(i)), Vector3.ONE * .31, "f54625")
		"beacon", "lantern", "gate", "arch":
			lantern(p + side * 1.2)
			lantern(p - side * 1.2)
			if motif != "beacon":
				land.part("box", p + Vector3.UP * 3.22, Vector3(3.7, .23, .43), land.TIMBER, turn)
				land.part("box", p + Vector3.UP * 3.45, Vector3(4, .26, .71), trim, turn)
				land.part("glow", p + Vector3.UP * 2.65, Vector3(.57, .74, .49), "ff8342")
		"pillar", "banner", "tent", "spire":
			land.part(
				"round",
				p + Vector3.UP * 1.82,
				Vector3(.58, 3.65, .58),
				"cfa675" if motif == "pillar" else land.TIMBER
			)
			land.part("box", p + Vector3.UP * 3.72, Vector3(1.51, .25, 1.51), trim, turn)
			if motif == "pillar":
				land.part("spire", p + Vector3.UP * 4.21, Vector3(1, .86, 1), "efc249")
			else:
				land.part("box", p + Vector3.UP * 2.5 + side * .77, Vector3(1.34, 2.23, .09), trim, turn)
				land.part(
					"box",
					p + Vector3.UP * 2.52 + side * .77,
					Vector3(.67, .67, .12),
					"ffe29f",
					Vector3(0, a, PI / 4)
				)
		"ice", "shard", "star", "mesa":
			for i in 5:
				var h = 1.6 + i * .62
				var offset = Vector3(.74 * cos(i * 1.3), h * .46, .7 * sin(i * 1.3))
				land.part(
					"spire" if motif != "mesa" else "round",
					p + offset,
					Vector3(1.2, h, 1.2),
					trim.lightened((i % 3) * .21),
					Vector3(.13, i, .15)
				)
		"grain", "barrel", "hive", "cargo":
			for i in 3:
				var q = p + side * (i - 1) * .95
				var h = 1.2 - .24 * abs(i - 1)
				if motif in ["hive", "barrel"]:
					land.part("round", q + Vector3.UP * h * .5, Vector3(.86, h, .86), trim)
					for y in [.2, h - .2]:
						land.part("round", q + Vector3.UP * y, Vector3(.93, .12, .93), land.TIMBER)
				else:
					land.part(
						"box",
						q + Vector3.UP * h * .5,
						Vector3(.87, h, .91),
						trim.lightened(.12 * i),
						turn
					)
					land.part(
						"box", q + Vector3.UP * h * .5, Vector3(.16, h + .06, .96), land.TIMBER, turn
					)
		"reed":
			for i in 12:
				var q = p + side * cos(i * 3.7)
				land.part(
					"spire",
					q + Vector3.UP * .68,
					Vector3(.33, 1.8, .33),
					land.palette[2],
					Vector3(.18, i, .42)
				)
	land.routes.block(p, .86)
