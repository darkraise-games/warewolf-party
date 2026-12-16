extends SceneTree
const Room = preload("res://nearby_room.gd")
const Server = preload("res://nearby_host.gd")
var failed = false
var data
var server
var url


func check(condition, message):
	if not condition:
		push_error(message)
		failed = true


func wire(value):
	return JSON.parse_string(JSON.stringify(value))


func play(config):
	var room = Room.new()
	var error = room.setup(data, wire(config))
	check(error == "", str(config, " ", error))
	if error:
		return
	room.add_player({})
	room.start()
	if config.has("chapter"):
		var stage = data.catalog.chapters[config.chapter]
		check(
			(
				room.village == stage.village
				and room.roles.p0 == stage.role
				and room.seats == stage.seats
				and room.goal == stage.goal
			),
			"Incorrect stage"
		)
		var replay = room.rematch()
		check(
			(
				replay.stage_id == config.chapter
				and replay.village == room.village
				and replay.cards == room.cards
			),
			"Rematch lost stage"
		)
	if config.get("role", "") != "":
		check(room.roles.p0 == config.role, "Incorrect practice role")
	for step in 190:
		if room.phase == "GAME_OVER":
			check(
				room.snapshot("display").players.all(func(p): return not p.role.is_empty()),
				"Missing role reveal"
			)
			return
		var view = room.snapshot("p0")
		check(view.players.all(func(p): return p.role == ""), "Premature role reveal")
		var msg = {"type": "next", "rev": room.rev, "match": 1}
		if view.canSearch:
			check(
				(
					room.command("p0", wire({"type": "search", "place": 1, "rev": room.rev, "match": 1}))
					== ""
				),
				"Search failed"
			)
			check(not room.can_search("p0"), "Duplicate search")
		if view.actions:
			var a = view.actions.front()
			msg.type = "act"
			msg.action = a.label
			msg.targets = a.ids.slice(0, a.count)
		var response = room.command("p0", wire(msg))
		if response:
			check(false, str(config, room.phase, msg, response))
			return
	check(false, str("Match did not finish ", config, room.phase))


func receive(peer, key):
	var end = Time.get_ticks_msec() + 3000
	while Time.get_ticks_msec() < end:
		peer.poll()
		while peer.get_available_packet_count():
			var packet = JSON.parse_string(peer.get_packet().get_string_from_utf8())
			if packet.has(key):
				return packet
		await process_frame
	check(false, "Timed out waiting for " + key)
	return {}


func connect_seat():
	var peer = WebSocketPeer.new()
	peer.inbound_buffer_size = 1048576
	peer.connect_to_url(url)
	var packet = await receive(peer, "catalog")
	check(
		packet.get("pools") == [] and not packet.has("adminPort"), "Nearby advertised queue or dashboard"
	)
	return peer


func send(peer, msg):
	peer.send_text(JSON.stringify(msg))
	peer.poll()


func live():
	server = Server.new()
	root.add_child(server)
	url = server.open("127.0.0.1", 0)
	var host = await connect_seat()
	var guest = await connect_seat()
	var display = await connect_seat()
	send(guest, {"type": "create", "deck": "classic"})
	await receive(guest, "error")
	send(host, {"type": "create", "deck": "classic", "owner": server.owner_key, "village": 19})
	var welcome = await receive(host, "ticket")
	var code = welcome.code
	send(
		guest, {"type": "join", "code": code, "name": "Thorn", "skin": 999, "outfit": 4, "accessory": 2}
	)
	var seat = await receive(guest, "ticket")
	var lobby = await receive(guest, "state")
	check(lobby.state.village == 19, "Guest received another village")
	send(guest, {"type": "walk", "match": 1, "rev": 0, "x": 86, "z": -45})
	var destination = await receive(host, "walk")
	check(destination.x == 86 and destination.z == -45, "Nearby walk was clipped")
	send(display, {"type": "watch", "code": code})
	var shared = await receive(display, "state")
	check(shared.state.village == 19 and shared.state.destinations.p1.x == 86, "Display lost the walk")
	check(shared.state.display and shared.state.players[1].skin < 12, "Shared lobby")
	check(
		lobby.state.voiceAvailable and not shared.state.voiceAvailable,
		"Incorrect nearby voice availability"
	)
	var listen = {"type": "listen", "code": code, "match": 1, "rev": 0, "enabled": true}
	send(host, listen)
	check((await receive(host, "voicePeers")).get("voicePeers") == ["p0"], "Nearby voice must start off")
	send(guest, listen)
	check(
		(await receive(host, "voicePeers")).get("voicePeers") == ["p0", "p1"], "Nearby listener missing"
	)
	await receive(guest, "voicePeers")
	var frame = Marshalls.raw_to_base64("a".repeat(1600).to_ascii_buffer())
	send(host, {"type": "voice", "code": code, "match": 1, "rev": 0, "audio": frame})
	var heard = await receive(guest, "voice")
	check(heard.get("voice") == "p0" and heard.get("audio") == frame, "Nearby audio relay failed")
	send(guest, {"type": "listen", "enabled": false, "code": code})
	check((await receive(host, "voicePeers")).get("voicePeers") == ["p0"], "Nearby voice did not leave")
	check(
		shared.state.players[1].outfit == 4 and shared.state.players[1].accessory == 2,
		"Missing wardrobe"
	)
	send(display, {"type": "start", "rev": 0, "match": 1})
	await receive(display, "error")
	send(host, {"type": "start", "rev": 0, "match": 1})
	await receive(host, "error")
	send(guest, {"type": "ready", "rev": 0, "match": 1})
	await receive(display, "state")
	send(host, {"type": "start", "rev": 0, "match": 1})
	shared = await receive(display, "state")
	check(
		(
			shared.state.phase == "NIGHT"
			and not shared.state.role
			and not shared.state.facts
			and not shared.state.actions
			and not shared.state.voiceChannel
		),
		"Display received private data"
	)
	send(guest, {"type": "next", "rev": 0, "match": 1})
	await receive(guest, "error")
	guest.close()
	for i in 20:
		guest.poll()
		await process_frame
		if not server.room.people.p1.online:
			break
	guest = await connect_seat()
	send(guest, {"type": "resume", "code": code, "ticket": seat.ticket})
	var fresh = await receive(guest, "ticket")
	check(fresh.ticket != seat.ticket, "Resume ticket should rotate")
	var view = await receive(guest, "state")
	check(view.state.me == "p1" and view.state.role == server.room.roles.p1, "Resume failed")
	await receive(display, "state")
	await receive(display, "state")
	for step in 160:
		if server.room.phase == "GAME_OVER":
			break
		for peer in [host, guest]:
			send(peer, {"type": "next", "rev": server.room.rev, "match": 1})
		await receive(display, "state")
		await receive(display, "state")
	check(server.room.phase == "GAME_OVER", "Live game failed to finish")
	send(host, {"type": "rematch", "rev": server.room.rev, "match": 1})
	shared = await receive(display, "state")
	check(
		(
			shared.state.village == 19
			and not shared.state.has("destinations")
			and shared.state.match == 2
			and shared.state.phase == "LOBBY"
			and not shared.state.role
		),
		"Rematch leaked previous roles"
	)
	send(host, {"type": "leave"})
	await receive(display, "left")
	check(not server.room, "Host did not close room")
	server.stop()
	server.queue_free()
	for peer in [host, guest, display]:
		peer.close()


func clues():
	var game = Room.new()
	var cards = [
		"WEREWOLF",
		"MEDIUM",
		"BELLKEEPER",
		"CARTOGRAPHER",
		"ARCHIVIST",
		"VILLAGER",
		"VILLAGER",
		"VILLAGER"
	]
	check(game.setup(data, {"deck": "custom", "seats": 8, "roles": cards}) == "", "Custom clue deck")
	for i in cards.size():
		game.add_player({})
	game.start()
	for i in cards.size():
		game.roles["p" + str(i)] = cards[i]
	game.act("p0", "Hunt", ["p5"])
	game.act("p3", "Survey", ["p1", "p6"])
	game.night()
	check(game.facts.p2.back().ends_with("Wolves 0"), "Bellkeeper clue mismatch")
	check(game.facts.p3.back().ends_with("Wolves 0"), "Survey bounds mismatch")
	game.enter("DAY_VOTING")
	game.act("p0", "Vote", ["p6"])
	game.act("p3", "Vote", ["p6"])
	game.tally()
	check(game.facts.p4.back().ends_with(" · 1"), "Archivist vote mismatch")
	check(game.actions("p1")[0].ids == ["p5", "p6"], "Medium spirit list")
	game.act("p1", "Commune", ["p5"])
	game.night()
	check(game.facts.p1.back().ends_with("Villager"), "Medium finding mismatch")
	check(not game.snapshot("display").facts and not game.snapshot("p7").facts, "Clue disclosed")
	print("Verified private findings for all four new roles")


func full_table():
	server = Server.new()
	root.add_child(server)
	url = server.open("127.0.0.1", 0)
	var host = await connect_seat()
	send(host, {"type": "create", "deck": "crossroads", "seats": 16, "owner": server.owner_key})
	var code = (await receive(host, "ticket")).code
	var clients = [host]
	for index in range(1, 16):
		var guest = await connect_seat()
		clients.append(guest)
		send(guest, {"type": "join", "code": code, "name": "Guest" + str(index)})
		await receive(guest, "ticket")
		send(guest, {"type": "ready", "rev": 0, "match": 1})
	var extra = await connect_seat()
	send(extra, {"type": "join", "code": code})
	await receive(extra, "error")
	send(host, {"type": "start", "rev": 0, "match": 1})
	for peer in clients:
		var view = (await receive(peer, "state")).state
		while view.phase == "LOBBY":
			view = (await receive(peer, "state")).state
		check(
			view.players.size() == 16 and view.players.all(func(p): return not p.bot and p.role == ""),
			"Incorrect full table"
		)
		peer.close()
	extra.close()
	server.stop()
	server.queue_free()
	print("Verified 16 nearby clients and a full-room refusal")


func _initialize():
	run.call_deferred()


func run():
	seed(17319)
	data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	var count = 0
	for deck in data.layouts:
		for seats in data.layouts[deck]:
			for card in data.layouts[deck][seats]:
				play(
					{"deck": deck, "seats": int(seats), "role": card.role, "solo": true, "explore": true}
				)
				count += 1
	for seats in [3, 4, 5]:
		play({"deck": "quick", "seats": seats})
	for i in data.catalog.chapters.size():
		play({"chapter": i, "solo": true})
	play({"deck": "custom", "roles": ["WEREWOLF", "WITCH", "CUPID", "VILLAGER", "DOCTOR", "HUNTER"]})
	print("Completed ", count, " preset and role combinations, custom, Quick Hunt and all chapters")
	clues()
	await full_table()
	await live()
	if not failed:
		print("Verified nearby seats, privacy, readiness, reconnect, voting, rematch and shutdown")
	quit(1 if failed else 0)
