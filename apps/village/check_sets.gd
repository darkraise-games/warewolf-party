extends SceneTree

const Room = preload("res://nearby_room.gd")
const Balance = preload("res://set_balance.gd")
var game
var sets
var failed = false


func _initialize():
	run.call_deferred()
	create_timer(65).timeout.connect(
		func():
			push_error("Game set test timed out")
			quit(1)
	)


func check(value, message):
	if not value:
		push_error(message)
		failed = true


func node(id):
	return game.stage.find_child(id, true, false)


func screen(label):
	for i in 4:
		await process_frame
	for panel in game.stage.get_children():
		if panel is PanelContainer:
			check(
				root.get_visible_rect().grow(2).encloses(panel.get_global_rect()),
				label + " overflow " + str(panel.get_global_rect())
			)
	for scroller in game.stage.find_children("*", "ScrollContainer", true, false):
		if not scroller.get_child_count():
			continue
		check(scroller.get_child(0).size.x <= scroller.size.x + 1, label + " horizontal overflow")
	if "--capture-sets" in OS.get_cmdline_user_args():
		await create_timer(.2).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://../../.superpowers/sets-" + label + ".png")


func accounts():
	var cloud = game.cloud
	var id = "Set" + Crypto.new().generate_random_bytes(6).hex_encode()
	var email = id + "@example.invalid"
	var password = "Aa3" + Crypto.new().generate_random_bytes(16).hex_encode()
	var api = "http://127.0.0.1:19782"
	game.turn_seconds = 45
	game.explore = true
	game.difficulty = 2
	sets.begin(false)
	node("SetName").text_changed.emit("Đêm trăng")
	var copy = sets.cards.duplicate()
	node("SaveSet").pressed.emit()
	check(game.mode == "cloud", "Sign-in required for saving")
	await cloud.authenticate(api, email, password, id)
	if cloud.token.is_empty():
		check(false, cloud.status)
		return
	cloud.close()
	check(
		game.mode == "set_editor" and sets.cards == copy and node("SetName").text == "Đêm trăng",
		"Lost draft at sign-in"
	)
	await sets.save()
	check(game.mode == "setup" and cloud.remote.revision == 0, "Saving modified progress")
	cloud.enter("home")
	cloud.sign_out()
	check(game.custom.is_empty() and sets.active_name.is_empty(), "Previous account set retained")
	await cloud.authenticate(api, email, password)
	cloud.close()
	game.deck = "quick"
	game.turn_seconds = 60
	game.difficulty = 1
	game.explore = false
	game.configure(true)
	await sets.browse(true)
	await screen("library")
	check(node("SetBalance") != null, "Missing library estimate")
	if not node("LoadSet0"):
		check(false, "Set missing after login")
		return
	node("LoadSet0").pressed.emit()
	check(
		game.deck == "custom" and game.custom == copy and game.seats == copy.size(),
		"Composition changed"
	)
	check(game.explore and game.difficulty == 2 and game.turn_seconds == 45, "Options changed")
	sets.begin(true)
	node("Add_VILLAGER").pressed.emit()
	await sets.save()
	check(node("ConfirmSet") != null, "Missing replace prompt")
	node("ConfirmSet").pressed.emit()
	while sets.busy:
		await process_frame
	await sets.browse(true)
	node("LoadSet0").pressed.emit()
	check(game.custom.size() == copy.size() + 1, "Replace was not persisted")
	await sets.browse(true)
	node("DeleteSet0").pressed.emit()
	node("ConfirmSet").pressed.emit()
	while sets.busy:
		await process_frame
	check(not node("LoadSet0"), "Set was not removed")
	var result = await cloud.request("traveler/sets", HTTPClient.METHOD_GET)
	check(result.sets.is_empty() and result.revision == 3, "Delete was not persisted")
	sets.back()


func check_balance(cards, tracks):
	var result = Balance.evaluate(cards, tracks)
	check(result.score >= 0 and result.score <= 100, "Score range")
	var reversed = cards.duplicate()
	reversed.reverse()
	check(result == Balance.evaluate(reversed, tracks), "Score depends on card order")
	var suggestion = Balance.suggest(cards, tracks, game.catalog, result)
	if not suggestion:
		return
	var trial = cards.duplicate()
	trial[trial.find(suggestion.before)] = suggestion.after
	check(Room.check_cards(trial, game.catalog) == "", "Suggested invalid swap")
	for id in Balance.INDEPENDENT:
		check(trial.count(id) == cards.count(id), "Changed a separate objective")
	var changed = Balance.evaluate(trial, tracks)
	check(changed.score == suggestion.score and changed.score > result.score, "Misleading swap")


func compare_sets():
	for entry in game.catalog.roles:
		check(entry.id in Balance.POINTS, "Missing points for " + entry.id)
	var classic = sets.built_in("classic", 8)
	var base = Balance.evaluate(classic, false)
	check(base.score == 83 and base.village == 19 and base.wolves == 23, "Classic reference")
	check(Balance.evaluate(classic, true).village == base.village + 2, "Tracks bonus")
	var pack = Balance.evaluate(sets.built_in("pack-intrigue", 8), false)
	check(pack.wolves > base.wolves and pack.verdict == "Wolves favored", "Alpha and Cub")
	var solo = Balance.evaluate(sets.built_in("white-werewolf", 8), false)
	check(solo.other_goals and solo.wolves < base.wolves, "White Wolf objectives")
	var weak = ["WEREWOLF", "VILLAGER", "VILLAGER", "VILLAGER", "VILLAGER", "VILLAGER"]
	check(Balance.evaluate(weak, false).verdict == "Wolves favored", "No specialists")
	check(
		Balance.evaluate(weak + ["SEER", "DOCTOR", "GUARD"], false).verdict == "Village favored",
		"Strong village"
	)
	check(Balance.evaluate(weak + ["MILLER", "SEER"], false).wolves == 17, "Miller with Seer")
	check(Balance.evaluate(weak + ["MILLER"], false).wolves == 14, "Miller without Seer")
	var stage = game.catalog.chapters[24].roles.duplicate()
	var before = Balance.evaluate(stage, true)
	stage[stage.find("WEREWOLF")] = "VILLAGER"
	var after = Balance.evaluate(stage, true)
	check(before.verdict == "Wolves favored" and after.score > before.score, "Stage 25 comparison")


func run():
	game = preload("res://village.tscn").instantiate()
	root.add_child(game)
	while game.catalog.is_empty():
		await process_frame
	sets = game.game_sets
	compare_sets()
	for preset in game.catalog.decks:
		if preset.id == "quick":
			continue
		for n in range(int(preset.min), int(game.catalog.maxSeats) + 1):
			var cards = sets.built_in(preset.id, n)
			check_balance(cards, false)
			check_balance(cards, true)
			check(
				cards.size() == n and Room.check_cards(cards, game.catalog) == "",
				preset.id + str(n)
			)
	for locale in ["en", "vi", "es"]:
		game.language.select(locale)
		game.language.set_catalog(game.catalog)
		game.deck = "classic"
		game.seats = 6
		game.configure(false)
		await screen(locale + "-setup")
		node("CustomizeSet").pressed.emit()
		await screen(locale + "-editor")
		check(sets.cards.count("VILLAGER") == 3 and node("Add_SEER").disabled, "Copy preset")
		node("BalanceDetails").pressed.emit()
		await screen(locale + "-points")
		sets.back()
		await process_frame
		var origin = node("Remove_WEREWOLF").global_position
		node("Remove_WEREWOLF").pressed.emit()
		await screen(locale + "-invalid")
		check(node("Remove_WEREWOLF").global_position == origin, "Invalid edit shifted controls")
		check(not node("BalanceRow").visible and sets.estimate.is_empty(), "Stale balance")
		check(node("UseSet").disabled, "Short set")
		node("Add_BELLKEEPER").pressed.emit()
		check(node("UseSet").disabled, "No wolf")
		node("Add_WEREWOLF").pressed.emit()
		check(not node("UseSet").disabled and sets.cards.size() == 7, "Valid set")
		var draft = sets.cards.duplicate()
		var predicted = sets.suggestion.score
		await screen(locale + "-swap")
		node("BalanceSwap").pressed.emit()
		check(sets.estimate.score == predicted and sets.cards.size() == 7, "Apply suggestion")
		node("BalanceSwap").pressed.emit()
		check(sets.cards == draft, "Undo suggestion")
		node("UseSet").pressed.emit()
		check(node("SetBalance") != null, "Missing setup estimate")
		check(
			game.deck == "custom" and game.seats == 7 and game.custom.has("BELLKEEPER"), "Use set"
		)
		await screen(locale + "-custom")
		sets.begin(false)
		for n in 9:
			node("Add_VILLAGER").pressed.emit()
		check(node("Add_MEDIUM").disabled, "Seat cap")
		sets.back()
		check(
			game.custom.size() == 7 and sets.built_in("classic", 6).size() == 6,
			"Cancel changed set"
		)
	if "--with-sets" in OS.get_cmdline_user_args():
		await accounts()
	game.configure(false)
	game.create(false)
	while game.state.is_empty():
		await process_frame
	check(
		(
			game.state.deck == "custom"
			and game.state.seats == game.custom.size()
			and not game.state.solo
			and game.state.turnSeconds == game.turn_seconds
			and game.state.explore == game.explore
		),
		"Private room lost custom settings"
	)
	game.leave()
	while not game.state.is_empty():
		await process_frame
	game.configure(true)
	game.role = "BELLKEEPER"
	game.create(true)
	while game.state.is_empty():
		await process_frame
	check(
		game.state.deck == "custom" and game.state.seats == game.custom.size(), "Start custom room"
	)
	game.command({"type": "start"})
	while game.state.phase == "LOBBY":
		await process_frame
	check(game.state.role == "BELLKEEPER", "Custom practice role")
	game.leave()
	while not game.state.is_empty():
		await process_frame
	if "--with-sets" in OS.get_cmdline_user_args():
		await create_timer(3.7).timeout
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print("Custom set checks passed ", OS.get_cmdline_user_args())
	quit(1 if failed else 0)
