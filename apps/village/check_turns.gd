extends SceneTree

const Room = preload("res://nearby_room.gd")
var game
var failed = false


func _initialize():
	run.call_deferred()


func check(ok, why):
	if not ok:
		push_error(why)
		failed = true


func screen(label):
	await process_frame
	await process_frame
	for item in game.stage.get_children():
		if item is PanelContainer:
			check(root.get_visible_rect().grow(2).encloses(item.get_global_rect()), label + " overflow " + str(item.get_global_rect()))
	if "--capture-turns" in OS.get_cmdline_user_args():
		await create_timer(.35).timeout
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png("res://../../.superpowers/turn-" + label + ".png")


func run():
	game = preload("res://village.tscn").instantiate()
	root.add_child(game)
	while game.catalog.is_empty():
		await process_frame
	game.deck = "custom"
	game.configure(false)
	var picker = game.stage.find_child("TurnLength", true, false)
	picker.select(1)
	picker.item_selected.emit(1)
	check(game.turn_seconds == 30, "Time selector")
	await screen("setup")
	var data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	var room = Room.new()
	var cards = ["WEREWOLF", "WEREWOLF", "SEER", "DOCTOR", "VILLAGER", "VILLAGER"]
	check(Room.new().setup(data, {"turnSeconds": 15.5}) != "", "Invalid time accepted")
	check(room.setup(data, {"deck":"custom", "roles":cards, "turnSeconds":30}) == "", "Room setup")
	for i in cards.size():
		room.add_player({})
	for id in room.people:
		check(room.command(id, {"type":"ready","match":1,"rev":0}) == "", "Ready")
	check(room.phase == "NIGHT", "Automatic deal")
	for i in cards.size():
		room.roles["p" + str(i)] = cards[i]
	var night = room.snapshot("p1")
	check(night.remainingMs > 29000 and not night.canPause, "Night clock")
	check(room.channel("p1") == "Pack" and room.channel("p0") == "Pack", "Private voice")
	check(not room.channel("p2") and not room.channel("display"), "Private voice leaked")
	var chat = {"match":1, "rev":room.rev, "type":"say", "kind":"chat", "text":"Meet at the oak"}
	check(room.command("p0", chat) == "", "Pack chat failed")
	check(room.snapshot("p1").lines.size() == 1 and not room.snapshot("p2").lines and not room.snapshot("display").lines, "Pack chat leaked")
	game.code = room.code
	game.accept(room.snapshot("p1"))
	game.reveal = false
	game.draw_match()
	game.stage.get_node("RoleTile").pressed.emit()
	check(game.card_up and game.stage.has_node("RoleTile"), "Card did not flip")
	check(game.stage.find_child("NextTurn", true, false).text == game.t("Finish Turn"), "Finish button")
	await screen("pack")
	game.stage.get_node("RoleTile").pressed.emit()
	check(not game.card_up, "Card not concealed")
	var action = {"match":1,"rev":room.rev,"type":"act","action":"Hunt","targets":["p3"]}
	check(room.command("p1", action) == "", "Action")
	check(not room.command("p1", action).is_empty(), "Duplicate action")
	var finish = {"match":1, "rev":room.rev, "type":"next"}
	for id in room.people:
		if id != "p1":
			room.command(id, finish)
	check(room.phase == "NIGHT" and not room.done.has("p1"), "Choice ended turn early")
	game.accept(room.snapshot("p1"))
	await screen("saved")
	room.command("p1", finish)
	check(room.phase == "DAY_DISCUSSION" and not room.snapshot("p1").lines, "Early advance or whispers")
	var pause = {"match":1, "rev":room.rev, "type":"pause"}
	check(not room.command("p1", chat).is_empty(), "Stale chat")
	check(room.command("p1", pause) == "", "Guest pause")
	var resume = {"match":1, "rev":room.rev, "type":"resume_turn"}
	check(not room.command("p0", resume).is_empty(), "Another player resumed")
	game.accept(room.snapshot("p1"))
	check(game.stage.find_child("ResumeMatch", true, false) != null, "Missing resume")
	await screen("pause")
	var end = room.expires
	check(not room.tick(end - 1) and room.tick(end), "Automatic resume")
	check(not room.paused and room.expires == end + room.frozen_ms, "Lost turn time")
	check(not room.command("p1", pause).is_empty(), "Repeated pause")
	check(room.command("p0", pause) == "" and room.command("p0", resume) == "", "Independent pause")
	game.accept(room.snapshot("p1"))
	await screen("day")
	room.tick(room.expires)
	check(room.phase == "DAY_VOTING" and not room.can_pause("p1"), "Deadline or pause allowance")
	check(room.rematch().turn_seconds == 30, "Rematch lost time")
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print("Verified room clock, private pack, explicit finish, personal pause and role tile")
	quit(1 if failed else 0)
