extends RefCounted

# One texel per navigation cell. Store trail coverage, original water, meadow
# tint and contact shading together. Terrain changes only when a map is built.
const PATH_COLORS = ["a57956", "a57b4a", "928780", "b17e57", "bf8752", "9b7484"]
const WATER_COLORS = ["237c89", "338982", "458faf", "238b8a", "238f96", "414e97"]
const FLOOR = preload("res://village_surface.gdshader")
var padding: Vector2i
var origin: Vector2i
var size: Vector2i
var pixels = PackedByteArray()
var clearing = Color.TRANSPARENT
var ravine = false
var ocean = false
var glints = []
static var grain: ImageTexture


func _init(map):
	# Include the off-map ends of rivers and lakes visible in the panorama.
	var bounds := Rect2i(0, 0, map.width + 1, map.depth + 1)
	for f in map.terrain:
		if f[0] in ["river", "rift"]:
			var r := ceili(f[1])
			for i in range(2, f.size(), 2):
				bounds = bounds.merge(Rect2i(f[i] - r, f[i + 1] - r, 2 * r + 1, 2 * r + 1))
		elif f[0] in ["lake", "abyss"]:
			var radius := Vector2i(f[1], f[2])
			var center := Vector2i(f[3], f[4])
			if radius.x > map.width and radius.y > map.depth:
				ocean = true
			else:
				bounds = bounds.merge(Rect2i(center - radius, 2 * radius + Vector2i.ONE))
	bounds = bounds.grow(6)
	padding = -bounds.position
	origin = Vector2i(map.x, map.z) + padding
	# Align the first three mip levels to avoid shifting the banks under the bridges.
	size = Vector2i(ceili(bounds.size.x / 8.0), ceili(bounds.size.y / 8.0)) * 8
	pixels.resize(size.x * size.y * 4)


func mark(pos: Vector3, channel: int, strength: float):
	var x = roundi(pos.x) + origin.x
	var z = roundi(pos.z) + origin.y
	if x >= 0 and x < size.x and z >= 0 and z < size.y:
		var id: int = (z * size.x + x) * 4 + channel
		pixels[id] = maxi(pixels[id], clampi(roundi(strength * 255), 0, 255))


func meadow(pos, radius, shade):
	# Coarse mip levels blend these samples into wide patches without hard rims.
	mark(pos, 2, shade)
	for axis in [Vector3.RIGHT, Vector3.LEFT, Vector3.FORWARD, Vector3.BACK]:
		mark(pos + axis * radius * .27, 2, shade)


# Preserve the shapes between navigation cells, including island cutouts.
func basin(center: Vector3, rx: float, rz: float, island: bool):
	var cx := center.x + origin.x
	var cz := center.z + origin.y
	var scale := minf(rx, rz) * 56.0
	for z in range(maxi(0, floori(cz - rz - 3)), mini(size.y, ceili(cz + rz + 3) + 1)):
		var dz := (z - cz) / rz
		for x in range(maxi(0, floori(cx - rx - 3)), mini(size.x, ceili(cx + rx + 3) + 1)):
			var dx := (x - cx) / rx
			var value := clampi(roundi(127.5 + (1.0 - sqrt(dx * dx + dz * dz)) * scale), 0, 255)
			var id := (z * size.x + x) * 4 + 1
			pixels[id] = mini(pixels[id], 255 - value) if island else maxi(pixels[id], value)


func lane(a: Vector3, b: Vector3, river_radius: float = 0.0):
	var start := Vector2(a.x, a.z) + Vector2(origin)
	var end := Vector2(b.x, b.z) + Vector2(origin)
	# Rasterize just the narrow strip touched by this segment, including round caps.
	var swap_axes := absf(end.y - start.y) > absf(end.x - start.x)
	if swap_axes:
		start = Vector2(start.y, start.x)
		end = Vector2(end.y, end.x)
	if start.x > end.x:
		var tmp := start
		start = end
		end = tmp
	var span := end - start
	var slope := span.y / maxf(span.x, .001)
	var length_sq := maxf(.001, span.length_squared())
	var width := size.y if swap_axes else size.x
	var depth := size.x if swap_axes else size.y
	var margin := 3.0 + river_radius
	var across := 4.0 + river_radius * 1.42
	for x in range(maxi(0, ceili(start.x - margin)), mini(width, floori(end.x + margin) + 1)):
		var center := start.y + clampf(x - start.x, 0, span.x) * slope
		for y in range(maxi(0, ceili(center - across)), mini(depth, floori(center + across) + 1)):
			var v := Vector2(x, y) - start
			var d := (v - span * clampf(v.dot(span) / length_sq, 0, 1)).length_squared()
			var id := (x * size.x + y if swap_axes else y * size.x + x) * 4
			if river_radius > 0.0:
				var water := clampi(roundi(127.5 + (river_radius - sqrt(d)) * 56.0), 0, 255)
				pixels[id + 1] = maxi(pixels[id + 1], water)
				continue
			if d >= 8.0:
				continue
			var value := roundi(255.0 - d * 31.875)
			# Blend the inside corners of intersections without widening straight runs.
			var overlap := maxi(0, 112 - absi(value - pixels[id]))
			pixels[id] = mini(255, maxi(value, pixels[id]) + overlap * overlap / 448)


func finish(land):
	for item in glints:
		var p = item[0]
		var cell = Vector2i(roundi(p.x), roundi(p.z)) + origin
		if (
			Rect2i(Vector2i.ZERO, size).has_point(cell)
			and pixels[(cell.y * size.x + cell.x) * 4 + 1] > 178
		):
			land.part("glint", p, item[1], item[2], item[3])
	for p in land.sites + land.stops:
		mark(p, 3, 1)
		for offset in [Vector3.LEFT, Vector3.RIGHT, Vector3.BACK, Vector3.FORWARD]:
			mark(p + offset, 3, .7)
	var field = Image.create_from_data(size.x, size.y, false, Image.FORMAT_RGBA8, pixels)
	field.generate_mipmaps()
	if not grain:
		var noise = FastNoiseLite.new()
		noise.seed = 129
		noise.frequency = .062
		noise.fractal_octaves = 3
		var tile = noise.get_seamless_image(128, 128)
		tile.generate_mipmaps()
		grain = ImageTexture.create_from_image(tile)
	var mat = ShaderMaterial.new()
	mat.shader = FLOOR
	mat.set_shader_parameter("field", ImageTexture.create_from_image(field))
	mat.set_shader_parameter("grain", grain)
	mat.set_shader_parameter("offset", Vector2(origin - padding))
	mat.set_shader_parameter("padding", Vector2(padding))
	mat.set_shader_parameter("extent", Vector2(land.map.width, land.map.depth))
	mat.set_shader_parameter("ocean", ocean)
	mat.set_shader_parameter("grass", Color(land.palette[1]))
	mat.set_shader_parameter("foliage", Color(land.palette[2]))
	mat.set_shader_parameter("trail", Color(PATH_COLORS[land.biome]))
	mat.set_shader_parameter("clearing", clearing)
	mat.set_shader_parameter("water", Color("30274d" if ravine else WATER_COLORS[land.biome]))
	mat.set_shader_parameter(
		"bank", Color("89729e" if ravine else ("d1e4ef" if land.biome == 2 else "b99c72"))
	)
	var floor_mesh = PlaneMesh.new()
	floor_mesh.size = Vector2(1024, 1024)
	floor_mesh.material = mat
	var surface = MeshInstance3D.new()
	surface.name = "VillageSurface"
	surface.mesh = floor_mesh
	surface.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	surface.position.y = -.02
	land.add_child(surface)
