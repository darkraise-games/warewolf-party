extends RefCounted

# The square stays clear for direct walking. Buildings and tall trees sit
# beyond the paths so that the elevated camera can see every destination.
var sails


func build(w):
	for side in [-1, 1]:
		# Timber houses along the outer lane, with a gap for the forest road.
		w.cabin(Vector3(14.1 * side, 0, 1.25), -1.19 * side, "88506a" if side < 0 else "685a92")
		w.cabin(Vector3(15.3 * side, 0, -7), -.55 * side, "576b82")
		w.cabin(Vector3(6.1 * side, 0, -17), -.33 * side, "974e43")
		w.cabin(Vector3(18.5 * side, 0, 7.25), -.7 * side, "96654f")
		for i in range(4):
			w.pine(Vector3(side * (11.8 + i * .8), 0, 6.9 + i * 1.72), .78 + i * .12)
		w.lamp(Vector3(side * 10.72, 0, -3.7), 1.65)
		w.lamp(Vector3(side * 3.0, 0, 8.35), 1.15)
		# Branches of the main road to the inn, chapel, mill and side doors.
		path(w, Vector3(4.7 * side, 0, -4.6), Vector3(7.1 * side, 0, -9.4), 2.45)
		path(w, Vector3(7.4 * side, 0, 0), Vector3(12.8 * side, 0, 1.85), 2.68)
		for i in range(9):
			var shrub = Vector3(side * (3.9 + .81 * i), .12, 8.98 + .31 * sin(i))
			w.shape(w, "ball", shrub, Vector3(1.45, .93, 1.1), ["3c6546", "53744b", "456043"][i % 3])
			for j in range(3):
				w.shape(
					w,
					"ball",
					shrub + Vector3(.27 * (j - 1), .47, .2 * cos(i + j)),
					Vector3.ONE * .165,
					["f8c56a", "ed9192", "fbd9b1"][i % 3]
				)
	path(w, Vector3(0, 0, -5.8), Vector3(0, 0, -9.3), 2.55)
	path(w, Vector3(0, 0, 6.2), Vector3(0, 0, 23.7), 3.65)
	# A shingled gatehouse well near the western lane.
	var well = w.group(w, Vector3(-10.9, 0, 4.95))
	for i in range(12):
		var a = TAU * i / 12
		w.box(well, Vector3(cos(a), .44, sin(a)), Vector3(.4, .86, .54), ["967a68", "b18f72", "846d65"][i % 3]).rotation.y = -a
	w.shape(well, "disk", Vector3(0, .59, 0), Vector3(1.88, .12, 1.88), "274967")
	for side in [-1, 1]:
		w.box(well, Vector3(side, 1.34, 0), Vector3(.18, 2.7, .22), "613b2c")
		w.box(well, Vector3(side * .71, 2.62, 0), Vector3(1.85, .22, 2.39), "b35139").rotation.z = (
			side * -.53
		)
	# The mill's sails rotate as one assembly, clear of the roof overhang.
	var mill = w.buildings[2]
	sails = w.group(mill, Vector3(0, 3.98, 2.87))
	w.shape(sails, "ball", Vector3(0, 0, .17), Vector3(.75, .75, .51), "d4964d")
	for i in 4:
		var arm = w.group(sails, Vector3.ZERO)
		arm.rotation.z = PI * .5 * i
		w.box(arm, Vector3(0, 1.55, 0), Vector3(.16, 3.1, .17), "512e28")
		w.box(arm, Vector3(.31, 1.95, 0), Vector3(.53, 2.06, .09), "efd4a1")
		for j in 4:
			w.box(arm, Vector3(.34, 1 + j * .63, .08), Vector3(.66, .075, .08), "92553b")
	# An inn sign and striped awning above the entrance.
	var inn = w.buildings[0]
	for i in range(9):
		var dye = "ca5140" if i % 2 == 0 else "ffdfa0"
		w.box(inn, Vector3((i - 4) * .465, 2.71, 2.61), Vector3(.465, .15, 1.25), dye).rotation.x = .31
		w.box(inn, Vector3((i - 4) * .465, 2.4, 3.19), Vector3(.465, .26, .12), dye)
	w.shape(inn, "disk", Vector3(0, 3.89, 2.01), Vector3(1.45, .12, 1.45), "6a3427").rotation.x = PI / 2
	w.shape(inn, "disk", Vector3(0, 3.89, 2.1), Vector3(1.12, .13, 1.12), "ffb958", true).rotation.x = (
		PI / 2
	)


func path(w, start, end, width):
	var middle = (start + end) * .5
	var length = start.distance_to(end)
	var lane = w.group(w, middle)
	lane.rotation.y = atan2(end.x - start.x, end.z - start.z)
	w.shape(lane, "disk", Vector3(0, -.012, 0), Vector3(width, .07, length + 1.7), "a47d5c")
	for i in range(ceili(length * 2.3)):
		w.shape(lane, "log", Vector3(sin(i * 2.31) * width * .28, .03, i * .43 - length * .5), Vector3(.42, .016, .27), ["c19c76", "97705d", "cda47a"][i % 3]).rotation.y = i
