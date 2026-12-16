extends RefCounted

# The village and every traveler share this cache. Only the review scene keeps
# a second set of references so it can switch back to the original shapes.
var cache = {}
var detail = 1


func apply_to(root, actor):
	for item in root.find_children("*", "MeshInstance3D", true, false):
		if item.mesh is PrimitiveMesh:
			item.set_meta("base_mesh", item.mesh)
			item.set_meta("source_scale", item.scale)
			item.set_meta("traveler", actor)
			item.mesh = mesh_for(item.mesh, item.scale, actor)


# Combine identical static siblings only. Their parent still controls visibility
# and movement, so the mill sails, buildings and menu switch independently.
func batch_static(parent, children):
	var retained = []
	var repeated = {}
	for child in children:
		if not child is MeshInstance3D:
			if child.get_child_count():
				batch_static(child, child.get_children())
			retained.append(child)
			continue
		if not child.has_meta("base_mesh"):
			retained.append(child)
			continue
		if not repeated.has(child.mesh):
			repeated[child.mesh] = []
		repeated[child.mesh].append(child)
	for pieces in repeated.values():
		if pieces.size() < 3:
			retained.append_array(pieces)
			continue
		var first = pieces[0]
		var mm = MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = first.mesh
		mm.instance_count = pieces.size()
		var batch = MultiMeshInstance3D.new()
		batch.multimesh = mm
		batch.cast_shadow = first.cast_shadow
		batch.set_meta("base_mesh", first.get_meta("base_mesh"))
		batch.set_meta("source_scale", first.get_meta("source_scale"))
		batch.set_meta("traveler", false)
		for i in pieces.size():
			mm.set_instance_transform(i, pieces[i].transform)
			pieces[i].free()
		parent.add_child(batch)
		retained.append(batch)
	return retained


func refresh(root):
	for item in root.find_children("*", "GeometryInstance3D", true, false):
		if item.has_meta("base_mesh"):
			var replacement = mesh_for(
				item.get_meta("base_mesh"), item.get_meta("source_scale"), item.get_meta("traveler")
			)
			if item is MultiMeshInstance3D:
				item.multimesh.mesh = replacement
			else:
				item.mesh = replacement


func mesh_for(source, size, actor):
	var key = [source, size, actor, detail]
	if not cache.has(key):
		var replacement = refine(source, size, actor)
		cache[key] = replacement if replacement != null else source
	return cache[key]


func refine(source, size, actor):
	# Never spend extra geometry on invisible weather, sparks or tiny dots.
	if source is SphereMesh:
		if size.length() < .38:
			return null
		var sphere = source.duplicate()
		sphere.radial_segments = [14, 20, 32, 40][detail] if actor else [12, 14, 18, 22][detail]
		sphere.rings = [7, 10, 16, 20][detail] if actor else [7, 8, 9, 11][detail]
		return sphere
	if source is BoxMesh:
		if (
			size.x > 20
			or size.length() < .18
			or source.material.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED
		):
			return null
		return chamfer(size, source.material, actor)
	if not source is CylinderMesh or source.radial_segments >= 40:
		return null
	var profile = []
	var count = [12, 14, 18, 22][detail]
	if actor:
		# Preserve the taper. Turn the hard edges at the hem, collar and brim
		# into narrow angled bands that catch the existing lights.
		var top = source.top_radius
		var band = clampf(.041 / size.y, .05, .235)
		var lip = clampf(.031 / size.x, .021, .067)
		profile = [
			Vector2(.5 - lip, -.5),
			Vector2(.5, -.5 + band),
			Vector2(lerpf(top, .5, band), .5 - band),
			Vector2(top - lip, .5)
		]
		count = [14, 20, 28, 36][detail]
	elif source.top_radius == 0 and size.y > 3.0 and size.x > 1.9:
		# A shallow flare where two tiers overlap keeps the original pine outline.
		profile = [Vector2(.447, -.5), Vector2(.5, -.444), Vector2(.384, -.308), Vector2(.012, .5)]
	elif size.y < .12 and size.x > 1.25:
		profile = [Vector2(.475, -.5), Vector2(.5, -.16), Vector2(.47, .5)]
	elif size.y < .05:
		return null
	else:
		var curved = source.duplicate()
		curved.radial_segments = count
		return curved
	var rings = []
	for point in profile:
		var ring = PackedVector3Array()
		for i in range(count):
			var angle = TAU * (i + .5) / count
			ring.append(Vector3(sin(angle) * point.x, point.y, cos(angle) * point.x))
		rings.append(ring)
	return solid(rings, source.material, .85 if actor else .71)


func chamfer(size, material, actor):
	# Compute the bevel in world units so thin beams keep a straight edge.
	var width = minf(.064, minf(size.x, minf(size.y, size.z)) * (.21 if actor else .129))
	var x = width / size.x
	var y = width / size.y
	var z = width / size.z
	var rings = []
	for h in [-.5, -.5 + y, .5 - y, .5]:
		var inset = 1.0 if absf(h) == .5 else 0.0
		var a = .5 - x * inset
		var b = .5 - z * inset
		var k = 1.0 - inset * .57
		rings.append(
			PackedVector3Array(
				[
					Vector3(a - x * k, h, b),
					Vector3(a, h, b - z * k),
					Vector3(a, h, -b + z * k),
					Vector3(a - x * k, h, -b),
					Vector3(-a + x * k, h, -b),
					Vector3(-a, h, -b + z * k),
					Vector3(-a, h, b - z * k),
					Vector3(-a + x * k, h, b)
				]
			)
		)
	return solid(rings, material)


# The input rings wind clockwise from +Z toward +X. Split normals at each
# bevel to keep flat facets even on the narrowest pieces.
func solid(rings, material, roundness = 0.0):
	var surface = SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_material(material)
	var n = rings[0].size()
	for row in range(rings.size() - 1):
		var lo = rings[row]
		var hi = rings[row + 1]
		for i in range(n):
			var j = (i + 1) % n
			var normal = (lo[j] - lo[i]).cross(hi[i] - lo[i]).normalized()
			for v in [lo[i], hi[i], lo[j], lo[j], hi[i], hi[j]]:
				var radial = Vector3(v.x, 0, v.z).normalized() * Vector2(normal.x, normal.z).length()
				radial.y = normal.y
				surface.set_normal(normal.lerp(radial, roundness).normalized())
				surface.add_vertex(v)
	for i in range(1, n - 1):
		surface.set_normal(Vector3.UP)
		for j in [0, i + 1, i]:
			surface.add_vertex(rings[-1][j])
		surface.set_normal(Vector3.DOWN)
		for j in [0, i, i + 1]:
			surface.add_vertex(rings[0][j])
	surface.index()
	return surface.commit()
