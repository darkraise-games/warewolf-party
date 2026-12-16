extends Control

# A small woodcut above the testimony. Each act moves the moon along the road.
const SKY = ["674566", "464478", "24477a", "422d5e", "671f40", "26203f"]
const HORIZON = ["ffad68", "e58272", "54cddd", "9785dc", "fa6150", "b94944"]
var act = 0
var ending = ""


func _draw():
	var dawn = ending == "dawn" or ending == "witness"
	var ash = ending == "ashes"
	var sky = Color("3e6591") if dawn else Color("434450") if ash else Color(SKY[act])
	var glow = Color("ffdc92") if dawn else Color("b8abb0") if ash else Color(HORIZON[act])
	var ink = Color("0b1929")
	var w = size.x
	var h = size.y
	for y in int(h):
		draw_line(Vector2(0, y), Vector2(w, y), sky.lerp(glow, pow(y / h, 1.35)), 1.1)
	for i in 49:
		var p = Vector2(fmod(i * 217.3 + sin(i * 6.48) * 97, w), fmod(i * i + 3, h * .47))
		draw_circle(p, 1.4 if i % 4 == 0 else .8, Color("fff4bd99"))
	var moon = Vector2(w * (.26 + .09 * act), h * (.38 if dawn else .32))
	var gold = Color("fff2ba") if dawn or act < 4 else Color("ff8565")
	for i in range(4, 0, -1):
		draw_circle(moon, h * (.18 + .04 * i), Color(gold, .09), true, -1, true)
	draw_circle(moon, h * .18, gold, true, -1, true)
	for j in 2:
		var ridge = PackedVector2Array([Vector2(0, h)])
		for i in 21:
			var altitude = .48 + .17 * j + .1 * sin(i * 1.56 + j + act) + .05 * cos(i * 4.7)
			ridge.append(Vector2(w * i / 20, h * altitude))
		ridge.append(Vector2(w, h))
		draw_colored_polygon(ridge, sky.lerp(ink, .3 + j * .35))
	for i in 36:
		var x = w * i / 35
		var peak = h * (.14 + .15 * absf(sin(i * 4.6)) + .44 * pow(absf(2 * i / 35.0 - 1), 3))
		pine(Vector2(x, h * .8), peak, sky.lerp(ink, .83))
	draw_rect(Rect2(0, h * .77, w, h * .23), ink)
	for i in 4:
		var x = w * [.22, .30, .68, .77][i]
		var y = h * (.64 + .035 * (i % 2))
		var half = h * .104
		draw_rect(Rect2(x - half, y, half * 2, h * .16), ink)
		draw_colored_polygon([Vector2(x - half * 1.35, y), Vector2(x, y - half), Vector2(x + half * 1.35, y)], ink)
		if dawn or (act < 5 and i != act):
			for side in [-1, 1]:
				draw_rect(Rect2(x + half * side * .43 - 3, y + 4, 6, 9), gold)
	for i in [0, 1, 2, 3]:
		for side in [-1, 1]:
			pine(Vector2(w * .5 + side * (w * .49 - 30 * i), h), h * (.96 - .135 * i), ink)
	var fire = Vector2(w * .5, h * .85)
	for i in range(6, 0, -1):
		draw_circle(fire, h * i * .052, Color(glow, .06))
	for i in 3:
		var p = fire + Vector2((i - 1) * 11, 0)
		var tip = h * (.26 if i == 1 else .13)
		draw_colored_polygon([p - Vector2(10, 5), p + Vector2(-3, -tip * .74), p + Vector2(3, -tip), p + Vector2(10, -7), p + Vector2(4, 1)], gold if i == 1 else glow)
	for i in 9:
		draw_circle(fire + Vector2(17 * sin(i * 8.6), -h * (.13 + .03 * i)), 1.6, gold)
	draw_rect(Rect2(Vector2.ONE, size - Vector2.ONE * 2), Color("cf985c"), false, 2)


func pine(base, height, ink):
	for i in 3:
		var width = height * (.14 + .035 * i)
		var p = base - Vector2(0, height * (.44 - .22 * i))
		draw_colored_polygon([p - Vector2(width, 0), p - Vector2(0, height * .56), p + Vector2(width, 0)], ink)
