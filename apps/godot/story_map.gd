extends "res://travel_chart.gd"

const Paper = Color("ffedbd")
const Sepia = Color("4b2c23")
const Rust = Color("994728")
const Green = Color("195853")
var game
var stories
var pages = {}
var book
var background
var casing
var heading
var counter
var score
var back
var bar
var journal_button


func open(owner_game):
	game = owner_game
	stories = game.catalog.chapters
	for i in stories.size():
		pages[int(stories[i].village)] = i
	background = game.overlay("091929ff")
	background.name = "StoryBook"
	heading = game.text(background, "Firelight Journal", 38, game.CREAM, true)
	Hearth.fit(heading, 38, 570)
	heading.position = Vector2(39, 26)
	counter = game.text(
		background, game.t("%02d / %02d stages") % [game.profile.chapter, stories.size()], 19, game.MINT
	)
	counter.position = Vector2(620, 47)
	score = game.text(
		background, "%d / %d" % [game.Progress.total(game.profile), stories.size() * 3], 21, GOLD, true
	)
	score.position = Vector2(833, 43)
	score.draw.connect(func(): star(score, Vector2(-21, 17), 13, true))
	back = Hearth.button(game.button(background, "Back", game.home, false, 67), false, 22, "prev", 28)
	back.size = Vector2(195, 67)
	back.position = Vector2(1209, 26)
	casing = game.panel(background, 20, 110, 947, 650, 12).get_parent()
	background.add_child(self)
	super.build(game)
	name = "StoryRoad"
	picked.connect(func(id): turn(pages[id]))
	bar = game.row(background, 7)
	bar.position = Vector2(28, 790)
	for option in [["minus", .76, "Zoom out"], ["plus", 1.32, "Zoom in"], ["aim", 0.0, "Reset zoom"]]:
		var b = Hearth.button(
			game.button(bar, "", scale_chart.bind(option[1]), false, 64), false, 0, option[0], 28
		)
		b.custom_minimum_size.x = 74
		b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.tooltip_text = game.t(option[2])
		b.accessibility_name = b.tooltip_text
	for entry in [["Complete", Color("80e4b8")], ["Current", GOLD], ["Locked", Color("a7b3be")]]:
		var key = game.text(bar, entry[0], 17, entry[1])
		key.custom_minimum_size.x = 155
		key.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	journal_button = Hearth.button(
		game.button(background, "By the fire", open_journal, false, 67), false, 0, "fire", 29
	)
	journal_button.name = "OpenJournal"
	journal_button.size = Vector2(245, 67)
	Hearth.lettering(journal_button, 20, true, 158)
	game.root.item_rect_changed.connect(layout)
	layout()
	turn(game.story_page)


func open_journal():
	var last = maxi(0, int(game.profile.chapter / 5) - 1)
	game.firelight_journal.open(game, mini(last, int(game.story_page / 5)))


func layout():
	var extra = game.hud_margin
	var space = Vector2(907 + extra.x * 2, 620 + extra.y * 2)
	size = Globe.SIZE * minf(space.x / Globe.SIZE.x, space.y / Globe.SIZE.y)
	position = Vector2(494, 439) - size * .5
	casing.position = position - Vector2(16, 16)
	casing.size = size + Vector2(32, 32)
	if book:
		book.position.x = 976 + extra.x
	heading.position = Vector2(39, 26) - extra
	counter.position = Vector2(620, 47) - extra
	score.position = Vector2(833, 43) - extra
	journal_button.position = Vector2(947, 26) + Vector2(extra.x, -extra.y)
	back.position = Vector2(1209, 26) + Vector2(extra.x, -extra.y)
	bar.position = Vector2(28, 790) + Vector2(-extra.x, extra.y)
	shift(Vector2.ZERO)


func scale_chart(factor):
	zoom_at(zoom * factor, size * .5)


func _unhandled_key_input(event):
	if event.pressed and not event.echo:
		if event.keycode in [KEY_LEFT, KEY_RIGHT]:
			turn(
				clampi(game.story_page + (-1 if event.keycode == KEY_LEFT else 1), 0, stories.size() - 1)
			)
			get_viewport().set_input_as_handled()


func star(node, p, r, filled):
	var vertices = PackedVector2Array()
	for j in 10:
		vertices.append(p + Vector2.from_angle(j * PI / 5 - PI / 2) * r * (.49 if j % 2 else 1))
	node.draw_colored_polygon(vertices, Color("ffcb4d") if filled else Color("74808a"))
	vertices.append(vertices[0])
	node.draw_polyline(vertices, Color("62381f") if filled else Color("263447"), 1.25, true)


func _draw():
	draw_texture_rect(Globe.CHART, Rect2(offset, size * zoom), false)
	scenery()
	draw_rect(Rect2(Vector2.ZERO, size), Color("0a18262c"))
	for i in range(1, stories.size()):
		var a = point(int(stories[i - 1].village))
		var b = point(int(stories[i].village))
		var reached = i <= game.profile.chapter
		draw_line(a, b, Color("342332c0"), 7, true)
		draw_dashed_line(a, b, GOLD if reached else Color("f6e6bc"), 3.5, 7, true, true)
	for id in maps.size():
		if id != selected:
			pin_stage(id)
	pin_stage(selected)


func pin_stage(id):
	var i = pages[id]
	var p = point(id)
	var active = id == selected or id == hot
	var cleared = i < game.profile.chapter
	var locked = i > game.profile.chapter or (i >= game.catalog.guestStages and not game.cloud.token)
	var tint = Color("86e6be") if cleared else Color("b8c0c2") if locked else GOLD
	if active:
		draw_circle(p, 29, Color("ffaf4166"), true, -1, true)
		draw_arc(p, 26, 0, TAU, 48, Color("fff2a8"), 3, true)
	draw_circle(p, 21, INK, true, -1, true)
	draw_circle(p, 19, tint, true, -1, true)
	draw_circle(
		p,
		16.5,
		Color("17524b") if cleared else Color("384254") if locked else Color("9b4024"),
		true,
		-1,
		true
	)
	draw_string(
		Hearth.FACE,
		p + Vector2(-18, 7),
		"%02d" % (i + 1),
		HORIZONTAL_ALIGNMENT_CENTER,
		36,
		19,
		Color.WHITE
	)
	if locked and not cleared:
		var lock = p + Vector2(15, -15)
		draw_circle(lock, 10, INK, true, -1, true)
		draw_arc(lock, 4, PI, TAU, 12, tint, 2, true)
		draw_rect(Rect2(lock - Vector2(5, 0), Vector2(10, 6)), tint)
	else:
		for j in 3:
			star(
				self,
				p + Vector2((j - 1) * 16, -20 - abs(j % 2) * 4),
				9,
				cleared and j < game.profile.stars[i]
			)
	var box = label_rect(id)
	draw_style_box(plaque, box.grow(1))
	var fs = 18
	while (
		fs > 12
		and Hearth.FACE.get_string_size(names[id], HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x > box.size.x - 12
	):
		fs -= 1
	draw_string(
		Hearth.FACE,
		box.position + Vector2(0, 18),
		names[id],
		HORIZONTAL_ALIGNMENT_CENTER,
		box.size.x,
		fs,
		GOLD if active else Paper
	)


func page_art():
	var w = book.size.x
	var h = book.size.y
	book.draw_rect(Rect2(5, 6, w - 10, h - 10), Color("703926"))
	book.draw_rect(Rect2(12, 11, w - 25, h - 23), Color("ca9356"))
	book.draw_rect(Rect2(16, 12, w - 31, h - 30), Paper)
	book.draw_rect(Rect2(29, 25, w - 57, h - 56), Color("c99554"), false, 1.5)
	for j in 7:
		var at = 66 + j * (h - 136) / 6
		book.draw_circle(Vector2(26, at), 6, Sepia, true, -1, true)
		book.draw_line(Vector2(2, at), Vector2(27, at), Color("dfaf60"), 5, true)
	book.draw_colored_polygon(
		[
			Vector2(w - 74, 4),
			Vector2(w - 45, 4),
			Vector2(w - 45, 81),
			Vector2(w - 60, 69),
			Vector2(w - 74, 81)
		],
		Color("a74532")
	)


func turn(index):
	game.story_page = index
	var stage = stories[index]
	selected = int(stage.village)
	if not Rect2(Vector2.ZERO, size).grow(-50).has_point(point(selected)):
		shift(size * .5 - point(selected))
	queue_redraw()
	if book:
		background.remove_child(book)
		book.queue_free()
	book = Control.new()
	book.name = "JournalPage"
	background.add_child(book)
	book.position = Vector2(976 + game.hud_margin.x, 104)
	book.size = Vector2(449, 774)
	book.draw.connect(page_art)
	var container = game.column(book, 8)
	container.position = Vector2(45, 39)
	container.size = Vector2(362, 688)
	var header = game.text(
		container, game.t("Stage %d") % (index + 1) + "   /   " + names[selected], 17, Rust, true
	)
	Hearth.lettering(header, 17, false, 296)
	var act = int(index / 5)
	Hearth.lettering(game.text(container, game.Firelight.ACTS[act], 17, Green, true), 17, false, 352)
	var title = game.text(container, stage.title, 27, Sepia, true)
	Hearth.lettering(title, 27, false, 360)
	var completed = index < game.profile.chapter
	var count = int(game.profile.stars[index]) if completed else 0
	var stars = Control.new()
	container.add_child(stars)
	stars.custom_minimum_size.y = 36
	stars.draw.connect(
		func():
			for j in 3:
				star(stars, Vector2(19 + j * 40, 18), 17, j < count)
	)
	var body = game.scroll(container)
	var needs_login = index >= game.catalog.guestStages and game.cloud.token.is_empty()
	var available = index <= game.profile.chapter
	if available and not needs_login:
		if index == 0:
			game.text(body, game.Firelight.OPENING, 16, Rust, true, true)
		game.text(body, stage.story, 17, Sepia, false, true)
		if completed:
			var label = "Wolf memory" if stage.role == "ALPHA_WEREWOLF" else "Entry written"
			game.text(body, label, 16, Green, true)
			game.text(body, stage.ending, 17, Green, false, true)
		var difficulty = game.t(["Casual", "Clever", "Ruthless"][int(stage.difficulty)])
		var role_name = game.t(stage.role.capitalize())
		game.text(
			body,
			(
				role_name
				+ "   ·   "
				+ (game.t("   %d seats   ") % stage.seats).strip_edges()
				+ "   ·   "
				+ difficulty
			),
			16,
			Rust,
			true,
			true
		)
		game.text(body, "Win to earn stars", 16, Green, true)
		for goal in ["Win the match", "Survive the victory", stage.bonus]:
			game.text(body, "•  " + game.t(goal), 16, Sepia, false, true)
		if stage.explore:
			game.text(body, "This stage includes landmark searches.", 15, Green, false, true)
		var roster = stage.get("roles", [])
		if stage.deck != "custom":
			for deck in game.catalog.decks:
				if deck.id == stage.deck:
					roster = deck.roles[int(stage.seats)]
					break
		var unique = []
		for id in roster:
			if id not in unique:
				unique.append(id)
		game.text(body, "Roles in play", 16, Green, true)
		game.text(
			body, ", ".join(unique.map(func(id): return game.t(id.capitalize()))), 15, Sepia, false, true
		)
	else:
		game.text(body, "Locked", 24, Rust, true)
		if not available:
			game.text(body, game.t("Win stage %d to continue.") % index, 18, Sepia, false, true)
		if needs_login:
			game.text(body, "Guests can play stages 1–10.", 17, Sepia, false, true)
			game.text(body, "The story continues after sign-in.", 17, Sepia, false, true)
	var arrows = game.row(container, 7)
	for delta in [-1, 1]:
		var arrow = Hearth.button(
			game.button(arrows, "", turn.bind(index + delta), false, 54),
			false,
			0,
			"prev" if delta < 0 else "next",
			26
		)
		arrow.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		arrow.disabled = index + delta < 0 or index + delta >= stories.size()
		arrow.accessibility_name = game.t("Previous stage" if delta < 0 else "Next stage")
	var action = game.cloud.enter.bind("story") if needs_login else game.start_chapter.bind(index)
	var caption = (
		"Sign in"
		if needs_login
		else ("Replay stage" if completed else "Play stage") if available else "Locked"
	)
	var play = Hearth.button(game.button(container, caption, action, true, 67), true, 22, "book", 30)
	play.name = "PlayStage"
	play.disabled = not available and not needs_login
