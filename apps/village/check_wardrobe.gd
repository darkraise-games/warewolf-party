extends SceneTree


class TestGame:
	extends "res://main.gd"
	var saved_profile = {}

	func save():
		saved_profile = JSON.parse_string(JSON.stringify(profile))


var game
var failed = false


func _initialize():
	run.call_deferred()


func check(value, description):
	if not value:
		push_error(description)
		failed = true


func screen(label):
	await process_frame
	await process_frame
	if DisplayServer.get_name() != "headless":
		await create_timer(.48).timeout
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


func press(key):
	for b in game.stage.find_children("*", "Button", true, false):
		if b.text == game.t(key) and not b.disabled:
			b.pressed.emit()
			return
	check(false, "Missing button " + key)


func run():
	game = TestGame.new()
	root.add_child(game)
	var deadline = Time.get_ticks_msec() + 12000
	while game.catalog.is_empty() and Time.get_ticks_msec() < deadline:
		await process_frame
	if game.catalog.is_empty():
		push_error("No catalog")
		quit(1)
		return
	game.profile.name = "Aster"
	game.profile.favorites = []
	game.profile.look = 34
	game.profile.skin = 1
	game.profile.outfit = 0
	game.profile.accessory = 0
	game.home()
	await screen("wardrobe-home")
	press("Sign in")
	await screen("wardrobe-account")
	press("Create an account")
	await screen("wardrobe-register")
	press("Back")
	check(game.mode == "home", "Back from account")
	press("Wardrobe")
	var card = game.stage.get_child(0)
	card.store_look(1)
	press("Shuffle")
	press("Cancel")
	check(
		game.profile.favorites.is_empty() and game.profile.look == 34 and game.saved_profile.is_empty(),
		"Cancel modified the profile"
	)
	for language in ["es", "vi", "en"]:
		game.language.select(language)
		game.language.set_catalog(game.catalog)
		game.home()
		press("Wardrobe")
		card = game.stage.get_child(0)
		for i in range(6):
			card.select_piece(i, "outfit")
			card.select_piece(i % 4, "accessory")
			check(card.model.outfit == i and card.model.accessory == i % 4, "Model did not update")
			if i in [1, 2, 3]:
				card.store_look(i - 1)
			if language == "en":
				card.reflect_draft()
				await screen("outfit-" + str(i))
		card.try_on(0)
		check(card.data.outfit == 1 and card.data.accessory == 1, "Stored look did not load")
		await screen("wardrobe-" + language)
		for slot in card.slot_buttons:
			check(not slot.clip_text and slot.autowrap_mode != TextServer.AUTOWRAP_OFF, "Outfit name cut off")
		if language != "en":
			press("Cancel")
	card.try_on(2)
	press("Equip")
	check(
		game.saved_profile.get("outfit") == 3 and game.saved_profile.favorites.size() == 3,
		"Equip did not save"
	)
	check(game.world.actors.demo0.outfit == 3, "Home traveler missing wardrobe")
	game.configure(true)
	game.create(true)
	while game.state.is_empty() and Time.get_ticks_msec() < deadline + 20000:
		await process_frame
	check(
		(
			not game.state.is_empty()
			and game.state.players[0].outfit == 3
			and game.state.players[0].accessory == 3
		),
		"Missing local outfit"
	)
	await screen("outfit-lobby")
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print(
			"Verified login navigation, all wardrobe models, presets, cancel, equip, translations and lobby"
		)
	quit(1 if failed else 0)
