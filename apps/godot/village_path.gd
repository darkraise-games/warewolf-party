extends RefCounted

var hearth = 1.85
const ARC_STEP = PI / 8.0


func destination(start, point):
	var goal = clamp_to_map(point)
	if goal.length() < hearth:
		var direction = start if goal.is_zero_approx() else goal
		goal = (Vector3.BACK if direction.is_zero_approx() else direction.normalized()) * hearth
	return goal


# Join two tangents with a short arc. Retaining the waypoints prevents
# oscillation when a villager walks straight across the fire to the chapel.
func plan(start, goal):
	var path = []
	if start.distance_to(goal) > .1:
		var near = Geometry3D.get_closest_point_to_segment(Vector3.ZERO, start, goal)
		if near.length() < hearth:
			var from = atan2(start.z, start.x)
			var angle = wrapf(atan2(goal.z, goal.x) - from, -PI, PI)
			var first = acos(minf(1.0, hearth / maxf(.01, start.length())))
			var last = acos(minf(1.0, hearth / maxf(.01, goal.length())))
			var arc = maxf(0.0, absf(angle) - first - last)
			var count = maxi(1, ceili(arc / ARC_STEP))
			for i in range(count + 1):
				var a = from + signf(angle) * (first + arc * i / count)
				path.append(Vector3(cos(a), 0, sin(a)) * hearth)
	path.append(goal)
	return path


var grid = AStarGrid2D.new()


# The square is clear of other obstacles. Only update the narrow band of
# grid cells added or removed when the seating ring changes.
func set_hearth(radius):
	if is_equal_approx(hearth, radius):
		return false
	var limit = ceili(maxf(hearth, radius))
	for x in range(-limit, limit + 1):
		for z in range(-limit, limit + 1):
			var cell = Vector2i(x, z)
			var distance = cell.length()
			var inside = distance <= radius
			if inside != (distance <= hearth):
				grid.set_point_solid(cell, inside)
				connected += -1 if inside else 1
	hearth = radius
	return true


func clamp_to_map(p):
	var r = grid.region
	return Vector3(clampf(p.x, r.position.x, r.end.x - 1), 0, clampf(p.z, r.position.y, r.end.y - 1))


func build(map):
	grid.region = Rect2i(-map.x, -map.z, map.width + 1, map.depth + 1)
	grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	grid.update()
	grid.fill_solid_region(grid.region, false)


func block(point, radius, solid = true):
	var center = Vector2(point.x, point.z)
	for x in range(floori(point.x - radius), ceili(point.x + radius) + 1):
		for z in range(floori(point.z - radius), ceili(point.z + radius) + 1):
			if grid.is_in_bounds(x, z) and center.distance_squared_to(Vector2(x, z)) <= radius * radius:
				grid.set_point_solid(Vector2i(x, z), solid)


# Mark isolated pockets inside walls and out in the water as unreachable.
# A tap in one lands on the nearest connected bank instead.
var connected = 0


func keep_connected():
	# One blocked cell around the edges makes each neighbor a fixed offset.
	# Mark on enqueue so the queue contains exactly the accessible tiles.
	var bounds = grid.region
	var stride = bounds.size.x + 2
	var cells = PackedByteArray()
	cells.resize(stride * (bounds.size.y + 2))
	const BLOCKED = 1
	const VISITED = 2
	cells.fill(BLOCKED)
	for z in bounds.size.y:
		var row = (z + 1) * stride + 1
		for x in bounds.size.x:
			if not grid.is_point_solid(bounds.position + Vector2i(x, z)):
				cells[row + x] = 0
	var start = Vector2i(0, 4) - bounds.position
	var first = (start.y + 1) * stride + 1 + start.x
	cells[first] = VISITED
	var queue: Array[int] = [first]
	var offsets: Array[int] = [-stride, stride, -1, 1]
	var head = 0
	while head < queue.size():
		var center = queue[head]
		head += 1
		for step in offsets:
			var index: int = center + step
			if cells[index] == 0:
				cells[index] = VISITED
				queue.append(index)
	connected = queue.size()
	for z in bounds.size.y:
		var row = (z + 1) * stride + 1
		for x in bounds.size.x:
			if cells[row + x] == 0:
				grid.set_point_solid(bounds.position + Vector2i(x, z))


func nearest(pos):
	pos = clamp_to_map(pos)
	var cell = Vector2i(roundi(pos.x), roundi(pos.z))
	if not grid.is_point_solid(cell):
		return cell
	for r in range(1, maxi(grid.region.size.x, grid.region.size.y)):
		var best = INF
		var found = cell
		for j in range(-r, r):
			for edge in [Vector2i(j, -r), Vector2i(r, j), Vector2i(-j, r), Vector2i(-r, -j)]:
				var p = cell + edge
				if grid.is_in_boundsv(p) and not grid.is_point_solid(p):
					var d = pos.distance_squared_to(Vector3(p.x, 0, p.y))
					if d < best:
						best = d
						found = p
		if best < INF:
			return found
	return cell


func across(start, point):
	var goal = destination(start, point)
	# Retain precise sub-cell taps and smooth fire avoidance in the council.
	if maxf(start.length(), goal.length()) <= 8.6:
		return plan(start, goal)
	var end = nearest(goal)
	if Vector2i(roundi(goal.x), roundi(goal.z)) != end:
		if start.distance_to(goal) < .5:
			return [start]
		goal = Vector3(end.x, 0, end.y)
	if start.distance_to(goal) < .5:
		return [goal]
	var cells = grid.get_id_path(nearest(start), end)
	if cells.is_empty():
		return [start]
	var path = []
	for i in range(1, cells.size() - 1):
		if cells[i] - cells[i - 1] != cells[i + 1] - cells[i]:
			path.append(Vector3(cells[i].x, 0, cells[i].y))
	path.append(goal)
	return path


static func footprints(world):
	var marks = []
	for i in range(46):
		var foot = world.group(world, Vector3.ZERO)
		world.shape(foot, "disk", Vector3(0, .108, .064), Vector3(.165, .014, .21), "ffdf94", true)
		world.shape(foot, "disk", Vector3(0, .108, -.108), Vector3(.13, .014, .092), "ffdf94", true)
		foot.visible = false
		marks.append(foot)
	return marks


static func show_path(marks, start, path):
	var index = 0
	var distance = .74
	for goal in path:
		var direction = start.direction_to(goal)
		var length = start.distance_to(goal)
		while distance < length and index < marks.size():
			var foot = marks[index]
			foot.rotation.y = atan2(direction.x, direction.z)
			var side = Vector3(direction.z, 0, -direction.x)
			foot.position = start + direction * distance + side * (.125 if index % 2 else -.125)
			foot.visible = true
			index += 1
			distance += .61
		distance -= length
		start = goal
	for i in range(index, marks.size()):
		marks[i].visible = false
