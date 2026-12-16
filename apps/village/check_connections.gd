extends SceneTree

const Invite = preload("res://wifi_invite.gd")
var failed = false
var game


class TestGame:
	extends "res://main.gd"
	var loopback = ""
	var destination = ""

	func save():
		pass

	# Keep real connection transitions and protocol messages on this machine.
	func switch_host(url):
		destination = url
		super.switch_host(url if lan.offline_only() else loopback)


func _initialize():
	run.call_deferred()


func check(ok, message):
	if not ok:
		failed = true
		push_error(message)


func wait_until(condition):
	var deadline = Time.get_ticks_msec() + 5000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	check(condition.call(), "Connection timed out in " + game.mode)


func edits():
	return game.stage.find_children("*", "LineEdit", true, false)


func run():
	for ip in ["10.0.0.1", "10.255.255.254", "172.16.0.2", "172.31.255.1", "192.168.8.10"]:
		var code = Invite.invite(ip, "01BEEF02")
		check(Invite.decode(code.to_lower()) == {"ip": ip, "code": "01BEEF02"}, "Bad invitation " + ip)
	check(
		Invite.prefix("8.8.8.8").is_empty() and Invite.decode("ZZZZZ-ABCD-1234").is_empty(),
		"Invalid network"
	)
	check(
		Invite.decode("ABC").is_empty() and Invite.decode("00000-ABCD-WXYZ").is_empty(), "Invalid code"
	)
	var host = preload("res://nearby_host.gd").new()
	root.add_child(host)
	game = TestGame.new()
	game.profile.address = "ws://obsolete.invalid"
	game.loopback = host.open("127.0.0.1", 0)
	root.add_child(game)
	await wait_until(func(): return not game.catalog.is_empty())
	check(not game.profile.has("address"), "Old server preference retained")
	check(
		game.cloud.origin == host.data.accountServer and game.lan.remote == host.data.onlineServer,
		"Wrong service"
	)
	check(
		game.cloud.origin.begins_with("https://") and game.lan.remote.begins_with("wss://"),
		"Missing beta origin"
	)
	game.cloud.open()
	check(edits().size() == 2, "Login should only ask for email and password")
	game.cloud.open(true)
	check(edits().size() == 3, "Unexpected registration field")
	game.home()
	for intent in ["match", "host", "join"]:
		if intent == "match":
			game.find_match()
		else:
			game.lan.choose(intent)
			game.lan.online(intent)
		check(game.destination == host.data.onlineServer, "Did not automatically select online service")
		await wait_until(func(): return game.lan.pending.is_empty())
		if intent == "match":
			check(game.mode == "matching" and edits().is_empty(), "Matchmaking requested address")
		elif intent == "host":
			check(game.mode == "setup", "Cannot host online")
		else:
			check(edits().size() == 1 and edits()[0].max_length == 8, "Expected just a room code")
		game.home()
		await wait_until(func(): return not game.catalog.is_empty())
		check(game.address == game.private_host and game.lan.offline_only(), "Offline play not restored")

	host.room = preload("res://nearby_room.gd").new()
	host.room.setup(host.data, {"solo": false})
	host.room.add_player({})
	for display in [false, true]:
		game.join_menu()
		game.lan.wifi()
		check(edits().size() == 1, "Wi-Fi requires more than one input")
		var code = Invite.invite("192.168.8.10", host.room.code)
		game.lan.join_wifi(code, display)
		check(game.destination == "ws://192.168.8.10:17971", "Wi-Fi address decoding")
		await wait_until(func(): return game.state.get("phase") == "LOBBY")
		check(game.state.get("display", false) == display, "Incorrect Wi-Fi seat")
		if not display:
			check(game.lan.party_code() == code, "Incomplete code in Wi-Fi lobby")
		game.lan.shutdown()
		await wait_until(func(): return not game.catalog.is_empty())
	host.stop()
	game.theme_music.stop()
	game.theme_music.stream = null
	if not failed:
		print(
			"Verified automatic online connections, account fields, offline return and Wi-Fi invitations"
		)
	quit(1 if failed else 0)
