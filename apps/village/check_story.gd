extends SceneTree

const Progress = preload("res://story_progress.gd")
var failed = false
var game


class TestGame:
	extends "res://main.gd"

	func save():
		pass


func _initialize():
	run.call_deferred()


func check(condition, why):
	if not condition:
		failed = true
		push_error(why)


func check_ratings():
	var profile = {"chapter": 2, "seals": ["The broken bell"]}
	check(Progress.ratings(profile) == [2, 1], "Lost legacy progress")
	check(Progress.ratings({"chapter": 3, "stars": [4, 2]}) == [3, 2, 1], "Incomplete save")
	var state = {"me": "p0", "players": [{"id": "p0", "alive": false}], "won": false, "seal": true}
	Progress.record(profile, 2, state)
	check(profile.chapter == 2 and Progress.earned(state) == 0, "Defeat unlocked the next stage")
	state.won = true
	state.seal = false
	Progress.record(profile, 2, state)
	check(profile.stars == [2, 1, 1], "First victory")
	state.seal = true
	Progress.record(profile, 2, state)
	check(profile.stars[2] == 2, "Bonus missing")
	state.players[0].alive = true
	Progress.record(profile, 2, state)
	state.seal = false
	Progress.record(profile, 2, state)
	check(
		profile.chapter == 3 and profile.stars == [2, 1, 3] and Progress.total(profile) == 6,
		"Best result changed"
	)


func stage_death(index, end = false):
	var room = preload("res://nearby_room.gd").new()
	var data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	room.setup(data, {"chapter": index, "solo": true})
	room.add_player(game.profile)
	room.start()
	game.chapter = index
	game.story_room = room
	game.local_play = true
	game.code = room.code
	game.accept(room.snapshot("p0"))
	game.reveal = false
	room.die("p0")
	if end:
		for id in room.pack():
			room.die(id)
	room.after_deaths("DAY_DISCUSSION")
	game.accept(room.snapshot("p0"))
	return room


func choose(label):
	var prompt = game.stage.find_child("StoryDeath", true, false)
	check(prompt != null, "No death prompt")
	if prompt:
		for item in prompt.get_children():
			if item is Button and item.text == label:
				item.pressed.emit()
				await process_frame
				await process_frame
				return
		check(false, "Missing choice " + label)


func check_death():
	var prior = game.profile.duplicate(true)
	var played = game.profile.played
	game.profile.chapter = 2
	game.profile.stars = [3, 1]
	game.home()
	var room = stage_death(2)
	check(game.world.paused and not game.world.input_enabled, "Movement behind death prompt")
	await choose("Continue")
	check(not game.story_death and not game.world.paused, "Spirit cannot continue")
	check(game.state.phase == "HUNTER_SHOT" and game.state.actions.size() == 1, "Lost final action")
	game.accept(room.snapshot("p0"))
	check(not game.story_death, "Repeated death prompt")
	game.command({"type": "next"})
	await process_frame
	await process_frame
	check(not game.story_death, "Prompt returned next phase")

	game.home()
	room = stage_death(0)
	game.guesses = {"p1": "SEER"}
	await choose("Restart")
	check(game.story_room != room and game.state.match == 2, "Did not redeal")
	check(
		game.chapter == 0 and game.state.role == "SEER" and game.reveal and game.person("p0").alive,
		"Wrong redeal"
	)
	check(game.guesses.is_empty() and game.profile.played == played, "Scored an abandoned game")
	for kind in ["story_skip", "story_restart"]:
		check(
			game.story_room.command("p0", {"type": kind, "match": 2, "rev": game.state.rev}) != "",
			"Living player bypassed game"
		)
	room = game.story_room
	game.reveal = false
	room.die("p0")
	room.after_deaths("DAY_DISCUSSION")
	game.accept(room.snapshot("p0"))
	await choose("Skip to results")
	check(
		not game.story_death and game.state.phase == "GAME_OVER" and game.state.has("seal"),
		"Skip failed"
	)
	game.accept(room.snapshot("p0"))
	check(game.profile.played == played + 1, "Wrong number of results")
	check(game.profile.stars == [3, 1], "Skipping reduced the best score")
	game.home()
	stage_death(0, true)
	check(game.state.phase == "GAME_OVER" and not game.story_death, "Prompt obscured result")
	game.home()
	room = stage_death(2)
	await choose("Skip to results")
	check(game.state.phase == "GAME_OVER", "Skip stalled at final action")
	game.home()
	game.profile = prior


func press_named(key):
	var target = game.stage.find_child(key, true, false)
	check(target is Button and not target.disabled, "Missing journal action " + key)
	if target is Button and not target.disabled:
		target.pressed.emit()


func inspect_journal(tag):
	await process_frame
	await process_frame
	for panel in game.stage.find_children("*", "PanelContainer", true, false):
		check(root.get_visible_rect().encloses(panel.get_global_rect()), "Clipped " + tag)
	if "--review-story" in OS.get_cmdline_user_args() and DisplayServer.get_name() != "headless":
		await create_timer(.35).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://exports/story-" + tag + ".png")


func check_firelight():
	var prior = game.profile.duplicate(true)
	var book = game.Firelight
	game.profile.erase("firelight")
	game.profile.chapter = 4
	game.profile.stars = [1, 2, 3, 1]
	check(not book.choose(game.profile, 0, "recorded"), "Unwon act accepted testimony")
	check(not book.choose(game.profile, 5, "ashes"), "Early ending")
	game.home()
	stage_death(4, true)
	check(game.state.won and game.profile.chapter == 5, "Fifth victory missing")
	press_named("HearWitness")
	press_named("Choose1")
	check(book.read(game.profile).voices[0] == "sealed", "Witness choice lost")
	press_named("CloseJournal")
	check(game.mode == "game" and game.state.phase == "GAME_OVER", "Lost result")
	press_named("HearWitness")
	press_named("ContinueStory")
	for i in 120:
		if game.chapter == 5 and game.state.get("phase") == "LOBBY":
			break
		await process_frame
	check(game.chapter == 5 and game.state.get("phase") == "LOBBY", "Witness to next act")
	check(game.stage.find_children("*", "Label", true, false).any(
		func(label): return label.text == book.WITNESSES[0].echo[1]
	), "Missing consequence")
	game.book_after_match()
	await process_frame
	await process_frame
	game.home()
	game.profile.chapter = 30
	game.profile.stars.resize(30)
	game.profile.stars.fill(1)
	var old = game.cloud.snapshot()
	old.erase("firelight")
	check(game.cloud.valid_save({"profile": old, "revision": 1}), "Rejected prior campaign save")
	for lang in ["en", "vi", "es"]:
		game.language.select(lang)
		game.language.set_catalog(game.catalog)
		if lang != "en":
			for chapter in game.catalog.chapters:
				for field in ["title", "story", "ending"]:
					check(game.language.words.has(chapter[field]), "Missing translation " + chapter.title)
			for witness in book.WITNESSES:
				for line in witness.echo + witness.options + witness.replies + [witness.question]:
					check(game.language.words.has(line), "Missing witness line " + line)
		game.profile.erase("firelight")
		game.chapters(0)
		await inspect_journal(lang + "-map")
		press_named("OpenJournal")
		await inspect_journal(lang + "-witness")
		for i in 5:
			press_named("Act%d" % (i + 1))
			press_named("Choose1" if i == 0 else "Choose0")
		press_named("Act6")
		check(game.stage.find_child("Ending_dawn", true, false).disabled, "Early secret ending")
		check(not book.choose(game.profile, 5, "dawn"), "Skipped testimony")
		press_named("Act1")
		press_named("Reconsider")
		press_named("Choose0")
		press_named("Act6")
		await inspect_journal(lang + "-final")
		for key in book.ENDINGS:
			press_named("Ending_" + key)
			check(game.profile.firelight.ending == key, "Wrong ending")
			if key == "dawn":
				await inspect_journal(lang + "-dawn")
			else:
				press_named("Reconsider")
		var copy = JSON.parse_string(JSON.stringify(game.cloud.snapshot()))
		check(game.cloud.valid_save({"profile": copy, "revision": 1}), "Firelight cloud snapshot")
		var detail = game.cloud.summary(copy)
		copy.firelight.voices[4] = "sealed"
		check(not game.cloud.valid_save({"profile": copy, "revision": 1}), "Impossible ending accepted")
		copy.firelight.ending = ""
		check(game.cloud.summary(copy) != detail, "Cloud choices indistinguishable")
		press_named("Act4")
		press_named("Reconsider")
		press_named("Choose1")
		check(game.profile.firelight.ending == "" and game.profile.stars.size() == 30, "Revising lost progress")
		press_named("CloseJournal")
		check(game.mode == "story" and game.story_page == 0, "Lost map")
	game.language.select("en")
	for entry in [[0, 0], [9, 1], [20, 2], [29, 3]]:
		game.home()
		var room = preload("res://nearby_room.gd").new()
		var catalog = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
		room.setup(catalog, {"chapter": entry[0], "solo": true})
		room.add_player(game.profile)
		game.chapter = entry[0]
		game.story_room = room
		game.local_play = true
		game.accept(room.snapshot("p0"))
		check(game.world.campfire.palette == entry[1], "Wrong fire color")
		await inspect_journal("fire-" + str(entry[0] + 1))
	game.home()
	check(game.world.campfire.palette == 0, "Fire leaked outside campaign")
	game.profile = prior
	print("Verified five testimonies, four endings, localized journal, progress and firelight")


func run():
	check_ratings()
	game = TestGame.new()
	root.add_child(game)
	var timeout = Time.get_ticks_msec() + 15000
	while game.catalog.is_empty() and Time.get_ticks_msec() < timeout:
		await process_frame
	if not game.catalog.has("guestStages"):
		push_error("No story catalog")
		quit(1)
		return
	# Screenshot runs use a dummy sound driver. Stop the looping title ambience
	# before rapidly replacing scenes so no playback outlives the test.
	game.set_audio(false)
	game.language.select("en")
	await check_death()
	await check_firelight()
	game.hud_percent = 100
	game.resize_hud()
	game.profile.stars = []
	game.profile.chapter = 0
	game.chapters()
	var chart = game.stage.find_child("StoryRoad", true, false)
	check(chart.pages.size() == 30, "Incomplete story route")
	for resolution in [Vector2i(1920, 1080), Vector2i(2560, 1440), Vector2i(1280, 800)]:
		root.size = resolution
		game.resize_hud()
		await process_frame
		await process_frame
		check(root.get_visible_rect().encloses(chart.get_global_rect()), "Story map clipped")
		check(not chart.get_global_rect().intersects(chart.book.get_global_rect()), "Map overlaps book")
	for i in 30:
		var id = int(game.catalog.chapters[i].village)
		check(chart.hit(chart.point(id)) == id, "Unreachable stage pin")
		chart.picked.emit(id)
		check(game.story_page == i, "Story pin mapped to wrong village")
	game.start_chapter(1)
	check(game.chapter == -1 and game.state.is_empty(), "Skipped the opening")
	game.profile.stars = [3, 1, 2, 1, 3, 2, 1, 3, 1]
	game.profile.chapter = 9
	game.chapters(9)
	game.start_chapter(9)
	for i in 120:
		if game.state:
			break
		await process_frame
	check(
		game.state.get("village") == 12 and game.state.get("seats") == 9,
		"Stage 10 blocked or wrong preset"
	)
	game.profile.stars.append(3)
	game.profile.chapter = 10
	game.advance_story()
	for i in 120:
		if game.mode == "cloud":
			break
		await process_frame
	check(
		game.mode == "cloud" and game.state.is_empty() and game.story_page == 10,
		"Guest crossed login wall"
	)
	if "--with-account" in OS.get_cmdline_user_args():
		await account()
	else:
		game.cloud.close()
		check(game.mode == "story" and game.story_page == 10, "Account return lost the page")
	if not failed:
		print(
			"Verified story death choices, campaign progression, map pins, scores and the stage 10 login boundary"
		)
	game.theme_music.stop()
	game.theme_music.stream = null
	quit(1 if failed else 0)


func account():
	var user = "Book" + str(Time.get_ticks_usec())
	var password = "Test1" + Crypto.new().generate_random_bytes(16).hex_encode()
	var api = "http://127.0.0.1:19782"
	game.profile.name = "Aster"
	game.profile.won = 10
	game.profile.played = 10
	game.profile.seals = []
	await game.cloud.authenticate(api, user.to_lower() + "@example.invalid", password, user)
	if not game.cloud.token:
		check(false, game.cloud.status)
		return
	await game.cloud.upload()
	check(game.cloud.same_progress(), "Cloud lost campaign stars")
	game.cloud.close()
	await game.start_chapter(10)
	check(
		game.state.get("village") == 15 and game.state.get("seats") == 10,
		"Signed-in stage 11 did not load"
	)
	if not game.story_room:
		return
	game.command({"type": "start"})
	await process_frame
	await process_frame
	check(game.state.role == "MEDIUM", "Stage 11 role mismatch")
	game.book_after_match()
	await process_frame
	await process_frame
	game.profile.stars.resize(29)
	game.profile.stars.fill(3)
	game.profile.chapter = 29
	game.chapters(29)
	await game.start_chapter(29)
	check(game.state.get("village") == 2 and game.state.get("seats") == 16, "Final chapter did not load")
	game.command({"type": "start"})
	await process_frame
	await process_frame
	check(game.state.role == "SEER" and game.state.composition.size() == 15, "Final role mix missing")
	game.book_after_match()
	await process_frame
	await process_frame
	game.cloud.sign_out()
	game.start_chapter(29)
	check(game.mode == "cloud" and game.chapter == -1, "Sign out retained access")
	if not failed:
		print("Verified authenticated stage 11, cloud stars, final stage and sign-out")
