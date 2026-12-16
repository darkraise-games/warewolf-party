extends RefCounted

# Stable IDs are also used in cloud saves and both room transports.
const OUTFITS = ["Traveler", "Snow parka", "Innkeeper", "Forest mantle", "Stargazer", "Festival coat"]
const EXTRAS = ["None", "Round glasses", "Laurel", "Earmuffs"]
const FIELDS = {"skin": 12, "look": 96, "outfit": 6, "accessory": 4}
const SLOTS = 3


static func valid_index(value, limit, low = 0):
	return (
		typeof(value) in [TYPE_INT, TYPE_FLOAT] and value >= low and value < limit and value == floor(value)
	)


static func valid_slots(slots):
	if not slots is Array or slots.size() > SLOTS:
		return false
	for item in slots:
		if item == null:
			continue
		if not item is Dictionary or item.size() != FIELDS.size():
			return false
		for key in FIELDS:
			if not valid_index(item.get(key), FIELDS[key], -1 if key == "look" else 0):
				return false
	return true


static func appearance(data):
	var result = {}
	for key in FIELDS:
		var low = -1 if key == "look" else 0
		var value = data.get(key, low)
		result[key] = int(value) if valid_index(value, FIELDS[key], low) else low
	return result


static func dress(w, body, elbows, outfit, cloth):
	var gold = "ffca69"
	var cream = "ffebc9"
	match outfit:
		1:
			# Thick winter hem, fur collar, cuffs and toggles.
			w.shape(body, "log", Vector3(0, .51, 0), Vector3(1.02, .15, .9), cream)
			w.shape(body, "ball", Vector3(0, 1.26, 0), Vector3(1.17, .36, 1.05), cream)
			for arm in elbows:
				w.shape(arm, "log", Vector3(0, -.16, 0), Vector3(.36, .12, .42), cream)
			for y in [.68, .95, 1.07]:
				w.box(body, Vector3(0, y, .41), Vector3(.22, .06, .07), "7a3f2a")
		2:
			w.box(body, Vector3(0, .69, .425), Vector3(.62, .57, .09), cream)
			w.box(body, Vector3(0, .66, .48), Vector3(.35, .20, .05), "b76e48")
			w.box(body, Vector3(0, 1.02, .38), Vector3(.45, .37, .075), cream)
			for side in [-1, 1]:
				w.box(body, Vector3(.2 * side, 1.16, .35), Vector3(.085, .27, .07), cream)
				w.shape(body, "ball", Vector3(.19 * side, 1.04, .42), Vector3.ONE * .08, gold)
			w.box(body, Vector3(0, .82, -.41), Vector3(.6, .14, .13), cream)
		3:
			w.shape(body, "coat", Vector3(0, 1.12, 0), Vector3(1.38, .45, 1.1), "265149")
			w.shape(body, "coat", Vector3(0, .91, 0), Vector3(1.4, .06, 1.13), gold)
			w.shape(body, "coat", Vector3(0, .85, -.33), Vector3(1.13, 1.05, .65), "23483e")
			w.box(body, Vector3(0, 1.13, .51), Vector3(.22, .22, .10), gold).rotation.z = PI / 4
			w.shape(body, "ball", Vector3(0, 1.13, .57), Vector3.ONE * .15, "50cba3")
		4:
			w.shape(body, "coat", Vector3(0, .72, 0), Vector3(1.17, 1.08, 1.04), "353363")
			w.shape(body, "log", Vector3(0, .23, 0), Vector3(1.19, .09, 1.05), gold)
			for side in [-1, 1]:
				w.box(body, Vector3(.12 * side, .74, .47), Vector3(.085, .94, .055), gold).rotation.z = (
					side * .13
				)
				w.shape(body, "ball", Vector3(.42 * side, 1.16, 0), Vector3(.45, .38, .5), cloth)
			for y in [.49, .75, 1.01]:
				w.box(body, Vector3(0, y, .5), Vector3(.11, .11, .06), cream).rotation.z = PI / 4
		5:
			w.shape(body, "log", Vector3(0, .79, 0), Vector3(1.01, .23, .91), "9c3148")
			w.box(body, Vector3(0, 1.015, .43), Vector3(.1, .52, .06), gold).rotation.z = -.86
			for side in [-1, 1]:
				w.shape(body, "ball", Vector3(.18 * side, 1.26, .46), Vector3(.35, .23, .2), "d03751").rotation.z = (
					side * .25
				)
				w.shape(body, "ball", Vector3(.42 * side, 1.13, 0), Vector3(.46, .27, .51), gold)
			w.shape(body, "ball", Vector3(0, 1.25, .52), Vector3.ONE * .17, gold)


static func adorn(w, head, accessory, cloth, style):
	match accessory:
		1:
			var bronze = "744331"
			for side in [-1, 1]:
				for i in range(10):
					var a = TAU * i / 10.0
					var pos = Vector3(.195 * side + .156 * cos(a), .035 + .156 * sin(a), .55)
					w.box(head, pos, Vector3(.105, .035, .033), bronze).rotation.z = a + PI / 2
				w.box(head, Vector3(.41 * side, .05, .43), Vector3(.04, .045, .32), bronze).rotation.y = (
					-side * .45
				)
			w.box(head, Vector3(0, .05, .55), Vector3(.09, .038, .034), bronze)
		2:
			for side in [-1, 1]:
				for i in range(5):
					var a = .11 + i * .32
					var pos = Vector3(
						.59 * side * sin(a), .26 + i * .006 if style == 2 else .27 + i * .052, .56 * cos(a)
					)
					var leaf = w.shape(
						head, "ball", pos, Vector3(.13, .26, .09), "ffc251" if i % 2 else "ffe399"
					)
					leaf.rotation = Vector3(0, side * a, -side * .83)
		3:
			for side in [-1, 1]:
				w.shape(head, "ball", Vector3(.58 * side, .06, .02), Vector3(.36, .49, .49), "ffebc9")
				w.shape(head, "ball", Vector3(.72 * side, .06, .02), Vector3(.15, .31, .33), cloth)
				var height = .20 if style == 2 else .47
				w.box(head, Vector3(.59 * side, .12 + height * .5, .02), Vector3(.09, height, .12), "613d4d").rotation.z = (
					.28 * side
				)
			if style != 2:
				w.shape(head, "ball", Vector3(0, .60, 0), Vector3(1.14, .18, .23), "613d4d")
