extends SceneTree

const Village = preload("res://world.gd")
var world
var visits = []


func _initialize():
	run.call_deferred()


func tick(frames):
	for i in range(frames):
		world._process(1.0 / 60)


func run():
	world = Village.new()
	root.add_child(world)
	world.set_process(false)
	world.examined.connect(func(place): visits.append(place))
	var far_goal = world.land.routes.destination(Vector3.ZERO, Vector3(142, 0, -139))
	if far_goal != Vector3(83, 0, -60):
		return fail("Expanded village bounds are unavailable")
	world.reduced = true
	world.wide_view = true
	tick(1)
	if world.cam.size != world.OVERVIEW_SIZE:
		return fail("Missing overview camera")
	world.wide_view = false
	world.reduced = false
	var state = {
		"code": "test",
		"match": 1,
		"phase": "NIGHT",
		"rev": 1,
		"round": 1,
		"players": [],
		"me": "p0",
		"lines": []
	}
	for i in range(6):
		state.players.append({"id": "p%d" % i, "name": str(i), "skin": i, "alive": true})
	world.show_state(state)
	tick(80)
	state.phase = "DAY_DISCUSSION"
	state.rev = 2
	state.canSearch = true
	state.lines = [
		{"speaker": "p1", "target": "p4", "kind": "accuse", "round": 1, "seq": 1},
		{"speaker": "p4", "target": "p2", "kind": "defend", "round": 1, "seq": 2},
		{"speaker": "p0", "kind": "whisper", "round": 1}
	]
	world.show_state(state)
	tick(150)
	var cast = world.actors
	var cues = world.council
	if cast.p1.mouth.scale.length() > .2 or cast.p4.mouth.scale.length() > .2:
		return fail("Facial animation exceeded mouth bounds")
	if not cast.p1.cue.visible or not cast.p4.cue.visible or cast.p0.cue.visible:
		return fail("Wrong public exchange")
	if minf(cast.p1.limbs[1].rotation.x, cast.p1.limbs[3].rotation.x) > -1:
		return fail("Accusation gesture missing")
	state.paused = true
	world.show_state(state)
	var elapsed = cues.elapsed
	tick(150)
	if elapsed != cues.elapsed:
		return fail("Pause advanced the scene")
	state.paused = false
	world.show_state(state)
	tick(130)
	if cues.current.get("seq") != 2 or not cues.pending.is_empty():
		return fail("Repeated snapshot interrupted the exchange")
	world.reduced = true
	tick(1)
	if not cast.p4.head.rotation.is_zero_approx() or not is_zero_approx(cast.p4.limbs[3].rotation.x):
		return fail("Reduced motion left a gesture active")
	tick(180)
	world.show_state(state)
	cues.replay(state.lines.back())
	tick(1)
	if not cues.current.is_empty():
		return fail("Replayed a private or duplicate cue")
	cues.replay(state.lines.front())
	tick(1)
	if cues.current.get("seq") != 1 or not cues.replaying:
		return fail("Missing replay")
	world.greet("p2")
	if cast.p2.attention > 0:
		return fail("Greeting ignored reduced motion")
	world.reduced = false
	cues.clear()
	world.greet("p2")
	tick(20)
	for actor in [cast.p0, cast.p2]:
		if actor.attention <= 0 or minf(actor.limbs[1].rotation.x, actor.limbs[3].rotation.x) > -.3:
			return fail("Missing two-way greeting")
	tick(65)
	world.walk_to(Vector3(3, 0, 3.75))
	tick(12)
	var walker = cast.p0
	if absf(walker.knees[0].rotation.x - walker.knees[1].rotation.x) < .1:
		return fail("Knees did not alternate")
	if walker.elbows[0].rotation.x > -.3 or walker.chest.rotation.x < .08:
		return fail("Missing arm swing or travel lean")
	if absf(walker.boots[0].global_position.y - walker.boots[1].global_position.y) < .05:
		return fail("Boot did not clear the ground")
	for place in [1, 0, 2]:
		world.click(world.cam.unproject_position(world.markers[place].position))
		if not world.footprints.any(func(item): return item.visible):
			return fail("Missing trail")
		# Clue houses may now sit on opposite sides of a wider square.
		for i in range(600):
			if not visits.is_empty() and visits.back() == place:
				break
			tick(1)
			if cast.p0.node.position.length() < 1.55:
				return fail("Walked into the fire")
		if visits.is_empty() or visits.back() != place:
			return fail("Landmark not reached")
	if visits.size() != 3:
		return fail("Repeated a search")
	world.inspect_nearby()
	tick(5)
	if visits.size() != 4:
		return fail("Nearby inspection failed")
	state.phase = "DAY_VOTING"
	state.canSearch = false
	state.rev = 3
	world.show_state(state)
	tick(240)
	if not cues.current.is_empty() or cast.p0.node.position.distance_to(cast.p0.home) > .07:
		return fail("Trial did not reset the stage")
	state.rev = 4
	state.phase = "GAME_OVER"
	state.players[1].alive = false
	state.winnerIds = ["p1", "p3"]
	world.show_state(state)
	tick(20)
	if cast.p1.body.scale.x <= .73 or cast.p1.body.scale.x >= 1.0:
		return fail("Missing spirit transition")
	tick(90)
	if cast.p1.limbs[3].rotation.z < 1.5 or cast.p0.limbs[3].rotation.z > .2:
		return fail("Victory animation does not match the result")
	if not check_fire(state):
		return
	print(
		"Verified gestures, pause, replay, whisper privacy, reduced motion, all routes, trial return and winners"
	)
	quit()


func check_fire(state):
	state.phase = "LOBBY"
	state.rev += 1
	world.show_state(state)
	var routes = world.land.routes
	var small = world.campfire.scale
	var connected = routes.connected
	var walker = world.actors.p0
	walker.node.position = Vector3.BACK * routes.hearth
	world.route("p0", Vector3.FORWARD * 5)
	for i in range(6, 16):
		state.players.append({"id": "p%d" % i, "name": str(i), "skin": i % 12, "alive": true})
		world.show_state(state)
		if walker.node.position.length() < routes.hearth - .01:
			return fail("A growing fire overlapped a walker")
	if world.campfire.scale.x < small.x * 1.4 or not routes.grid.is_point_solid(Vector2i(0, 3)):
		return fail("Full table has a small fire or stale navigation")
	for i in 240:
		tick(1)
		if walker.node.position.length() < routes.hearth - .13:
			return fail("Walker clipped the full-table fire")
	if walker.node.position.distance_to(Vector3.FORWARD * 5) > .1:
		return fail("Walker lost the route after the fire grew")
	for actor in world.actors.values():
		if actor.home.length() < routes.hearth + 1.0:
			return fail("A seat is too close to the fire")
	world.walk_to(Vector3.ZERO)
	tick(100)
	if absf(walker.node.position.length() - routes.hearth) > .1:
		return fail("Tapping the fire should stop at its edge")
	world.reduced = true
	tick(1)
	var still = world.flames.back().transform
	tick(30)
	if not still.is_equal_approx(world.flames.back().transform) or world.embers.visible:
		return fail("Reduced motion did not stop the campfire")
	state.players.resize(6)
	world.show_state(state)
	if (
		not world.campfire.scale.is_equal_approx(small)
		or routes.connected != connected
		or routes.grid.is_point_solid(Vector2i(0, 3))
	):
		return fail("Shrinking the table did not restore the walking area")
	print("Verified campfire sizing, walking clearance and reduced motion from 6 to 16 seats")
	return true


func fail(message):
	push_error(message)
	quit(1)
	return false
