extends RefCounted

# Presentation only. Every cue comes from a public line already in the log.
signal changed(line)
const MOUTH_SIZE = Vector3(.104, .029, .023)
var current = {}
var pending = []
var elapsed = 0.0
var duration = 0.0
var delay = 0.0
var latest = 0
var room = ""
var replaying = false


func collect(state, new_phase):
	var key = str(state.get("code", ""), "/", state.get("match", 0))
	var joined = room != key
	if joined or new_phase:
		room = key
		if joined:
			latest = 0
		clear()
		# Let the dawn banner fade before the first villager speaks.
		delay = 1.85 if state.phase == "DAY_DISCUSSION" else 0.0
	for line in state.get("lines", []):
		var seq = int(line.get("seq", 0))
		if seq <= latest or line.kind == "whisper":
			continue
		latest = seq
		if joined or state.phase != "DAY_DISCUSSION" or line.round != state.round or line.kind == "vote":
			continue
		# A question and its reply take precedence over the opening speeches.
		if line.speaker == state.me:
			clear()
		pending.append(line)
		if pending.size() > 12:
			pending.pop_front()


func clear():
	pending.clear()
	delay = 0.0
	replaying = false
	if not current.is_empty():
		current = {}
		changed.emit(current)


func replay(line):
	if line.kind == "whisper" or not line.has("seq"):
		return
	clear()
	replaying = true
	pending.append(line)


func advance(delta):
	if delay > 0:
		delay -= delta
		return
	elapsed += delta
	if not current.is_empty() and elapsed < duration:
		return
	if not pending.is_empty():
		if not current.is_empty():
			replaying = false
		current = pending.pop_front()
		duration = 3.6 if replaying else (1.45 if pending.size() >= 3 else 2.35)
		elapsed = 0.0
		changed.emit(current)
	elif not current.is_empty():
		clear()


# Solve the two-link leg in the travel plane. During stance the boot moves back
# exactly as far as its parent moves forward. During swing the toe clears the ground.
func legs(a, pace):
	for i in range(2):
		var q = fposmod(a.step / TAU + i * .5, 1.0) * 2.0
		var lift = sin((q - 1.0) * PI) if q > 1.0 else 0.0
		var reach = .32 - .64 * q if q <= 1.0 else lerpf(-.32, .32, smoothstep(1, 2, q))
		var forward = reach * pace
		var down = .67 + a.body.position.y - .195 - lift * .186 * pace
		var flex = acos(clampf(Vector2(forward, down).length() / .58, 0.0, 1.0))
		var hip = -atan2(forward, down) - flex
		a.limbs[i * 2].rotation.x = hip
		a.knees[i].rotation.x = 2 * flex
		a.boots[i].rotation.x = -hip - 2 * flex + lift * .24 * pace


func expression(a, clock, talking, quiet):
	var phase = fposmod(clock + a.time, 3.7 + .14 * a.time)
	var blink = 1.0 if quiet else 1.0 - .92 * smoothstep(0, .075, .075 - absf(phase - .075))
	for eye in a.eyes:
		eye.scale.y = blink
	var speech = 0.0 if quiet else talking * (.55 + .45 * sin(clock * 23.0 + a.time))
	a.mouth.scale = MOUTH_SIZE * Vector3(1.0 - speech * .2, 1.0 + speech * 2.8, 1)


func pose(a, id, actors, moving, clock, delta, reduced, game_over):
	var speaking = current.get("speaker") == id
	var listening = current.get("target") == id and not speaking
	var focus = current.get("target") if speaking else current.get("speaker")
	var pos = a.node.position
	var yaw = clampf(-pos.x * .19, -1, 1)
	var look = 0.0
	var bend = 0.0
	var nod = 0.0
	var gesture = 0.0
	var side = 1.0
	var activity = 0.0
	var wave = 0.0 if reduced else sin(clock * 2.4 + a.time)
	var pace = 0.0 if reduced or not a.alive else a.pace
	var stride = cos(a.step) * pace
	var twist = 0.0
	var open_arms = false
	var accusing = false
	var reply = 0.0
	a.attention = 0.0 if reduced else maxf(0.0, a.attention - delta)
	var greeting = a.attention > 0 and actors.has(a.partner) and not speaking and not listening
	if not reduced and (greeting or not current.is_empty()) and not moving:
		if greeting:
			focus = a.partner
			activity = smoothstep(0, .22, 1.15 - a.attention) * smoothstep(0, .3, a.attention)
		else:
			activity = smoothstep(0, .24, elapsed) * smoothstep(0, .28, duration - elapsed)
		if actors.has(focus):
			var offset = actors[focus].node.position - pos
			var turn = wrapf(atan2(offset.x, offset.z) - yaw, -PI, PI)
			side = -1.0 if turn < 0 else 1.0
			var amount = .81 if speaking or greeting else (.69 if listening else .2)
			yaw += turn * amount * activity
			look = clampf(turn * (1.0 - amount), -.52, .52) * activity
		if greeting:
			nod = .25 * sin((1.15 - a.attention) * 7.4) * activity
			gesture = activity * .68
			reply = activity * sin(a.attention * 17) * .35
		elif speaking:
			accusing = current.kind in ["accuse", "expose", "challenge", "vote"]
			open_arms = current.kind in ["ask", "why", "defend", "clear", "deny"]
			var stress = sin(elapsed * 8.0)
			gesture = activity * (1.0 if accusing else .64 + .16 * stress)
			bend = activity * (.18 if accusing else .07 + .04 * stress)
			twist = -.16 * gesture * side
			nod = sin(elapsed * 11) * .13 * activity
		elif listening:
			var defensive = current.kind in ["accuse", "expose", "challenge"]
			bend = (-.16 if defensive else .07) * activity
			if defensive:
				look += .21 * sin(elapsed * 12) * activity
				gesture = .45 * activity
				open_arms = true
			else:
				nod = .22 * sin(elapsed * 8) * activity
	if not moving:
		a.body.rotation.y = yaw if reduced else lerp_angle(a.body.rotation.y, yaw, 1.0 - exp(-delta * 9))
	var run = pace * clampf(a.speed / 4.55, 0, 1)
	var idle = (1 - pace) * (1 - activity) if not reduced else 0.0
	var sway = sin(a.time + clock * 1.15) * idle
	a.body.position.y = lerpf(.05, .054 - .075 * absf(cos(a.step)), pace) if a.alive else .68 + wave * .16
	a.body.position.x = .036 * sway + .045 * stride
	if a.rise > 0:
		a.rise = 0.0 if reduced else maxf(0.0, a.rise - delta)
		var lift = smoothstep(0, .95, a.rise)
		a.body.position.y = lerpf(a.body.position.y, .03, lift)
		a.body.scale = Vector3.ONE * lerpf(.73, 1.0, lift)
		nod += .42 * sin(lift * PI)
	if game_over and not a.winner and not reduced and not moving:
		bend = .12
		nod += .25
	a.chest.position.y = .72 + .019 * wave * (1.0 - pace)
	a.chest.rotation = Vector3(
		bend + .17 * run,
		twist - .175 * stride + .075 * sway,
		.04 * sway - .065 * stride - .13 * a.steer * run
	)
	a.head.rotation = Vector3(
		nod + wave * .045 - .10 * run,
		look + .16 * sway + a.steer * .25 * pace,
		-.09 * side * gesture - .053 * sway
	)
	if a.alive:
		legs(a, pace)
	else:
		for j in range(2):
			a.limbs[2 * j].rotation.x = .22 + wave * .13 if not reduced else 0
			a.knees[j].rotation.x = .25 if not reduced else 0
			a.boots[j].rotation.x = 0
	for i in range(2):
		var arm = a.limbs[2 * i + 1]
		var elbow = a.elbows[i]
		var direction = -1.0 if i == 0 else 1.0
		var swing = -direction * stride * .79
		arm.rotation = Vector3(swing + .095 * wave * idle, 0, direction * (.12 + .11 * pace + .05 * wave))
		elbow.rotation = Vector3(-.14 - .50 * run - .18 * maxf(0, swing), 0, 0)
		if gesture > 0 and (direction == side or open_arms):
			arm.rotation.x = lerpf(swing, -1.62 if accusing else -1.27, gesture)
			arm.rotation.z += direction * (.64 if open_arms else .18) * gesture
			elbow.rotation.x = lerpf(-.24, -.07 if accusing else -1.01, gesture)
			elbow.rotation.z = direction * reply
		elif a.winner and not reduced and not moving and current.is_empty():
			arm.rotation.z = direction * (2.26 + .25 * wave)
			elbow.rotation.z = direction * .42 * sin(clock * 7.0)
	expression(a, clock, activity if speaking else (1.0 if a.speaking else 0.0), reduced or not a.alive)
	a.cue.visible = speaking or listening
	if a.cue.visible:
		a.cue.material_override = null if speaking else a.listener_material
		var scale = 1.0 if reduced else .95 + .065 * sin(elapsed * 5)
		a.cue.scale = Vector3(1.91, .021, 1.61) * scale
	a.label.modulate = Color("ffed9e") if speaking else (Color("84ffe0") if listening else a.tint)
