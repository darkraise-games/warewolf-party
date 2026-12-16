extends Node
var destinations = {}
var walk_epoch = []
const Room = preload("res://nearby_room.gd")
var listener = TCPServer.new()
var clients = {}
var tickets = {}
var room
var data
var owner_key = Crypto.new().generate_random_bytes(24).hex_encode()


func open(host, port):
	data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	if not data or listener.listen(port, host) != OK:
		return ""
	return "ws://" + host + ":" + str(listener.get_local_port())


func stop():
	listener.stop()
	for ws in clients:
		ws.close()
	clients.clear()
	tickets.clear()
	room = null


func send(ws, msg):
	if ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		if ws.send_text(JSON.stringify(msg)) != OK:
			ws.close()


func _process(_delta):
	if not listener.is_listening():
		return
	if room and room.tick(Time.get_ticks_msec()):
		broadcast()
	if listener.is_connection_available():
		var tcp = listener.take_connection()
		if clients.size() < 18:
			var ws = WebSocketPeer.new()
			ws.outbound_buffer_size = 1048576
			ws.heartbeat_interval = 4
			if ws.accept_stream(tcp) == OK:
				clients[ws] = {
					"id": "",
					"hello": false,
					"listen": false,
					"muted": [],
					"since": Time.get_ticks_msec(),
					"count": 0,
					"window": 0
				}
		else:
			tcp.disconnect_from_host()
	for ws in clients.keys():
		var client = clients[ws]
		ws.poll()
		var now = Time.get_ticks_msec()
		if ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
			if not client.hello:
				client.hello = true
				send(ws, {"catalog": data.catalog, "pools": []})
			if now - client.window >= 1000:
				client.window = now
				client.count = 0
			while ws.get_available_packet_count():
				var bytes = ws.get_packet()
				client.count += 1
				if bytes.size() > 8192 or client.count > 100:
					ws.close()
					break
				var msg = JSON.parse_string(bytes.get_string_from_utf8())
				if msg is Dictionary:
					var error = handle(ws, client, msg)
					if error:
						send(ws, {"error": error})
		if (
			ws.get_ready_state() == WebSocketPeer.STATE_CLOSED
			or (not client.hello and now - client.since > 10000)
		):
			clients.erase(ws)
			if room and room.people.has(client.id):
				room.people[client.id].online = false
				room.advance()
				broadcast()


func seat(ws, client, id):
	client.id = id
	client.listen = false
	if id != "display":
		tickets[id] = Crypto.new().generate_random_bytes(24).hex_encode()
		send(ws, {"code": room.code, "ticket": tickets[id]})
	broadcast()


func leave(client):
	var id = client.id
	if room and id == "p0":
		room = null
		destinations.clear()
		tickets.clear()
		for ws in clients:
			if clients[ws].id:
				clients[ws].id = ""
				clients[ws].listen = false
				send(ws, {"left": true})
		return
	client.id = ""
	client.listen = false
	tickets.erase(id)
	destinations.erase(id)
	if room and room.people.has(id):
		if room.phase == "LOBBY":
			room.people.erase(id)
			room.maybe_start()
		else:
			room.people[id].bot = true
			room.advance()
		broadcast()


func broadcast():
	if walk_epoch != [room.match_no, room.rev]:
		walk_epoch = [room.match_no, room.rev]
		destinations.clear()
	for ws in clients:
		var client = clients[ws]
		if client.id:
			if client.get("rev") != room.rev or client.get("match") != room.match_no:
				client.listen = false
				client.rev = room.rev
				client.match = room.match_no
			var snapshot = room.snapshot(client.id)
			if not destinations.is_empty():
				snapshot.destinations = destinations
			send(ws, {"state": snapshot})
	voice()


func voice(speaker = "", audio = ""):
	for ws in clients:
		var client = clients[ws]
		var channel = room.channel(client.id)
		if not channel or not client.listen:
			continue
		var packet = {"code": room.code, "rev": room.rev, "match": room.match_no}
		if speaker:
			if client.id == speaker or speaker in client.muted or channel != room.channel(speaker):
				continue
			packet.voice = speaker
			packet.audio = audio
		else:
			packet.voicePeers = []
			for other in clients.values():
				if other.listen and room.channel(other.id) == channel:
					packet.voicePeers.append(other.id)
		send(ws, packet)


func handle(ws, client, msg):
	if room and room.tick(Time.get_ticks_msec()):
		broadcast()
	var kind = msg.get("type", "")
	var id = client.id
	if kind == "leave":
		var host = id == "p0"
		leave(client)
		if not host:
			send(ws, {"left": true})
		return ""
	if not id:
		if kind == "create":
			if msg.get("owner") != owner_key or room:
				return "Only the host can create this party."
			if (
				msg.get("solo") == true
				and msg.get("chapter", -1) != -1
				and not preload("res://costume.gd").valid_index(msg.chapter, data.catalog.guestStages)
			):
				return "Sign in to play this stage."
			var fresh = Room.new()
			var error = fresh.setup(data, msg)
			if error:
				return error
			room = fresh
			seat(ws, client, room.add_player(msg))
			return ""
		if not room or msg.get("code") != room.code:
			return "Village not found."
		if kind == "resume":
			var old = tickets.find_key(msg.get("ticket"))
			if not old or not room.people.has(old) or room.people[old].online:
				return "Seat unavailable."
			room.people[old].online = true
			room.maybe_start()
			seat(ws, client, old)
			return ""
		if room.solo:
			return "Village not found."
		if kind == "watch":
			seat(ws, client, "display")
			return ""
		if kind == "join" and room.phase == "LOBBY" and room.people.size() < room.seats:
			seat(ws, client, room.add_player(msg))
			return ""
		return "Seat unavailable."
	if kind == "listen" and msg.get("enabled") != true:
		client.listen = false
		voice()
		return ""
	if kind in ["listen", "voice", "walk"]:
		if id == "display" or msg.get("match") != room.match_no or msg.get("rev") != room.rev:
			return ""
		if kind == "walk":
			if room.paused or room.phase not in ["LOBBY", "DAY_DISCUSSION", "GAME_OVER"]:
				return ""
			var x = msg.get("x")
			var z = msg.get("z")
			if typeof(x) not in [TYPE_INT, TYPE_FLOAT] or typeof(z) not in [TYPE_INT, TYPE_FLOAT]:
				return ""
			var map = data.villages[room.village]
			if (
				not is_finite(x)
				or not is_finite(z)
				or x < -map.x
				or x > map.width - map.x
				or z < -map.z
				or z > map.depth - map.z
			):
				return ""
			destinations[id] = {"x": x, "z": z}
			for other in clients:
				if other != ws and clients[other].id:
					send(other, {"walk": id, "x": x, "z": z})
		elif msg.get("code") == room.code and room.channel(id):
			if kind == "listen":
				client.listen = true
				client.muted = msg.muted if msg.get("muted") is Array else []
				voice()
			elif client.listen and msg.get("audio") is String and msg.audio.length() == 2136:
				voice(id, msg.audio)
		return ""
	var error = room.command(id, msg)
	if error:
		return error
	if kind == "release":
		tickets.erase(msg.seat)
	if kind in ["rematch", "story_restart"]:
		room = room.rematch(kind == "story_restart")
	broadcast()
	return ""
