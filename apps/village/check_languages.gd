extends SceneTree

var game
var failed = false


func _initialize():
	run.call_deferred()


func check(ok, why):
	if not ok:
		failed = true
		push_error(why)


func screen(label):
	await process_frame
	await process_frame
	if DisplayServer.get_name() != "headless":
		await create_timer(.45).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://exports/" + label + ".png")
	for box in game.stage.get_children():
		if box is PanelContainer:
			check(
				box.get_global_rect().position.x >= -1 and box.get_global_rect().position.y >= -1
				and box.get_global_rect().end.x <= root.get_visible_rect().size.x + 1
				and box.get_global_rect().end.y <= root.get_visible_rect().size.y + 1,
				label + " overflow " + str(box.get_rect())
			)


func run():
	game = preload("res://village.tscn").instantiate()
	root.add_child(game)
	var deadline = Time.get_ticks_msec() + 12000
	while game.catalog.is_empty() and Time.get_ticks_msec() < deadline:
		await process_frame
	if game.catalog.is_empty():
		push_error("No game catalog")
		quit(1)
		return
	var face = preload("res://hearth/HollowCarved.ttf")
	for glyph in "ĐÊM HỘI đêm hội Tiếng Việt ¿ESPAÑOL? ñáëü¡":
		check(face.has_char(glyph.unicode_at(0)), "Missing character " + glyph)
	check(face.get_string_size("11:11") == face.get_string_size("00:00"), "Timer digits change width")
	var language = game.language
	language.preferences = "user://test-language-%d.cfg" % OS.get_process_id()
	var original = JSON.stringify(game.catalog)
	for id in ["vi", "es", "en"]:
		var picker = game.stage.find_child("Language", true, false)
		check(picker.get_theme_font_size("font_size") >= 22, "Language picker text too small")
		var index = language.LANGUAGES.keys().find(id)
		picker.select(index)
		picker.item_selected.emit(index)
		await screen(id + "-home")
		check(language.code == id, "Language switch failed")
		var saved = ConfigFile.new()
		check(
			saved.load(language.preferences) == OK and saved.get_value("game", "language") == id,
			"Language not saved"
		)
		check(
			game.stage.find_children("*", "Button", true, false).any(
				func(b): return b.text == game.t("Play")
			),
			"Old menu language"
		)
		var map = game.stage.get_node("VillageMap")
		var title = ProjectSettings.get_setting("application/config/name")
		title = ProjectSettings.get_setting("application/config/name_localized").get(id, title)
		var lines = map.crest.get_children()
		check(lines.size() == 2, id + " expected a two-line title")
		check(lines[0].text + ": " + lines[1].text == title.to_upper(), id + " incorrect title")
		for line in lines:
			var width = line.get_theme_font("font").get_string_size(
				line.text, HORIZONTAL_ALIGNMENT_LEFT, -1, line.get_theme_font_size("font_size")
			).x
			check(width <= line.size.x and absf(line.get_rect().get_center().x - map.crest.size.x / 2) < 1,
				id + " title line overflows its frame")
		for tag in map.tags:
			var px = tag.get_theme_font_size("font_size")
			var width = tag.get_theme_font("font").get_string_size(
				tag.text, HORIZONTAL_ALIGNMENT_LEFT, -1, px
			).x
			var room = tag.size.x - tag.get_theme_stylebox("normal").get_minimum_size().x
			room -= tag.get_theme_constant("icon_max_width") + tag.get_theme_constant("h_separation")
			check(width <= room + 1, id + " map label overlaps its icon: " + tag.text)
		check(original == JSON.stringify(game.catalog), "Catalog changed during language switch")
		# The signed-in player is tied with the first entry on a different page.
		var leaders = []
		for i in 50:
			leaders.append({"rank": 1, "name": "LongUsernameForTests", "rating": 1030, "wins": 1, "played": 1})
		game.cloud.token = "test"
		game.social.receive_board({
			"leaders": leaders, "page": 2, "pages": 40,
			"personal": {"rank": 1, "name": "Aster", "rating": 1030, "wins": 1, "played": 1}
		})
		await screen(id + "-ranked")
		var labels = game.stage.find_children("*", "Label", true, false).map(func(l): return l.text)
		check(labels.has(game.t("Your rank  #%d") % 1), "Missing personal standing")
		check(labels.has(game.t("Page %d of %d") % [2, 40]), "Missing page controls")
		check(labels.count("#1   LongUsernameForTests") == 50, "Tie was split into different ranks")
		game.cloud.token = ""
		game.home()
		if id == "en":
			check(game.t("Play solo") == "Play solo", "English fallback failed")
			continue
		for role in game.catalog.roles:
			check(language.words.has(role.name) and game.t(role.info) != role.info, "Missing " + role.id)
		for deck in game.catalog.decks:
			check(language.words.has(deck.name), "Missing deck " + deck.name)
		for chapter in game.catalog.chapters:
			for key in ["title", "story", "bonus", "ending"]:
				check(language.words.has(chapter[key]), "Missing chapter " + key)
		for kind in ["chat", "whisper"]:
			check(language.line({"kind": kind, "text": "Play solo"}) == "Play solo", "Chat was translated")
		for example in [
			"Night 2  ·  investigation  ·  Hunter  ·  WEREWOLF",
			"I think Hunter is a wolf.",
			"R2 · Hunter · Wolves 1",
			"I suspect Hunter. Their story worries me.",
			"Hunter · I am the Seer."
		]:
			var translated = (
				language.line({"kind": "claim", "text": example})
				if "I am the Seer." in example
				else language.event(example)
			)
			check(
				translated != example and "Hunter" in translated and "WEREWOLF" not in translated,
				"Generated line failed " + example
			)
		check("{1}" in language.event("{1} received 3 votes."), "Name parsed as a parameter")
		var vote = language.line({"kind": "vote", "text": "Voted for Hunter"})
		check(vote != "Voted for Hunter" and "Hunter" in vote, "Vote translation changed a name")
		check(game.world.markers[0].text == game.t("Inn").to_upper(), "Landmark not translated")
		game.settings()
		await screen(id + "-traveler")
		game.chapters(0)
		await screen(id + "-story")
		game.configure(true)
		await screen(id + "-setup")
		game.home()
		await process_frame
	DirAccess.remove_absolute(language.preferences)
	language.select("unsupported")
	check(language.code == "en", "Unknown language fallback failed")
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print(
			"Verified menus, catalog, chat, landmarks and language settings in English, Vietnamese and Spanish"
		)
	quit(1 if failed else 0)
