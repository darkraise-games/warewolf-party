extends SceneTree

var game
var capture = false
var failed = false


func _initialize():
	run.call_deferred()


func check(ok, why):
	if not ok:
		failed = true
		push_error(why)


func screen(label, delay = .35):
	await process_frame
	await process_frame
	if capture:
		await create_timer(delay).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://exports/" + label + ".png")
	for box in game.stage.get_children():
		if box is PanelContainer:
			check(
				(
					box.get_global_rect().end.x <= root.get_visible_rect().size.x + 1
					and box.get_global_rect().end.y <= root.get_visible_rect().size.y + 1
				),
				"HUD overflow in " + label + " " + str(box.get_rect())
			)


func check_chat():
	var update = game.state.duplicate(true)
	update.done = false
	update.lines = []
	for i in 20:
		update.lines.append(
			{
				"seq": i + 1,
				"speaker": "p1",
				"target": "",
				"text": "A short message",
				"kind": "chat",
				"round": update.round
			}
		)
	game.accept(update)
	await screen("chat-compact")
	var small = game.hud.history_scroll.size.x
	var card = game.hud.history_scroll.get_child(0).get_child(0)
	check(card.size.y < 90, "One-line chat balloon is too tall")
	if not is_instance_valid(game.compose):
		check(false, "Missing discussion composer")
		return
	game.compose.text = "Testing"
	game.stage.find_child("EnlargeChat", true, false).pressed.emit()
	await screen("chat-large")
	check(
		game.stage.has_node("LargeChat") and game.hud.history_scroll.size.x >= small * 1.8,
		"Chat did not enlarge"
	)
	check(game.compose.text == "Testing", "Draft lost on enlarge")
	check(game.hud.history_scroll.scroll_vertical > 200, "Chat did not open at newest message")
	game.hud.history_scroll.scroll_vertical = 81
	game.compose.grab_focus()
	game.compose.caret_column = 3
	var next = update.duplicate(true)
	next.lines.append(
		{
			"seq": 21,
			"speaker": "p2",
			"target": "",
			"text": "A longer message. ".repeat(8),
			"kind": "chat",
			"round": update.round
		}
	)
	game.accept(next)
	await screen("chat-update")
	check(
		game.compose.has_focus() and game.compose.caret_column == 3 and game.compose.text == "Testing",
		"Incoming message interrupted typing"
	)
	check(game.hud.history_scroll.scroll_vertical == 81, "Incoming message moved chat history")
	game.stage.find_child("ShrinkChat", true, false).pressed.emit()
	await screen("chat-shrink")
	check(
		game.tab == "Council" and game.compose.text == "Testing",
		"Could not shrink chat with draft intact"
	)


func check_alignment():
	check(game.phase_clock.get_theme_font_size("font_size") >= 40, "Match clock text too small")
	var clock_y = game.phase_clock.get_global_rect().get_center().y
	for key in ["MatchSettings", "RoleBook", "MatchMenu"]:
		var disc = game.stage.find_child(key, true, false)
		var glyph = disc.get_child(0).get_child(0)
		check(absf(glyph.get_global_rect().get_center().y - clock_y) <= 2, key + " off clock row")
	var title = game.stage.find_child("CouncilDetails", true, false)
	var arrow = game.stage.find_child("FoldCouncil", true, false).get_child(0)
	for node in title.get_children():
		check(
			absf(node.get_global_rect().get_center().y - arrow.get_global_rect().get_center().y) <= 1,
			"Council header alignment"
		)
	var actions = game.stage.find_child("DiscussionActions", true, false)
	if not actions:
		return  # Spirits have no discussion actions.
	var turn = game.stage.find_child("NextTurn", true, false)
	for b in actions.get_children() + [turn]:
		# Both plaques have a ten-unit lower shadow outside the face.
		var center_y = b.get_global_rect().get_center().y - game.stage.global_position.y - 5
		check(absf(center_y - game.hud.ACTION_Y - game.hud_margin.y) <= 1, "Action off row " + b.text)
		var normal = b.get_theme_stylebox("normal")
		for state in ["hover", "pressed", "disabled"]:
			var style = b.get_theme_stylebox(state)
			check(
				(
					style.content_margin_top == normal.content_margin_top
					and style.content_margin_bottom == normal.content_margin_bottom
				),
				"Button jumps on " + state
			)
		var font = b.get_theme_font("font")
		var size = b.get_theme_font_size("font_size")
		check(
			absf(font.get_ascent(size) - font.get_descent(size) - .7 * size) <= 1.1,
			"Off-center capitals " + b.text
		)


func run():
	capture = DisplayServer.get_name() != "headless"
	if capture and "--review-hud" in OS.get_cmdline_user_args():
		root.borderless = true
		root.size = Vector2i(2560, 1440)
		await process_frame
	game = preload("res://village.tscn").instantiate()
	root.add_child(game)
	var deadline = Time.get_ticks_msec() + 12000
	while game.catalog.is_empty() and Time.get_ticks_msec() < deadline:
		await process_frame
	if game.catalog.is_empty():
		push_error("Native catalog not loaded")
		quit(1)
		return
	await screen("expanded-home", 1.6)
	for role in ["cartographer", "medium", "archivist", "bellkeeper"]:
		check(ResourceLoader.exists("res://art/" + role + ".png"), "Missing art " + role)
	if "--review-hud" in OS.get_cmdline_user_args():
		game.profile.quality = 2
		game.apply_quality()
	game.deck = "crossroads"
	game.seats = 16
	game.role = "CARTOGRAPHER"
	game.configure(true)
	await screen("expanded-setup")
	game.create(true)
	while game.state.is_empty():
		await process_frame
	game.command({"type": "start"})
	while game.state.phase == "LOBBY":
		await process_frame
	check(game.state.players.size() == 16 and game.state.role == "CARTOGRAPHER", "Wrong deal")
	await screen("expanded-reveal")
	game.reveal = false
	game.draw_match()
	await screen("expanded-night", 2.5)
	var original_label = game.state.actions[0].label
	for label in ["Hunt", "Protect", "Investigate", "Commune", "Vote", "Heal"]:
		game.state.actions[0].label = label
		game.draw_match()
		var action = game.stage.find_children("*", "Button", true, false).filter(
			func(b): return b.text == game.language.event(label)
		)
		check(not action.is_empty() and action[0].icon != null, "Missing role action icon for " + label)
	game.state.actions[0].label = original_label
	game.draw_match()
	for id in ["p1", "p14"]:
		var label = game.person(id).name
		var seats = game.stage.find_children("*", "Button", true, false).filter(
			func(b): return b.tooltip_text == label
		)
		if not seats:
			push_error("Missing target " + label)
			quit(1)
			return
		seats.front().pressed.emit()
		await process_frame
	check(game.target == ["p1", "p14"], "Selecting a pair failed")
	await screen("expanded-targets")
	var confirm = game.stage.find_children("*", "Button", true, false).filter(
		func(b): return b.text == game.t("Survey")
	)
	confirm.front().pressed.emit()
	while game.waiting:
		await process_frame
	check(game.last_error == "", "Survey rejected")
	while game.state.phase in ["NIGHT", "WITCH_ACTION", "HUNTER_SHOT"]:
		game.command({"type": "next"})
		while game.waiting:
			await process_frame
	await screen("expanded-day", 2.2)
	var before = game.state.rev
	game.stage.find_child("MatchSettings", true, false).pressed.emit()
	await screen("hud-settings")
	check(game.hud.options and not game.world.input_enabled, "Settings leaked input")
	check(game.stage.find_child("HudScale", true, false) != null, "Match scale missing")
	check(game.stage.find_child("MicrophoneMode", true, false).item_count == 2, "Missing mic modes")
	check(game.stage.find_child("RenderQuality", true, false).item_count == 4, "Match quality missing")
	game.stage.find_child("CloseOptions", true, false).pressed.emit()
	check(game.state.rev == before and not game.hud.options, "Settings lost the match")
	var previous_locale = game.language.code
	for locale in ["es", "vi", "en"]:
		game.language.select(locale)
		game.draw_match()
		await screen("hud-" + locale)
		check_alignment()
		var vote = game.stage.find_child("NextTurn", true, false)
		check(
			vote and vote.get_global_rect().end.x <= game.root.position.x + 1441,
			"Missing or clipped turn button"
		)
		game.stage.find_child("CouncilDetails", true, false).pressed.emit()
		await screen("hud-details-" + locale)
		game.stage.find_child("FoldCouncil", true, false).pressed.emit()
	game.language.select(previous_locale)
	game.draw_match()
	var clock = game.phase_clock
	check(is_instance_valid(clock) and clock.text.contains(":"), "Missing match clock")
	check(game.stage.find_child("CouncilDetails", true, false) != null, "Missing compact council")
	game.stage.find_child("MatchMenu", true, false).pressed.emit()
	await screen("hud-pause")
	check(game.world.paused and not game.world.input_enabled, "Solo pause allowed movement")
	game.stage.find_child("ResumeMatch", true, false).pressed.emit()
	check(not game.world.paused, "Could not resume")
	game.stage.find_child("RoleBook", true, false).pressed.emit()
	check(game.reveal, "Missing role book")
	game.reveal = false
	game.draw_match()
	game.stage.find_child("CouncilDetails", true, false).pressed.emit()
	check(game.hud.expanded, "Full council was not reachable")
	game.stage.find_child("FoldCouncil", true, false).pressed.emit()
	check(not game.hud.expanded, "Could not return to compact council")
	var secondary = game.stage.find_child("SecondaryActions", true, false)
	if secondary:
		secondary.pressed.emit()
		await screen("expanded-more")
		check(game.more_actions, "Secondary actions were not reachable")
		game.stage.find_child("SecondaryActions", true, false).pressed.emit()
	if is_instance_valid(game.compose):
		game.compose.text = "Testing"
	game.stage.find_child("FoldCouncil", true, false).pressed.emit()
	check(game.folded and game.world.wide_view, "Could not fold the council")
	var update = game.state.duplicate(true)
	var last = 0
	for line in update.lines:
		last = maxi(last, int(line.get("seq", 0)))
	update.lines.append(
		{
			"seq": last + 1,
			"speaker": "p1",
			"kind": "chat",
			"text": "Hello",
			"target": "",
			"round": update.round
		}
	)
	game.accept(update)
	game.accept(update.duplicate(true))
	check(game.unread == 1, "Duplicate council message counted")
	var private_update = game.state.duplicate(true)
	private_update.lines.append(
		{"kind": "whisper", "text": "Private", "speaker": "p1", "round": update.round}
	)
	game.accept(private_update)
	game.accept(private_update.duplicate(true))
	check(game.unread == 2, "Private unread count did not track visible messages")
	await screen("expanded-folded", .5)
	game.stage.find_child("ExpandCouncil", true, false).pressed.emit()
	check(not game.folded and game.unread == 0, "Could not reopen the council")
	if is_instance_valid(game.compose):
		check(game.compose.text == "Testing", "Draft lost on fold")
	await check_chat()
	game.tab = "Seats"
	game.draw_match()
	await screen("expanded-seats")
	game.leave()
	while not game.state.is_empty():
		await process_frame
	game.deck = "custom"
	game.configure(true)
	await screen("expanded-custom")
	game.home()
	game.lan.transport = ""
	game.pools = [
		{"deck": "classic", "title": "Classic", "seats": 6},
		{"deck": "quick", "title": "Quick Hunt", "seats": 3},
		{"deck": "twilight", "title": "Twilight", "seats": 8},
		{"deck": "crossroads", "title": "Crossroads", "seats": 16},
		{"deck": "ranked", "title": "Ranked Classic", "seats": 6}
	]
	game.find_match()
	await screen("expanded-queues")
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print("Verified 16 seats, new role art, paired selection, Survey, HUD and queue layouts")
	quit(1 if failed else 0)
