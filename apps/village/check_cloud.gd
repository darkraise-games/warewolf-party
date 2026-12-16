extends SceneTree

# Integration check for a disposable, local NestJS test database.
const Cloud = preload("res://cloud.gd")


class TestGame:
	extends "res://ui.gd"
	var mode = "cloud"
	var profile = {
		"name": "Aster",
		"skin": 3,
		"look": 95,
		"outfit": 5,
		"accessory": 3,
		"favorites": [null, {"skin": 2, "look": 13, "outfit": 2, "accessory": 1}],
		"won": 1,
		"played": 2,
		"chapter": 1,
		"seals": ["The broken bell"],
		"mastery": {"Seer": 1},
		"awards": ["First light"],
		"address": "local only",
		"sound": false
	}
	var writes = 0
	var cloud
	var address = "ws://127.0.0.1:19786"
	var peer = WebSocketPeer.new()

	func send_packet(message):
		return peer.send_text(JSON.stringify(message)) == OK

	func settings():
		pass

	func save():
		writes += 1


func _initialize():
	run.call_deferred()


func run():
	var game = TestGame.new()
	root.add_child(game)
	game.setup()
	var client = Cloud.new()
	client.setup(game)
	client.open(true)
	if client.valid_origin("http://example.com") or not client.valid_origin("https://example.com"):
		return fail("Unexpected account server policy")
	var api = "http://127.0.0.1:19782"
	var test_id = "Tester" + str(Time.get_ticks_usec())
	var email = test_id.to_lower() + "@example.invalid"
	var password = "Tt2" + Crypto.new().generate_random_bytes(16).hex_encode()
	await client.authenticate(api, email, password, test_id)
	if client.remote.get("revision") != 0:
		return fail("Registration failed. " + client.status)
	if "--with-ranked" in OS.get_cmdline_user_args():
		game.cloud = client
		game.mode = "ranked"
		var social = preload("res://social.gd").new()
		social.game = game
		var peer = game.peer
		peer.connect_to_url(game.address)
		var accepted = false
		var deadline = Time.get_ticks_msec() + 6500
		while not accepted and Time.get_ticks_msec() < deadline:
			await process_frame
			peer.poll()
			while peer.get_available_packet_count():
				var m = JSON.parse_string(peer.get_packet().get_string_from_utf8())
				if m.has("challenge"):
					social.challenge = m.challenge
					await social.request_page(1)
				elif m.has("leaders"):
					if not m.has("personal") or m.personal != null or m.page != 1:
						return fail("New ranked account should have no standing yet.")
					print("Verified signed-in standings for a new player")
					var approval = await client.request(
						"traveler/ranked", HTTPClient.METHOD_POST, {"challenge": social.challenge}
					)
					if not approval or not approval.has("pass"):
						return fail("The account server did not issue a ranked pass.")
					peer.send_text(
						JSON.stringify({"type": "queue", "deck": "ranked", "pass": approval.pass})
					)
				elif m.has("queue") and m.queue.deck == "ranked":
					accepted = true
		peer.close()
		if not accepted:
			return fail("Ranked admission failed.")
		game.mode = "cloud"
		print("Verified ranked admission with a real account, NestJS and the village host")
	await client.upload()
	if not client.same_progress():
		return fail("The auto-save control is unavailable after a successful upload")
	if (
		client.remote.get("revision") != 1
		or client.remote.profile.has("address")
		or client.remote.profile.has("sound")
	):
		return fail("Upload scope incorrect. " + client.status)
	var second = Cloud.new()
	second.setup(game)
	await second.authenticate(api, email, password)
	if second.remote.get("revision") != 1:
		return fail("Login did not restore server revision. " + second.status)
	game.profile.won = 2
	client.automatic = true
	client.local_saved()
	while client.busy:
		await process_frame
	if client.remote.get("revision") != 2:
		return fail("Auto-save failed. " + client.status)
	await second.upload()
	if not second.remote.is_empty() or not second.status.contains("Another device"):
		return fail("Concurrent writes were not detected")
	await second.refresh()
	second.automatic = true
	game.profile.played += 1
	await client.upload()
	await second.refresh()
	if second.automatic:
		return fail("Auto-save must pause after another device changes the save")
	game.profile.name = "Other"
	game.profile.outfit = 0
	game.profile.accessory = 0
	game.profile.favorites = []
	game.profile.address = "different host"
	second.restore()
	if (
		game.profile.name != "Aster"
		or game.profile.won != 2
		or game.profile.outfit != 5
		or game.profile.accessory != 3
		or game.profile.favorites[1].outfit != 2
		or game.profile.address != "different host"
		or game.writes != 1
	):
		return fail("Restore altered local preferences or missed progression")
	second.sign_out()
	if second.token != "" or not second.remote.is_empty():
		return fail("Sign-out failed")
	print("Verified registration, sign-in, private save, auto-save, conflict, restore and sign-out")
	quit()


func fail(message):
	push_error(message)
	quit(1)
