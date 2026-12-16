extends RefCounted

var game
var server
var url = ""
var transport = ""
var radio
var slots = 0
var pending = ""
var started = 0
var device = OS.has_feature("android")
const WifiInvite = preload("res://wifi_invite.gd")
var wifi_code = ""
var wifi_ip = ""
var remote = ""
var action = ""
var disconnected_at = 0


func addresses():
	var result = []
	for host in IP.get_local_addresses():
		if WifiInvite.prefix(host):
			result.append(host)
	return result


func panel(title, height = 652):
	game.wipe()
	game.mode = "lan"
	var col = game.panel(game.stage, 410, (900 - height) / 2, 620, height, 30)
	game.text(col, "MULTIPLAYER    /    THE HOLLOW", 16, game.GOLD)
	game.text(col, title, 33, game.CREAM, true)
	return col


func note(col, body):
	game.text(col, body, 18, game.MUTED, false, true)


func back():
	if transport in ["Wi-Fi", "Bluetooth"] or pending:
		shutdown()
	else:
		game.home()


func choose(intent = "host"):
	if OS.has_feature("web"):
		if intent == "host":
			game.configure(false)
		else:
			game.enter_code()
		return
	action = intent
	var col = panel("Host a party" if action == "host" else "Join a village", 564 if device else 500)
	game.text(col, "NEARBY", 15, game.MINT)
	note(col, "No internet needed. Keep the host in the game.")
	game.button(col, "Wi-Fi or hotspot", wifi, true)
	if device:
		game.button(col, "Bluetooth", bluetooth)
	game.space(col)
	game.text(col, "ONLINE", 15, game.MINT)
	note(col, "Play on a dedicated server.")
	game.button(col, "Online server", online.bind(intent))
	game.button(col, "Back", game.home)


func wifi():
	if action == "join":
		game.enter_code(true)
		return
	var col = panel("Wi-Fi or hotspot")
	note(
		col,
		"Connect everyone to the same trusted network or phone hotspot. Local Wi-Fi traffic is unencrypted."
	)
	var list = game.scroll(col)
	var options = addresses()
	if not options:
		note(list, "No private network found. Connect to Wi-Fi or enable a hotspot, then try again.")
	elif options.size() == 1:
		game.button(list, "Host a party", start.bind(options.front()), true)
	else:
		note(list, "Choose the network you share with your friends.")
		for host in options:
			game.button(list, game.t("Host on    %s") % host, start.bind(host), true)
	game.button(col, "Back", choose.bind(action))


func join_wifi(value, watch):
	var invite = WifiInvite.decode(value)
	if invite.is_empty():
		game.notice("Check the Wi-Fi room code and try again.")
		return
	stop()
	wifi_ip = invite.ip
	wifi_code = invite.code
	transport = "Wi-Fi"
	wait_for("ws://" + wifi_ip + ":17971", "wifi_watch" if watch else "wifi_join")


func party_code():
	return WifiInvite.invite(wifi_ip, game.code) if transport == "Wi-Fi" else game.code


func bluetooth():
	var col = panel("Bluetooth")
	note(
		col,
		"Pair each Android phone with the host in system settings. Each guest needs a different slot."
	)
	if Engine.has_singleton("AndroidRuntime") and Engine.has_singleton("JavaClassWrapper"):
		radio = Engine.get_singleton("JavaClassWrapper").wrap("com.hearthandhowl.game.BluetoothLink")
	var info = {"error": "Bluetooth is unavailable in this build."}
	if radio:
		info = JSON.parse_string(radio.devices(Engine.get_singleton("AndroidRuntime").getActivity()))
	if info.has("error"):
		note(col, info.error)
	elif action == "host":
		game.button(col, "Open Bluetooth party", start.bind("127.0.0.1", true), true)
	else:
		var slot = game.dropdown(col)
		for n in 5:
			slot.add_item(game.t("Guest slot %d") % (n + 1))
		var list = game.scroll(col)
		if not info.devices:
			note(list, "Pair with the host, then tap Refresh.")
		for entry in info.devices:
			game.button(
				list,
				entry.name,
				func():
					stop()
					var port = radio.dial(entry.address, slot.selected + 1)
					if not port:
						game.notice(radio.status())
						return
					transport = "Bluetooth"
					wait_for("ws://127.0.0.1:" + str(port), "join"),
				false,
				46,
				false
			)
	if action == "host" or info.has("error"):
		game.space(col)
	game.button(col, "Refresh", bluetooth)
	game.button(col, "Back", choose.bind(action))


func open(host, port):
	server = preload("res://nearby_host.gd").new()
	game.add_child(server)
	url = server.open(host, port)
	if not url:
		stop()
	return url


func start_private():
	stop()
	transport = "Offline"
	game.private_host = open("127.0.0.1", 0)
	return game.private_host


func start(host, bt = false):
	if not game.state.is_empty():
		return false
	var testing = "--smoke" in OS.get_cmdline_user_args() or "--capture" in OS.get_cmdline_user_args()
	if testing and host != "127.0.0.1":
		return false
	if not testing and not bt and not host in addresses():
		game.notice("That network is no longer available.")
		return false
	stop()
	transport = "Bluetooth" if bt else "Wi-Fi"
	wifi_ip = host if not bt else ""
	if not open(host, 0 if bt or testing else 17971):
		shutdown()
		game.notice("Could not open this address. Check the network or port.")
		return false
	if bt:
		slots = radio.listen(server.listener.get_local_port())
		if slots < 1:
			var error = radio.status()
			shutdown()
			game.notice(error)
			return false
	wait_for(url, "host")
	return true


func wait_for(target, intent):
	game.switch_host(target)
	pending = intent
	started = Time.get_ticks_msec()
	var col = panel("Connecting…")
	note(col, game.t("Waiting for %s.") % game.t(transport if transport else "the online server"))
	game.space(col)
	game.button(col, "Cancel", shutdown if not OS.has_feature("web") else game.home)


func connected():
	var intent = pending
	pending = ""
	match intent:
		"join":
			game.enter_code()
		"host":
			game.configure(false)
		"match":
			game.find_match()
		"wifi_join", "wifi_watch":
			game.send_packet(
				{
					"type": "watch" if intent == "wifi_watch" else "join",
					"code": wifi_code,
					"name": game.profile.name,
					"skin": game.profile.skin
				}
			)


func update():
	if transport in ["Bluetooth", "Wi-Fi"] and not server and not pending and not game.state.is_empty():
		if game.peer.get_ready_state() == WebSocketPeer.STATE_OPEN:
			disconnected_at = 0
		elif disconnected_at == 0:
			disconnected_at = Time.get_ticks_msec()
			game.notice("Connection lost. Trying to rejoin the party…")
		elif Time.get_ticks_msec() - disconnected_at > 35000:
			shutdown()
			game.notice("The nearby host stopped responding. You can join again from the menu.")
			return
	if pending and Time.get_ticks_msec() - started > 20000:
		var error = radio.status() if radio and transport == "Bluetooth" else ""
		shutdown()
		game.notice(error if error else "Could not connect. Check your connection and try again.")


func online(intent):
	if not remote:
		var col = panel("Find a match", 330)
		note(col, "Online play is unavailable. You can still play solo or nearby.")
		game.space(col)
		game.button(col, "Back", game.home)
		return
	stop()
	wait_for(remote, intent)


func status():
	if not transport:
		return "Connected"
	if offline_only():
		return "Solo ready" if remote else "Offline"
	return game.t("%s host" if server else "%s guest") % transport


func hint():
	if transport == "Bluetooth":
		return (
			game.t("Bluetooth   ·   Assign guests slots 1–%d. Keep the game open.") % slots
			if server
			else "Bluetooth   ·   Keep the game open."
		)
	if transport == "Wi-Fi":
		return "Share the Wi-Fi room code with friends on this network."
	return "Share the room code with your friends."


func running():
	return server and server.listener.is_listening()


func offline_only():
	return transport == "Offline"


func stop():
	wifi_ip = ""
	wifi_code = ""
	disconnected_at = 0
	pending = ""
	if radio:
		radio.stop()
	if server:
		server.stop()
		server.queue_free()
		server = null
	url = ""
	transport = ""


func shutdown():
	if OS.has_feature("web"):
		pending = ""
		game.home()
	else:
		game.switch_host(start_private())
