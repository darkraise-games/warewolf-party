extends "res://ui.gd"
const PHASES = {
	"LOBBY": "The gathering",
	"NIGHT": "Nightfall",
	"CUPID_LINK": "The bond",
	"WITCH_ACTION": "The apothecary",
	"HUNTER_SHOT": "Last breath",
	"DAY_DISCUSSION": "Village council",
	"DAY_VOTING": "The trial",
	"GAME_OVER": "The reckoning"
}
var peer = WebSocketPeer.new()
var address = "ws://127.0.0.1:17971"
var ticket = ""
var code = ""
var catalog = {}
var state = {}
const VillageView = preload("res://village_view.gd")
var village_view = VillageView.new()
const Dress = preload("res://costume.gd")
var profile = {
	"name": "Aster",
	"skin": 0,
	"look": -1,
	"outfit": 0,
	"accessory": 0,
	"favorites": [],
	"won": 0,
	"played": 0,
	"mastery": {},
	"chapter": 0,
	"seals": [],
	"sound": true,
	"open_mic": false,
	"reduced": false,
	"economy": false,
	"awards": []
}
var mode = "home"
var tab = "Council"
var folded = false
var unread = 0
var more_actions = false
var knight_mode = false
var target = []
var notes = {}
var guesses = {}
var reveal = false
const Progress = preload("res://story_progress.gd")
const Firelight = preload("res://firelight.gd")
var firelight_journal = preload("res://firelight_journal.gd").new()
var story_page = 0
var story_room
var checking_story = false
var chapter = -1
var story_death = false
var next_chapter = -1
var caption
var caption_text
var deck = "classic"
var seats = 6
var difficulty = 1
var role = ""
const TURN_LENGTHS = [15, 30, 45, 60, 90, 120, 180, 300]
var turn_seconds = 60
var card_up = false
var village_id = 0
var atlas
var mini_globe
var explore = false
var custom = []
var game_sets = preload("res://game_sets.gd").new(self)
var retry = 0.0
var verifier
var connection_label
var last_score = ""
var last_error = ""
var waiting = false
var local_bridge
var local_play = false
var draft = ""
var compose
var covered = false
var phase_notice
var private_host = ""
var pools = []
var queue_labels = {}
var queue_counts = {}
var search_started = 0
var queue_clock
var queued = ""
var requeue = ""
var hud = preload("res://match_hud.gd").new(self)
var phase_clock
var phase_ends = 0
var cloud = preload("res://cloud.gd").new()
var sounds = preload("res://village_audio.gd").new()
var voice = preload("res://party_voice.gd").new()
var social = preload("res://social.gd").new()
var lan = preload("res://lan_host.gd").new()


func _ready():
	setup()
	lan.game = self
	social.setup(self)
	cloud.setup(self)
	if FileAccess.file_exists("user://village.json"):
		var saved = JSON.parse_string(FileAccess.get_file_as_string("user://village.json"))
		if saved is Dictionary:
			profile.merge(saved, true)
	profile.stars = Progress.ratings(profile)
	profile.chapter = profile.stars.size()
	profile.merge(Dress.appearance(profile), true)
	if not Dress.valid_slots(profile.favorites):
		profile.favorites = []
	if profile.get("hud_scale") in HUD_SCALES:
		hud_percent = int(profile.hud_scale)
	resize_hud()
	world = preload("res://world.gd").new()
	var quality = profile.get("quality", 0 if profile.economy else 1)
	profile.quality = int(quality) if Dress.valid_index(quality, VillageView.TIERS.size()) else 1
	world.geometry.detail = profile.quality
	village_view.attach(self, world, profile.quality)
	await world.ready
	position_hud()
	add_child(voice)
	world.picked.connect(pick)
	world.council.changed.connect(show_exchange)
	world.walked.connect(share_walk)
	world.examined.connect(search)
	world.reduced = profile.reduced
	apply_quality()
	profile.erase("address")
	if OS.has_feature("web"):
		address = str(JavaScriptBridge.eval("location.origin.replace(/^http/,'ws')"))
		local_bridge = JavaScriptBridge.get_interface("hollowLocal")
		if local_bridge:
			catalog = JSON.parse_string(local_bridge.catalog())
			language.set_catalog(catalog)
	var explicit_host = false
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--server="):
			address = arg.trim_prefix("--server=")
			explicit_host = true
	if not OS.has_feature("web") and not explicit_host:
		address = lan.start_private()
		if lan.server:
			lan.remote = lan.server.data.get("onlineServer", "")
	sounds.setup(self)
	set_audio(profile.sound)
	sounds.phase("HOME")
	home()
	connect_server()
	if "--smoke" in OS.get_cmdline_user_args() or "--capture" in OS.get_cmdline_user_args():
		verifier = preload("res://check.gd").new()
		verifier.run(self)


func _exit_tree():
	lan.stop()
	sounds.set_enabled(false)
	theme_music.stream = null


func save():
	var f = FileAccess.open("user://village.json", FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(profile))
		f.close()
		cloud.local_saved()


func connect_server():
	if local_bridge and not JavaScriptBridge.eval("navigator.onLine"):
		retry = 3.0
		return
	peer = WebSocketPeer.new()
	peer.inbound_buffer_size = 1048576
	peer.connect_to_url(address)
	retry = 2.5


func send_packet(msg):
	if msg.type == "create" and lan.server:
		msg.owner = lan.server.owner_key
	if msg.type in ["join", "create", "queue"]:
		msg.merge(Dress.appearance(profile), true)
		msg.guest = (social.install_key + address).sha256_text()
	if story_room:
		var answer = {}
		if msg.type == "leave":
			story_room = null
			answer.left = true
		elif msg.type == "walk":
			return true
		else:
			var error = story_room.command("p0", msg)
			if error:
				answer.error = error
			else:
				if msg.type in ["rematch", "story_restart"]:
					story_room = story_room.rematch(msg.type == "story_restart")
				answer.state = story_room.snapshot("p0")
		read_local.call_deferred(answer)
		return true
	if local_play:
		if msg.type == "walk":
			return true
		var answer = JSON.parse_string(local_bridge.request(JSON.stringify(msg)))
		read_local.call_deferred(answer)
		return true
	if peer.get_ready_state() != WebSocketPeer.STATE_OPEN:
		if msg.type != "walk":
			notice("Connecting to the village host…")
		return false
	return peer.send_text(JSON.stringify(msg)) == OK


func read_local(answer):
	waiting = false
	if answer.has("error"):
		last_error = answer.error
		notice(answer.error)
		if state.is_empty():
			local_play = false
	elif answer.has("left"):
		room_closed()
	else:
		accept(answer.state)


func command(msg):
	if waiting:
		return
	msg.match = state.get("match", 1)
	msg.rev = state.get("rev", 0)
	waiting = send_packet(msg)
	if waiting and msg.type in ["act", "ready", "next"]:
		sounds.cue("choose")


func share_walk(x, z):
	if state.is_empty() or state.solo or state.phase not in ["LOBBY", "DAY_DISCUSSION", "GAME_OVER"]:
		return
	send_packet({"type": "walk", "match": state.match, "rev": state.rev, "x": x, "z": z})


func search(place):
	var revision = state.rev
	while waiting and state.get("rev") == revision:
		await get_tree().process_frame
	if state.get("canSearch", false) and state.rev == revision and not state.paused:
		command({"type": "search", "place": place})


func update_clock():
	var seconds = hud.ticker()
	var stamp = "%02d:%02d" % [seconds / 60, seconds % 60]
	if phase_clock.text != stamp:
		phase_clock.text = stamp
		var urgent = state.has("remainingMs") and seconds <= 10
		phase_clock.add_theme_color_override("font_color", Color("ff965f") if urgent else CREAM)


func _process(delta):
	sounds.tick(delta, voice.audio)
	lan.update()
	if is_instance_valid(queue_clock):
		var seconds = int((Time.get_ticks_msec() - search_started) / 1000)
		queue_clock.text = "%02d:%02d" % [seconds / 60, seconds % 60]
	if is_instance_valid(phase_clock) and phase_clock.is_inside_tree():
		update_clock()
	if local_play:
		return
	peer.poll()
	if peer.get_ready_state() == WebSocketPeer.STATE_CLOSED:
		waiting = false
		if lan.url != "" and not lan.running():
			lan.shutdown()
			notice("Hosting ended. Check your connection.")
			return
		if voice.room_code != "":
			voice.reset()
		pools = []
		if not queued.is_empty():
			home()
			notice("Search ended when the host disconnected.")
		retry -= delta
		if retry <= 0:
			connect_server()
		if is_instance_valid(connection_label):
			connection_label.text = t("Solo ready" if local_bridge else "Reconnecting…")
		return
	while peer.get_available_packet_count() > 0:
		var msg = JSON.parse_string(peer.get_packet().get_string_from_utf8())
		if not msg is Dictionary:
			continue
		if msg.has("poolCounts"):
			queue_counts = msg.poolCounts
			if mode == "matching":
				show_counts()
		if msg.has("catalog"):
			social.challenge = msg.get("challenge", "")
			catalog = msg.catalog
			language.set_catalog(catalog)
			pools = msg.get("pools", [])
			if lan.pending:
				lan.connected()
			if mode == "ranked":
				social.open_ranked()
			if mode == "matching":
				find_match()
			if is_instance_valid(connection_label):
				connection_label.text = t(lan.status())
			if ticket != "":
				send_packet({"type": "resume", "code": code, "ticket": ticket})
			elif state.get("display", false):
				send_packet({"type": "watch", "code": state.code})
		elif msg.has("notice"):
			notice(msg.notice)
		elif msg.has("pools"):
			pools = msg.pools
			if mode in ["matching", "ranked"]:
				find_match()
		elif msg.has("leaders"):
			if mode == "ranked":
				social.receive_board(msg)
		elif msg.has("ticket"):
			ticket = msg.ticket
			code = msg.code
			queued = ""
		elif msg.get("queue") is Dictionary:
			show_search(msg.queue)
		elif msg.has("voice") or msg.has("voicePeers"):
			voice.receive(msg)
		elif msg.has("walk"):
			world.route(msg.walk, Vector3(msg.x, 0, msg.z))
		elif msg.has("error"):
			waiting = false
			last_error = msg.error
			if not queued.is_empty():
				home()
			if lan.wifi_code and state.is_empty():
				lan.shutdown()
			elif (
				msg.error in ["Seat unavailable.", "Village not found."]
				and (ticket != "" or state.get("display", false))
			):
				ticket = ""
				lan.back()
			notice(msg.error)
		elif msg.has("left"):
			room_closed()
		elif msg.has("state"):
			waiting = false
			accept(msg.state)


func _notification(what):
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_instance_valid(world):
		world.rig.cancel()
	if is_instance_valid(voice) and voice.is_node_ready():
		if what in [NOTIFICATION_APPLICATION_FOCUS_OUT, NOTIFICATION_APPLICATION_PAUSED]:
			voice.focused = false
			voice.suspend()
		elif what in [NOTIFICATION_APPLICATION_FOCUS_IN, NOTIFICATION_APPLICATION_RESUMED]:
			voice.focused = true
			if peer.get_ready_state() == WebSocketPeer.STATE_OPEN:
				voice.refresh()
	if (
		what == NOTIFICATION_APPLICATION_FOCUS_OUT
		and not state.is_empty()
		and not state.solo
		and state.phase not in ["LOBBY", "GAME_OVER"]
	):
		covered = true
		reveal = false
		card_up = false
		draw_match()


func camera_enabled():
	if is_instance_valid(atlas):
		return false
	return (
		is_instance_valid(world)
		and (
			world.previewing
			or world.touring
			or (
				mode == "game"
				and not (
					covered
					or reveal
					or social.roster
					or hud.menu
					or hud.options
					or is_instance_valid(voice.dialog)
					or world.paused
				)
			)
		)
	)


func _input(event):
	if is_instance_valid(atlas) and event is InputEventKey and event.pressed and not event.echo:
		if event.keycode in [KEY_LEFT, KEY_RIGHT]:
			atlas.step(-1 if event.keycode == KEY_LEFT else 1)
			get_viewport().set_input_as_handled()
			return
	if camera_enabled():
		world.rig.track(self, event)


func _unhandled_input(event):
	if mode == "firelight":
		if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
			close_firelight()
		return
	if story_death:
		return
	if is_instance_valid(atlas):
		if event is InputEventKey and event.pressed and not event.echo:
			match event.keycode:
				KEY_ESCAPE, KEY_G:
					atlas.dismiss()
		return
	if (
		(world.touring or world.previewing)
		and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_G
	):
		open_atlas(stage.find_child("VillagePicker", true, false))
		return
	if event is InputEventMouseMotion and world and world.input_enabled and world.focus_names:
		world.hovered = world.actor_at(village_view.render_point(event.position))
	if (
		event is InputEventKey
		and event.pressed
		and not event.echo
		and event.keycode == KEY_E
		and not social.roster
	):
		if (
			not get_viewport().gui_get_focus_owner() is LineEdit
			and world.input_enabled
			and state.get("canSearch", false)
		):
			world.inspect_nearby()
		return
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		if game_sets.busy:
			return
		if mode in ["set_editor", "set_library"]:
			game_sets.back()
		elif mode == "cloud" and cloud.return_to in ["set_editor", "set_library"]:
			if not cloud.busy:
				cloud.close()
		elif social.roster:
			social.close()
		elif hud.options:
			match_settings()
		elif hud.menu:
			hud.menu = false
			draw_match()
		elif reveal:
			reveal = false
			draw_match()
		elif mode == "game" and (hud.expanded or tab != "Council"):
			hud.expanded = false
			tab = "Council"
			more_actions = false
			draw_match()
		elif not queued.is_empty():
			leave()
		elif state.is_empty():
			lan.back()
		else:
			reveal = false
			draw_match()
	elif camera_enabled():
		world.rig.begin(self, event)


func wipe():
	atlas = null
	mini_globe = null
	if is_instance_valid(world):
		if not camera_enabled():
			world.rig.cancel()
		if world.touring:
			reset_tour_player()
		if world.touring or world.previewing:
			world.touring = false
			world.previewing = false
			world.input_enabled = false
			world.rig.reset(world)
	super.wipe()


func language_picker():
	world.update_language(language)
	var box = Hearth.panel(panel(stage, 973, 38, 213, 72, 12), 12)
	pin(box.get_parent(), Vector2(1, -1))
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	var line = row(box)
	emblem(line, "globe", MINT, 24)
	var picker = dropdown(line, 44, 19)
	picker.name = "Language"
	picker.tooltip_text = t("Language")
	for id in language.LANGUAGES:
		picker.add_item(language.LANGUAGES[id])
	picker.select(language.LANGUAGES.keys().find(language.code))
	picker.item_selected.connect(
		func(index):
			language.select(language.LANGUAGES.keys()[index], true)
			language.set_catalog(catalog)
			home()
	)


func wardrobe():
	wipe()
	mode = "wardrobe"
	var card = preload("res://traveler_card.gd").new()
	card.dressing_room(self)


func home(keep_connection = false):
	sounds.phase("HOME")
	# Leaving the online menus restores the local authority for solo and Story.
	if not keep_connection and private_host and not lan.transport:
		lan.shutdown()
		return
	hud.options = false
	world.paused = false
	hud.clear_portraits()
	hud.menu = false
	hud.expanded = false
	social.roster = false
	voice.reset()
	wipe()
	local_play = false
	var preview = []
	for i in range(8):
		preview.append({"id": "demo" + str(i), "alive": true, "name": "", "skin": i})
	language_picker()
	preview[0].merge(Dress.appearance(profile), true)
	for i in range(1, preview.size()):
		preview[i].outfit = i % 6
		preview[i].accessory = i % 4
	mode = "home"
	queued = ""
	requeue = ""
	state = {}
	covered = false
	ticket = ""
	target = []
	reveal = false
	chapter = -1
	story_death = false
	story_room = null
	next_chapter = -1
	world.input_enabled = false
	world.wide_view = false
	world.set_menu_camera(true)
	world.campfire.set_stage(-1)
	world.show_state(
		{"phase": "HOME", "players": preview, "rev": -1, "me": "demo0", "village": village_id}
	)
	var village_map = preload("res://home_map.gd").new()
	village_map.build(self)
	var traveler = row(stage, 10)
	traveler.position = Vector2(34, 30)
	pin(traveler, Vector2(-1, -1))
	var profile_button = Hearth.button(button(traveler, "", settings, false, 96))
	profile_button.custom_minimum_size.x = 309
	profile_button.tooltip_text = t("Traveler settings")
	hud.prepare_portraits(preview.slice(0, 1))
	if hud.portraits.has("demo0"):
		Hearth.image(
			profile_button, preload("res://hearth/hud/disc.svg"), Vector2(-9, -7), Vector2(112, 112)
		)
		Hearth.image(profile_button, hud.portraits.demo0, Vector2(-14, -14), Vector2(122, 122))
	else:
		var badge = Hearth.portrait(profile_button, profile, 88, world.CLOAKS)
		badge.position = Vector2(6, 3)
	var name_tag = plain_text(profile_button, profile.name, 26, CREAM, true)
	name_tag.position = Vector2(111, 11)
	name_tag.size = Vector2(171, 35)
	name_tag.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	name_tag.clip_text = true
	name_tag.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var victories = text(profile_button, t("%d victories") % profile.won, 17, GOLD)
	victories.position = Vector2(112, 46)
	victories.size = Vector2(168, 30)
	victories.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	for item in [name_tag, victories]:
		item.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var gear = hud.disc("Settings", "settings", settings, 363, 92, 77)
	gear.name = "HomeSettings"
	pin(gear, Vector2(-1, -1))
	var login = Hearth.button(
		button(
			stage,
			"Sign in" if cloud.token.is_empty() else "My account",
			cloud.enter.bind("home"),
			false,
			56
		),
		false,
		0,
		"people",
		24
	)
	Hearth.fit(login, 20, 134)
	login.size = Vector2(201, 60)
	login.position = Vector2(1203, 44)
	pin(login, Vector2(1, -1))
	var host = hud.disc("Find a match", "globe", find_match, 35, 70, 828)
	pin(host, Vector2(-1, 1))
	connection_label = text(stage, lan.status(), 15, CREAM)
	connection_label.position = Vector2(113, 812)
	connection_label.size = Vector2(200, 34)
	connection_label.clip_text = true
	connection_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	connection_label.add_theme_constant_override("outline_size", 5)
	pin(connection_label, Vector2(-1, 1))
	var tour = Hearth.button(
		button(stage, "Village tour", village_tour, false, 74), false, 22, "map", 34
	)
	tour.size = Vector2(248, 74)
	tour.position = Vector2(1156, 792)
	pin(tour, Vector2(1, 1))


func village_tour():
	wipe()
	mode = "tour"
	world.touring = true
	world.input_enabled = true
	world.rig.panorama(world)
	village_picker()
	var back = Hearth.button(button(stage, "Back", home, false, 70), false, 22, "prev", 26)
	back.position = Vector2(1204, 37)
	back.size = Vector2(192, 70)
	pin(back, Vector2(1, -1))
	var tips = hud.center(
		stage,
		t("Tap to walk  ·  Drag to pan  ·  Pinch or scroll to zoom"),
		Vector2(214, 802),
		Vector2(1012, 68),
		21
	)
	tips.add_theme_color_override("font_outline_color", Color("2b1923"))
	tips.add_theme_constant_override("outline_size", 7)
	pin(tips, Vector2.DOWN)


func reset_tour_player():
	var player = world.actors[world.main_id]
	player.node.position = player.home
	player.path.clear()
	player.goal = player.home
	player.speed = 0
	player.roaming = false
	world.keyboard_walk = false
	world.cancel_route()


func select_village(index, picker):
	village_id = wrapi(index, 0, world.land.MAPS.size())
	picker.select(village_id)
	if is_instance_valid(mini_globe):
		mini_globe.focus(village_id, profile.reduced)
	world.land.select(village_id)
	sounds.phase("TOUR", world.land.map.name)
	if world.touring:
		reset_tour_player()
	world.rig.panorama(world)


func village_picker():
	sounds.phase("TOUR", world.land.MAPS[village_id].name)
	world.light_level = 1.0
	var col = Hearth.panel(panel(stage, 34, 35, 664, 98, 18), 18)
	pin(col.get_parent(), Vector2(-1, -1))
	var line = row(col, 10)
	var picker = dropdown(line, 58, 19)
	picker.name = "VillagePicker"
	picker.fit_to_longest_item = false
	picker.get_popup().max_size = Vector2i(0, 480)
	for i in world.land.MAPS.size():
		var plan = world.land.MAPS[i]
		picker.add_item(
			"%02d    ·    %s    ·    %d × %d" % [i + 1, t(plan.name), plan.width, plan.depth]
		)
	picker.select(village_id)
	picker.item_selected.connect(select_village.bind(picker))
	var prev = button(line, "", func(): select_village(village_id - 1, picker), false, 58)
	line.move_child(prev, 0)
	var next = button(line, "", func(): select_village(village_id + 1, picker), false, 58)
	for b in [prev, next]:
		Hearth.button(b, false, 0, "prev" if b == prev else "next", 27)
		b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		b.custom_minimum_size.x = 69
		b.tooltip_text = t("Previous village" if b == prev else "Next village")
		b.accessibility_name = b.tooltip_text
	camera_controls()
	var travel = button(stage, "", open_atlas.bind(picker), false, 178, false, false)
	travel.name = "OpenAtlas"
	travel.accessibility_name = t("World map")
	travel.size = Vector2(198, 178)
	travel.position = Vector2(20, 708)
	pin(travel, Vector2(-1, 1))
	for style in ["normal", "hover", "pressed"]:
		travel.add_theme_stylebox_override(style, StyleBoxEmpty.new())
	mini_globe = preload("res://world_globe.gd").new()
	mini_globe.build(travel, world.land.MAPS, 140, village_id)
	mini_globe.position = Vector2(29, 0)
	var label = Button.new()
	label.text = t("World map")
	travel.add_child(label)
	Hearth.button(label, false, 17)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.focus_mode = Control.FOCUS_NONE
	label.position = Vector2(0, 128)
	label.size = Vector2(198, 51)
	Hearth.fit(label, 18, 166)
	travel.mouse_entered.connect(func(): label.modulate = Color(1.25, 1.22, 1.14))
	travel.mouse_exited.connect(func(): label.modulate = Color.WHITE)


func open_atlas(picker):
	if is_instance_valid(atlas) or not is_instance_valid(picker):
		return
	atlas = preload("res://world_atlas.gd").new()
	atlas.build(self, picker)


func camera_controls():
	var controls = [
		["Zoom in", "plus", "in"],
		["Zoom out", "minus", "out"],
		["Change view", "eye", "view"],
		["Rotate view", "orbit", "rotate"],
		["Follow player", "aim", "follow"],
		["Village map", "map", "map"],
		["Campfire view", "fire", "reset"]
	]
	var y = 248 if mode == "game" else 210
	for item in controls:
		if item[2] == "follow" and (world.previewing or not world.actors.has(world.main_id)):
			continue
		var b = hud.disc(item[0], item[1], world.rig.action.bind(world, item[2]), 28, 66, y)
		pin(b, Vector2(-1, -1))
		y += 66 if mode == "game" else 72


func quick_hunt():
	deck = "quick"
	seats = 5
	configure(true)


func play_menu():
	wipe()
	mode = "play"
	var col = Hearth.panel(panel(stage, 854, 132, 520, 636, 32), 32)
	Hearth.fit(text(col, "Play", 42, GOLD, true), 42, 420)
	space(col)
	Hearth.button(button(col, "Play solo", func(): configure(true), true, 86), true, 30, "fire", 46)
	Hearth.button(button(col, "Quick Hunt   ·   3–5", quick_hunt, false, 78), false, 23, "wolf", 38)
	Hearth.button(button(col, "Host a party", host_party, false, 78), false, 24, "plus", 32)
	Hearth.button(button(col, "Join a village", join_menu, false, 78), false, 24, "join", 32)
	space(col)
	button(col, "Back", home)


func host_party():
	lan.choose("host")


func find_match():
	if lan.transport:
		lan.online("match")
		return
	wipe()
	mode = "matching"
	queue_labels.clear()
	var col = panel(stage, 837, 58, 558, 784, 26)
	var title = row(col)
	emblem(title, "globe", GOLD, 24)
	text(title, "ONLINE    /    MATCHMAKING", 16, GOLD)
	Hearth.fit(text(col, "Find a match", 36, CREAM, true), 36, 494)
	if pools.is_empty():
		text(col, "Matchmaking is closed on this server.", 18, MUTED, false, true)
	else:
		text(col, "Human players only. Full tables start automatically.", 17, MUTED, false, true)
		for pool in pools:
			if pool.deck == "ranked":
				var ranked = button(col, "Ranked Classic   ·   Standings", social.open_ranked)
				illustrated(ranked, "star")
				continue
			var wrap = column(frame(col, "183848", "3d5a63", 12), 6)
			var line = row(wrap, 12)
			var icon = (
				{"classic": "moon", "quick": "flame", "crossroads": "map", "twilight": "bell"}
				. get(pool.deck, "people")
			)
			emblem(line, icon, MINT, 33)
			var details = column(line, 3)
			text(details, pool.title, 22, CREAM, true)
			queue_labels[pool.deck] = text(details, "", 15, MUTED)
			var join = button(line, "Join", search_match.bind(pool.deck), true, 49)
			join.size_flags_horizontal = Control.SIZE_SHRINK_END
			join.custom_minimum_size.x = 96
		show_counts()
	space(col)
	button(col, "Back", home)


func show_counts():
	for pool in pools:
		if is_instance_valid(queue_labels.get(pool.deck)):
			queue_labels[pool.deck].text = (
				t("%d seats    ·    %d waiting") % [pool.seats, queue_counts.get(pool.deck, 0)]
			)


func search_match(kind, permit = ""):
	if not queued.is_empty():
		return
	if send_packet({"type": "queue", "deck": kind, "skin": profile.skin, "pass": permit}):
		queued = kind
		search_started = Time.get_ticks_msec()
		mode = "searching"
		wipe()
		var col = panel(stage, 866, 274, 518, 288, 28)
		text(col, "Joining the queue…", 29, GOLD, true)
		space(col)
		button(col, "Cancel search", leave)


func show_search(queue):
	if queued != queue.deck:
		return
	wipe()
	var cast = []
	for i in range(int(queue.count)):
		cast.append(
			{
				"id": "q%d" % i,
				"name": t("You" if i == 0 else "Waiting"),
				"alive": true,
				"skin": profile.skin if i == 0 else i % 12
			}
		)
	cast[0].merge(Dress.appearance(profile), true)
	world.show_state({"phase": "LOBBY", "players": cast, "rev": 0, "me": "q0"})
	var col = panel(stage, 867, 215, 520, 465, 30)
	text(col, t("FINDING PLAYERS    /    %s") % t(queue.title).to_upper(), 16, GOLD)
	text(col, t("%d of %d at the fire") % [queue.count, queue.seats], 31, CREAM, true)
	chips(col, queue.seats, queue.count)
	var timing = row(col)
	emblem(timing, "timer", MINT)
	queue_clock = text(timing, "00:00", 21, MINT)
	text(timing, "Searching", 18, MUTED)
	text(col, "Your role appears when the table fills.", 18, MUTED, false, true)
	space(col)
	button(col, "Cancel search", leave)


func switch_host(url):
	address = url
	waiting = false
	last_error = ""
	peer.close()
	catalog = {}
	pools = []
	connect_server()
	home(true)


func apply_quality():
	profile.economy = profile.quality == 0
	world.economy = profile.economy
	world.sun.shadow_enabled = not profile.economy
	village_view.configure(profile.quality)
	if world.geometry.detail != profile.quality:
		world.geometry.detail = profile.quality
		world.geometry.refresh(world)


func set_quality(index):
	profile.quality = index
	apply_quality()
	if mode == "game":
		save()
		if state.phase not in ["LOBBY", "GAME_OVER"]:
			hud.prepare_portraits()
	else:
		settings()


func set_hud_scale(index):
	hud_percent = HUD_SCALES[index]
	profile.hud_scale = hud_percent
	resize_hud()
	if mode == "game":
		save()


func graphics_settings(col):
	var controls = row(col, 14)
	var quality_col = column(controls, 6)
	text(quality_col, "RENDER QUALITY", 15, GOLD)
	var quality = dropdown(quality_col, 46)
	quality.name = "RenderQuality"
	for level in VillageView.TIERS:
		quality.add_item(language.words.get("quality." + level, t(level)))
	quality.select(profile.quality)
	quality.item_selected.connect(set_quality)
	var size_col = column(controls, 6)
	text(size_col, "HUD SCALE", 15, GOLD)
	var picker = dropdown(size_col, 46)
	picker.name = "HudScale"
	for percent in HUD_SCALES:
		picker.add_item(str(percent) + "%")
	picker.select(HUD_SCALES.find(hud_percent))
	picker.item_selected.connect(set_hud_scale)
	text(col, "HUD size is limited to fit this window.", 15, MUTED, false, true)


func match_settings():
	hud.options = not hud.options
	draw_match()


func options_panel():
	var col = Hearth.panel(panel(overlay(), 417, 170, 606, 560, 32), 32)
	Hearth.fit(text(col, "Settings", 38, GOLD, true), 38, 520)
	graphics_settings(col)
	voice.mode_picker(col)
	space(col)
	button(
		col,
		t("Music & sound    %s") % t("On" if sound_on else "Off"),
		func():
			toggle_audio()
			profile.sound = sound_on
			save()
	)
	button(
		col,
		t("Reduced motion    %s") % t("On" if world.reduced else "Off"),
		func():
			world.reduced = not world.reduced
			profile.reduced = world.reduced
			save()
			draw_match()
	)
	if not state.solo and not state.paused:
		text(col, "Multiplayer continues while settings are open.", 16, MINT, false, true)
	space(col)
	button(col, "Back", match_settings, true, 58).name = "CloseOptions"


func settings():
	wipe()
	mode = "profile"
	var card = preload("res://traveler_card.gd").new()
	card.setup(self, profile, true)
	var col = panel(stage, 799, 38, 536, 824, 28)
	Hearth.fit(text(col, "Traveler settings", 33, CREAM, true), 33, 470)
	var edit = field(col, "Display name", profile.name, 14)
	edit.text_changed.connect(
		func(t):
			profile.name = t.strip_edges().left(14)
			card.rename_traveler(profile.name)
	)
	button(
		col,
		"Wardrobe",
		func():
			if profile.name == "":
				profile.name = "Aster"
			save()
			wardrobe()
	)
	button(
		col,
		t("Music & sound    %s") % t("On" if sound_on else "Off"),
		func():
			set_audio(not sound_on)
			profile.sound = sound_on
			settings()
	)
	button(
		col,
		t("Reduced motion    %s") % t("On" if world.reduced else "Off"),
		func():
			world.reduced = not world.reduced
			profile.reduced = world.reduced
			settings()
	)
	graphics_settings(col)
	voice.mode_picker(col)
	text(col, "MASTERY    /    AWARDS", 15, GOLD)
	var list = scroll(col)
	if profile.mastery.is_empty() and profile.awards.is_empty():
		text(list, "Win your first match to earn a badge.", 17, MUTED)
	for k in profile.mastery:
		text(list, t("%s   ·   %d wins") % [t(k), profile.mastery[k]], 18, CREAM)
	for k in profile.awards:
		text(list, "+  " + t(k), 18, GOLD)
	button(col, "Account & cloud saves", cloud.enter.bind("profile"))
	button(
		col,
		"Save traveler",
		func():
			if profile.name == "":
				profile.name = "Aster"
			save()
			home(),
		true
	)


func close_firelight():
	if state.is_empty():
		chapters(story_page)
	else:
		mode = "game"
		draw_match()


func chapters(selected = -1):
	if not catalog.has("guestStages"):
		notice("Connect to an updated village host to play the campaign.")
		return
	wipe()
	mode = "story"
	story_page = clampi(
		int(profile.chapter) if selected < 0 else selected, 0, catalog.chapters.size() - 1
	)
	var book = preload("res://story_map.gd").new()
	book.open(self)


func start_chapter(index):
	if (
		not state.is_empty()
		or checking_story
		or index > profile.chapter
		or index < 0
		or index >= catalog.chapters.size()
	):
		return
	story_page = index
	if index < catalog.guestStages:
		chapter = index
		create(true)
		return
	if cloud.token.is_empty():
		cloud.enter("story")
		return
	# Use the account service directly. No account credentials go to a party host.
	checking_story = true
	var source = stage.find_child("StoryBook", true, false)
	var session = cloud.token
	notice("Checking sign-in…")
	var reply = await cloud.request("traveler", HTTPClient.METHOD_GET)
	checking_story = false
	if not is_instance_valid(source) or not source.is_inside_tree() or story_page != index:
		return
	if cloud.token.is_empty():
		cloud.enter("story")
		return
	if session != cloud.token or not cloud.valid_save(reply):
		notice(cloud.status)
		return
	# The private solo rules run on the device, also when connected to a remote host.
	var room = preload("res://nearby_room.gd").new()
	var data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	var error = room.setup(data, {"chapter": index, "solo": true})
	if error:
		notice(error)
		return
	room.add_player(profile)
	chapter = index
	story_room = room
	local_play = true
	code = room.code
	read_local({"state": room.snapshot("p0")})


func book_after_match():
	next_chapter = -2
	leave()


func advance_story():
	next_chapter = chapter + 1
	leave()


func room_closed():
	var follow = next_chapter
	var again = requeue
	if (
		lan.transport in ["Bluetooth", "Wi-Fi"]
		and not state.get("solo", false)
		and not "--smoke" in OS.get_cmdline_user_args()
		and not "--capture" in OS.get_cmdline_user_args()
	):
		lan.shutdown()
		return
	home(not again.is_empty())
	if follow == -2:
		chapters(story_page)
	elif follow >= 0:
		chapters(follow)
		start_chapter(follow)
	elif again == "ranked":
		social.open_ranked()
	elif not again.is_empty():
		search_match(again)


func join_menu():
	lan.choose("join")


func enter_code(wifi = false):
	wipe()
	var col = panel(stage, 428, 268, 584, 364)
	Hearth.fit(text(col, "Find your party", 32, CREAM, true), 32, 530)
	if wifi:
		text(col, "Enter the Wi-Fi room code from the host.", 18, MUTED, false, true)
	else:
		text(col, "Enter the eight characters from the host.", 18, MUTED)
	var edit = field(col, "Room code", "", 15 if wifi else 8)
	button(
		col,
		"Join village",
		func():
			if wifi:
				lan.join_wifi(edit.text, false)
				return
			send_packet(
				{
					"type": "join",
					"code": edit.text.strip_edges().to_upper(),
					"name": profile.name,
					"skin": profile.skin
				}
			),
		true
	)
	button(
		col,
		"Open shared display",
		func():
			if wifi:
				lan.join_wifi(edit.text, true)
			else:
				send_packet({"type": "watch", "code": edit.text.strip_edges().to_upper()})
	)
	button(col, "Back", lan.back)


func configure(solo):
	if catalog.is_empty():
		notice("Waiting for the village. Try again shortly.")
		return
	wipe()
	mode = "setup"
	world.previewing = true
	world.rig.panorama(world)
	village_picker()
	var outer = panel(stage, 869, 35, 526, 830, 25)
	outer.add_theme_constant_override("separation", 7)
	Hearth.fit(text(outer, "Solo village" if solo else "Private party", 34, CREAM, true), 34, 469)
	var col = scroll(outer)
	col.add_theme_constant_override("separation", 7)
	text(col, "Custom game set" if deck == "custom" else "Built-in game sets", 16, GOLD)
	var chooser = dropdown(col, 46, 20)
	chooser.name = "GameSet"
	chooser.fit_to_longest_item = false
	chooser.get_popup().max_size = Vector2i(0, 480)
	var current = {}
	for d in catalog.decks:
		chooser.add_item(t(d.name))
		if d.id == deck:
			chooser.select(chooser.item_count - 1)
			current = d
	chooser.add_item(game_sets.active_name if game_sets.active_name else t("Custom deck"))
	if deck == "custom":
		current = {"min": 6}
		chooser.select(chooser.item_count - 1)
		if custom.is_empty():
			custom = game_sets.built_in("classic", clampi(seats, 6, int(catalog.maxSeats)))
		seats = custom.size()
	chooser.item_selected.connect(
		func(i):
			if i == catalog.decks.size() and custom.is_empty():
				game_sets.begin(solo)
				return
			deck = catalog.decks[i].id if i < catalog.decks.size() else "custom"
			role = ""
			configure(solo)
	)
	seats = clampi(seats, int(current.min), 5 if deck == "quick" else int(catalog.get("maxSeats", 12)))
	var tools = row(col)
	var edit = button(tools, "Customize" if deck != "quick" else "New set", game_sets.begin.bind(solo))
	edit.name = "CustomizeSet"
	button(tools, "My sets", game_sets.browse.bind(solo)).name = "MySets"
	if deck == "quick":
		text(col, "One wolf. One ballot. Ties favor the wolf.", 18, MUTED)
	elif deck == "custom":
		text(col, t("   %d seats   ").strip_edges() % seats, 19, MINT)
		game_sets.balance_summary(col, custom, explore)
		plain_text(col, game_sets.summary(custom), 16, CREAM, false, true)
	else:
		var ids = current.roles[seats]
		var featured = ids.filter(func(id): return id not in ["VILLAGER", "WEREWOLF"])
		var strip = row(frame(col, "173342", "3a525a", 9))
		for id in featured.slice(0, 4):
			var pic = TextureRect.new()
			pic.texture = load("res://art/" + id.to_lower() + ".png")
			pic.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
			pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
			pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			pic.custom_minimum_size = Vector2(45, 62)
			strip.add_child(pic)
		var hint = text(
			strip, ", ".join(featured.map(func(id): return t(id.capitalize()))), 16, CREAM, false, true
		)
		hint.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	if deck != "custom":
		var count_row = row(col)
		button(
			count_row,
			"−",
			func():
				seats -= 1
				role = ""
				configure(solo)
		)
		text(count_row, t("   %d seats   ") % seats, 22, CREAM, true)
		button(
			count_row,
			"+",
			func():
				seats += 1
				role = ""
				configure(solo)
		)
	if deck != "quick" and solo:
		text(col, "YOUR ROLE", 16, GOLD)
		var pick_role = dropdown(col, 44)
		pick_role.fit_to_longest_item = false
		pick_role.add_item(t("Random deal"))
		var options = []
		for id in (custom if deck == "custom" else current.roles[seats]):
			if not options.has(id):
				options.append(id)
				pick_role.add_item(t(id.capitalize()))
				if id == role:
					pick_role.select(pick_role.item_count - 1)
		if role not in options:
			role = ""
		pick_role.item_selected.connect(func(i): role = "" if i == 0 else options[i - 1])
	else:
		role = ""
	if not solo:
		var timing = row(col)
		text(timing, "Time per turn", 18, GOLD)
		var limit = dropdown(timing, 44)
		limit.name = "TurnLength"
		for seconds in TURN_LENGTHS:
			limit.add_item(t("%d seconds") % seconds)
		limit.select(TURN_LENGTHS.find(turn_seconds))
		limit.item_selected.connect(func(i): turn_seconds = TURN_LENGTHS[i])
	text(col, "BOT REASONING", 16, GOLD)
	var levels = row(col)
	for i in range(3):
		button(
			levels,
			["Casual", "Clever", "Ruthless"][i],
			func():
				difficulty = i
				configure(solo),
			i == difficulty
		)
	if deck != "quick":
		button(
			col,
			t("Explore for tracks   ·   %s") % t("On" if explore else "Off"),
			func():
				explore = not explore
				configure(solo)
		)
		text(
			col,
			(
				"Search a landmark each dawn for tracks."
				if explore
				else "Find the pack through claims and votes."
			),
			17,
			MUTED,
			false,
			true
		)
	text(col, "Bots fill open seats.", 17, MINT, false, true)
	button(outer, "Enter village", create.bind(solo), true, 52)
	button(outer, "Back", lan.back)


func create(solo):
	local_play = solo and local_bridge != null
	send_packet(
		{
			"type": "create",
			"name": profile.name,
			"skin": profile.skin,
			"solo": solo,
			"chapter": chapter,
			"deck": deck,
			"seats": seats,
			"turnSeconds": turn_seconds,
			"role": role if solo and deck != "quick" else "",
			"difficulty": difficulty,
			"village": catalog.chapters[chapter].village if solo and chapter >= 0 else village_id,
			"explore": explore and deck != "quick",
			"roles": custom if deck == "custom" else []
		}
	)


func person(id):
	for p in state.players:
		if p.id == id:
			return p
	return {}


func accept(v):
	if v.has("remainingMs"):
		phase_ends = Time.get_ticks_msec() + int(v.remainingMs)
	var changed = v.rev != state.get("rev", -1) or v.match != state.get("match", -1)
	var found = not changed and v.get("trails", []).size() > state.get("trails", []).size()
	var restart = chapter >= 0 and v.phase != "LOBBY" and v.match != state.get("match", v.match)
	var start = v.phase != "LOBBY" and (restart or state.get("phase", "LOBBY") == "LOBBY")
	var was_alive = chapter >= 0 and (state.is_empty() or person(state.me).get("alive", true))
	if start or v.phase != state.get("phase", "") or v.paused or found:
		if v.paused:
			hud.options = false
			social.roster = false
		folded = false
		hud.menu = false
		hud.expanded = false
		more_actions = false
		unread = 0
	elif folded:
		var latest = 0
		var previous = state.get("lines", [])
		var current = v.get("lines", [])
		for line in previous:
			latest = maxi(latest, int(line.get("seq", 0)))
		for line in current:
			if line.get("seq", 0) > latest and line.speaker != v.me:
				unread += 1
		# Private logs are limited to the viewer and have no public sequence ID.
		var private_line = func(line): return line.kind == "whisper"
		var before = previous.filter(private_line)
		var after = current.filter(private_line)
		var overlap = mini(before.size(), after.size())
		while overlap > 0 and before.slice(before.size() - overlap) != after.slice(0, overlap):
			overlap -= 1
		for line in after.slice(overlap):
			if line.speaker != v.me:
				unread += 1
	mode = "game"
	if start or v.phase in ["LOBBY", "GAME_OVER"] or v.get("role", "") != state.get("role", ""):
		card_up = false
	state = v
	if chapter < 0 or not v.solo or v.phase in ["LOBBY", "GAME_OVER"] or person(v.me).get("alive", true):
		story_death = false
	elif was_alive:
		story_death = true
	if changed:
		social.roster = false
		draft = ""
		knight_mode = false
		compose = null
		hud.history_scroll = null
		target = []
		world.selected = []
		tab = "Council"
		if start or v.phase in ["LOBBY", "GAME_OVER"]:
			hud.options = false
		reveal = start and not v.get("display", false)
		if restart or v.phase == "LOBBY" or (v.get("matched", false) and start):
			notes = {}
			guesses = {}
			last_score = ""
		elif v.phase == "GAME_OVER" and not v.get("display", false):
			score()
	world.campfire.set_stage(chapter)
	world.show_state(v)
	sounds.phase(v.phase, world.land.map.name)
	if start:
		hud.started = world.clock
		if not v.get("display", false):
			hud.prepare_portraits()
	if found:
		tab = "Journal"
		sounds.cue("clue")
	draw_match()
	if changed and v.phase not in ["LOBBY", "GAME_OVER"] and not start:
		cinematic(v)


func cinematic(v):
	if world.reduced or covered or story_death or hud.options or hud.menu or v.paused:
		return
	var box = panel(root, 165, 202, 641, 98, 19, "1a182be8", "9f7959")
	var title = PHASES[v.phase]
	if v.phase == "DAY_DISCUSSION":
		title = t("Dawn  ·  Day %d") % v.round
	var l = text(box, title, 32, GOLD, true)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if not v.news.is_empty() and v.phase in ["DAY_DISCUSSION", "NIGHT", "DAY_VOTING"]:
		plain_text(box, language.event(v.news.back()), 18, CREAM, false, true).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var banner = box.get_parent()
	if is_instance_valid(phase_notice):
		phase_notice.hide()
	phase_notice = banner
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	banner.modulate.a = 0
	var tween = create_tween()
	tween.tween_property(banner, "modulate:a", 1, .22)
	tween.tween_interval(1.28)
	tween.tween_property(banner, "modulate:a", 0, .35)
	tween.tween_callback(banner.queue_free)


func score():
	var key = code + "-" + str(state.match)
	if last_score == key:
		return
	last_score = key
	sounds.cue("victory" if state.won else "defeat")
	profile.played += 1
	if state.won:
		profile.won += 1
		profile.mastery[state.roleName] = profile.mastery.get(state.roleName, 0) + 1
		if chapter >= 0:
			Progress.record(profile, chapter, state)
		for award in ["First light", "Pack leader" if state.pack else "Keeper of the Hollow"]:
			if not profile.awards.has(award):
				profile.awards.append(award)
	var correct = 0
	for id in guesses:
		if person(id).role == guesses[id]:
			correct += 1
	if correct >= 2 and not profile.awards.has("Sharp eyes"):
		profile.awards.append("Sharp eyes")
	if "--smoke" not in OS.get_cmdline_user_args() and "--capture" not in OS.get_cmdline_user_args():
		save()


func pick(id):
	if state.is_empty() or state.get("display", false) or state.phase == "LOBBY" or reveal:
		return
	if target.has(id):
		target.erase(id)
	else:
		var limit = 1
		for a in state.actions:
			limit = maxi(limit, int(a.count))
		if target.size() >= limit:
			target.pop_front()
		target.append(id)
		world.greet(id)
	world.selected = target
	draw_match()


func leave():
	voice.reset()
	if not send_packet({"type": "leave"}):
		lan.back()


func show_exchange(line):
	if not is_instance_valid(caption) or not caption.is_inside_tree():
		return
	caption.visible = not line.is_empty()
	if caption.visible:
		var prefix = t("Replay  ·  Day %d    /    ") % line.round if world.council.replaying else ""
		caption_text.text = prefix + person(line.speaker).name + "    ·    " + language.line(line)


func hud_control(parent, label, key, action):
	var col = column(parent, 0)
	col.alignment = BoxContainer.ALIGNMENT_CENTER
	var b = button(col, "", action, false, 58)
	b.tooltip_text = t(label)
	b.custom_minimum_size.x = 59
	b.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	for state_name in ["normal", "hover", "pressed", "disabled"]:
		b.add_theme_stylebox_override(state_name, StyleBoxEmpty.new())
	var disc = Hearth.image(b, Hearth.MEDAL, Vector2.ZERO, Vector2(59, 59))
	var token = Hearth.image(b, Glyph.icon(key, 28), Vector2(16, 14), Vector2(28, 28))
	token.modulate = Color("ff9d76") if key == "exit" else Color("ffda85")
	b.mouse_entered.connect(func(): disc.modulate = Color(1.4, 1.4, 1.3))
	b.mouse_exited.connect(func(): disc.modulate = Color.WHITE)
	var tag = text(col, label, 14, CREAM)
	tag.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tag.add_theme_constant_override("outline_size", 5)
	tag.add_theme_color_override("font_outline_color", Color("101929"))


func phase_banner(v, lobby, summary):
	var top = Hearth.panel(panel(stage, 65, 27, 525, 86, 13), 14)
	top.get_parent().get_theme_stylebox("panel").content_margin_right = 30
	top.alignment = BoxContainer.ALIGNMENT_CENTER
	var line = row(top, 9)
	var margin = Control.new()
	margin.custom_minimum_size.x = 47
	line.add_child(margin)
	var dial = Hearth.image(stage, Hearth.DIAL, Vector2(18, 16), Vector2(108, 108))
	dial.flip_h = v.phase not in ["NIGHT", "CUPID_LINK", "WITCH_ACTION"]
	dial.draw.connect(
		func():
			dial.draw_colored_polygon(
				PackedVector2Array([Vector2(101, 48), Vector2(91, 54), Vector2(101, 60)]), CREAM
			)
	)
	var labels = column(line, 1)
	var kind = (
		"RANKED"
		if v.get("ranked", false)
		else "ONLINE" if v.get("matched", false) else "SOLO" if v.solo else t("PARTY  %s") % lan.party_code()
	)
	var deck = text(
		labels, t(kind) + "    /    " + t(v.deck.replace("-", " ").capitalize()).to_upper(), 14, GOLD
	)
	deck.clip_text = true
	deck.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	Hearth.fit(plain_text(labels, t(PHASES.get(v.phase, v.phase)).to_upper(), 28, CREAM), 27, 301)
	var clock_box = column(line, 2)
	clock_box.size_flags_horizontal = Control.SIZE_SHRINK_END
	clock_box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	text(
		clock_box,
		t("ROUND  %02d") % v.get("round", 0) if not lobby else "%d / %d" % [v.players.size(), v.seats],
		15,
		MINT
	)
	var bar = row(stage, 9)
	bar.position = Vector2(602, 26)
	bar.size = Vector2(346, 86)
	if not v.get("display", false):
		hud_control(bar, "Settings", "settings", match_settings)
	if not lobby and not v.get("display", false):
		hud_control(bar, "Role", "role", show_role)
	hud_control(
		bar,
		"Sound" if sound_on else "Muted",
		"audio" if sound_on else "mute",
		toggle_audio
	)
	if not v.get("display", false):
		hud_control(bar, "Cards", "cards", social.show)
	hud_control(bar, "Leave", "exit", confirm_leave)


func show_role():
	sounds.cue("flip")
	reveal = true
	draw_match()


func set_audio(value):
	sound_on = value
	sounds.set_enabled(sound_on and DisplayServer.get_name() != "headless")


func toggle_audio():
	set_audio(not sound_on)
	draw_match()


func toggle_council():
	hud.expanded = false
	folded = not folded
	world.rig.reset(world)
	if not folded:
		tab = "Council"
		unread = 0
	draw_match()


func turn_button(v):
	if v.done:
		var wait = Hearth.panel(panel(stage, 989, hud.ACTION_Y - 46, 417, 96, 20), 20)
		wait.alignment = BoxContainer.ALIGNMENT_CENTER
		var status = t("%d / %d finished") % [v.finished, v.participants] if v.has("finished") else t("Waiting for players…")
		plain_text(wait, status, 20, MINT, false, true).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	elif not v.solo:
		hud.turn("Finish Turn", false)
	else:
		var label = "Continue"
		match v.phase:
			"DAY_VOTING":
				label = "Abstain" if not v.actions.is_empty() else "Count ballots"
			"DAY_DISCUSSION":
				label = "Vote" if person(v.me).alive else "Continue"
			"NIGHT":
				label = "Continue to dawn" if v.actions.is_empty() else "Skip action"
			_:
				label = "Pass" if not v.actions.is_empty() else "Continue"
		hud.turn(label, label == "Vote")


func council_panel(col, v):
	var alive = 0
	for p in v.players:
		if p.alive:
			alive += 1
	var totals = row(col, 6)
	var fold = button(
		totals,
		"‹",
		func():
			hud.expanded = false
			more_actions = false
			tab = "Council"
			draw_match(),
		false,
		38
	)
	fold.name = "FoldCouncil"
	fold.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	fold.custom_minimum_size.x = 43
	fold.tooltip_text = t("Council")
	fold.add_theme_font_size_override("font_size", 24)
	emblem(totals, "people", MINT, 22)
	var living = text(totals, str(alive), 19, MINT)
	living.tooltip_text = t("%d living") % alive
	living.accessibility_name = living.tooltip_text
	emblem(totals, "ghost", MUTED, 21)
	var spirits = text(totals, str(v.players.size() - alive), 19, MUTED)
	spirits.tooltip_text = t("%d spirits") % (v.players.size() - alive)
	spirits.accessibility_name = spirits.tooltip_text
	gap(totals)
	var chat_button = illustrated(button(totals, "", hud.open_chat, false, 38), "expand", GOLD, 22)
	chat_button.name = "EnlargeChat"
	chat_button.tooltip_text = t("Enlarge chat")
	chat_button.accessibility_name = chat_button.tooltip_text
	chat_button.size_flags_horizontal = Control.SIZE_SHRINK_END
	var cards = illustrated(button(totals, "", social.show, false, 38), "cards", GOLD, 21)
	cards.tooltip_text = t("Character cards")
	cards.accessibility_name = cards.tooltip_text
	cards.size_flags_horizontal = Control.SIZE_SHRINK_END
	var roster_button = illustrated(
		button(
			totals,
			"Seats" if tab != "Seats" else "Back",
			func():
				tab = "Seats" if tab != "Seats" else "Council"
				draw_match(),
			tab == "Seats",
			37
		),
		"cloak",
		INK if tab == "Seats" else GOLD,
		18
	)
	roster_button.size_flags_horizontal = Control.SIZE_SHRINK_END
	chips(col, v.players.size(), alive)
	var tabs = row(col, 4)
	for t in ["Council", "Journal", "History", "Rules"]:
		button(
			tabs,
			t,
			func():
				hud.expanded = true
				tab = t
				draw_match(),
			t == tab,
			43
		)
	if tab == "Seats":
		var seats_list = scroll(col)
		var eligible = []
		for act in v.actions:
			eligible.append_array(act.ids)
		text(seats_list, "Choose a seat", 23, CREAM, true)
		seat_picker(seats_list, eligible)
	elif tab == "Council":
		council(col)
	elif tab == "Journal":
		journal(col)
	elif tab == "Rules":
		guide(col)
	else:
		history(col)


func action_tray(v, me):
	if v.phase == "DAY_DISCUSSION" and me.alive and not v.done and not knight_mode:
		hud.discussion()
		return
	var count = v.actions.size()
	var narrow = count > 0
	var dock = Hearth.panel(panel(stage, 40, hud.ACTION_Y - 70, 437 if narrow else 861, 144, 21), 21)
	dock.alignment = BoxContainer.ALIGNMENT_CENTER
	dock.add_theme_constant_override("separation", 8)
	var names = []
	for id in target:
		names.append(person(id).name)
	var selected = "  +  ".join(names).left(30)
	var heading = row(dock)
	emblem(heading, "aim" if me.alive else "ghost", GOLD, 26)
	var is_day = v.phase == "DAY_DISCUSSION"
	var prompt = plain_text(
		heading,
		selected if selected and narrow else t(
			"Turn finished" if v.done else "Action saved" if v.get("acted", false) and not narrow
			else "Select a villager" if narrow else "Spirit walk" if not me.alive else "Your turn"
		),
		24,
		GOLD,
		true
	)
	prompt.clip_text = true
	prompt.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	prompt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if v.canSearch and not narrow:
		text(heading, "Search a landmark  ·  E", 17, MINT)
	elif not me.alive and not narrow:
		text(heading, "Track guesses in Journal.", 17, MINT)
	if not v.actions.is_empty() and (not is_day or knight_mode):
		var move = v.actions.front()
		var hint = (
			{
				"Survey": "Choose two seats. Count wolves between them.",
				"Commune": "Choose a spirit to uncover their role.",
				"Vote": "Choose a living player, then vote."
			}
			. get(
				move.label,
				(
					t("Choose %d different seats.") % move.count
					if move.count > 1
					else (
						"Select a target, then confirm."
						if move.count == 1
						else "Confirm or skip this action."
					)
				)
			)
		)
		text(dock, hint, 17, MUTED, false, true)
		var choices = row(stage, 12)
		choices.position = Vector2(502, hud.STACK_Y)
		choices.size = Vector2(432, hud.STACK_HEIGHT)
		for a in v.actions:
			var valid = target.size() == a.count and target.all(func(id): return a.ids.has(id))
			var act_button = button(
				choices,
				language.event(a.label),
				func():
					if a.count != 0 and not valid:
						notice(t("Select %d eligible villager(s) first.") % a.count)
						return
					command(
						{
							"type": "act",
							"action": a.label,
							"targets": target.duplicate() if a.count else []
						}
					),
				valid or a.count == 0,
				74
			)
			var icon = (
				{
					"Vote": "vote" if valid else "aim",
					"Survey": "map",
					"Commune": "ghost",
					"Heal": "plus",
					"Investigate": "eye",
					"Protect": "defend",
					"Hunt": "accuse"
				}
				. get(a.label, "aim")
			)
			hud.plaque(act_button, icon, valid or a.count == 0, true, 30, 66, 432 / count - 64)
	else:
		text(dock, instruction(), 19, CREAM, false, true)


func seat_picker(parent, eligible = []):
	var table = grid(parent, 2)
	for index in state.players.size():
		var p = state.players[index]
		var marked = target.has(p.id)
		var valid = eligible.has(p.id) if eligible else p.alive
		var b = button(table, "", pick.bind(p.id), marked, 43)
		b.disabled = not valid
		b.tooltip_text = p.name
		var line = row(b, 5)
		line.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 7)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var tint = INK if marked else CREAM if valid else MUTED
		var badge = (
			Hearth.portrait(line, p, 27, world.CLOAKS) if p.alive else emblem(line, "ghost", MINT, 21)
		)
		if not valid:
			badge.modulate.a = .55
		var number = text(line, "%02d" % (index + 1), 13, INK if marked else GOLD if valid else MUTED)
		number.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		var label = plain_text(line, p.name, 16, tint)
		label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		label.clip_text = true
		label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		if marked:
			emblem(line, "aim", INK, 17)
		elif p.id == state.me:
			emblem(line, "star", GOLD, 15)


func update_match_input():
	if is_instance_valid(world):
		world.input_enabled = (
			mode == "game"
			and not state.is_empty()
			and not (
				covered
				or story_death
				or reveal
				or hud.menu
				or hud.options
				or social.roster
				or is_instance_valid(voice.dialog)
				or state.paused
				or state.get("display", false)
			)
		)


func continue_as_spirit():
	if not waiting and story_death:
		story_death = false
		draw_match()


func show_story_death():
	if is_instance_valid(phase_notice):
		phase_notice.hide()
	var col = panel(overlay("080b198a"), 432, 210, 576, 480, 32)
	col.alignment = BoxContainer.ALIGNMENT_CENTER
	col.name = "StoryDeath"
	var title = Hearth.fit(text(col, catalog.chapters[chapter].title, 18, MINT), 18, 488)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var heading = Hearth.fit(text(col, "You have fallen", 34, GOLD), 34, 488)
	heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var hint = (
		"Continue to take your final action. Skipping passes it."
		if not state.actions.is_empty()
		else "Watch as a spirit or let the bots finish."
	)
	var details = text(col, hint, 18, CREAM, false, true)
	details.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	details.custom_minimum_size.y = 64
	var watch = button(col, "Continue", continue_as_spirit, true, 68)
	Hearth.button(watch, true, 23, "ghost", 30)
	var restart = button(col, "Restart", func(): command({"type": "story_restart"}), false, 62)
	Hearth.button(restart, false, 21, "cards", 28)
	var skip = button(col, "Skip to results", func(): command({"type": "story_skip"}), false, 62)
	Hearth.button(skip, false, 21, "next", 26)


func draw_match():
	if (state.paused or hud.menu or reveal or covered) and is_instance_valid(phase_notice):
		phase_notice.hide()
	if covered or reveal or story_death:
		social.roster = false
	if social.roster:
		var who = person(social.selected)
		if social.report_target == "" or who.get("member", "") != social.report_target:
			social.show(social.selected)
		return
	voice.refresh()
	world.paused = story_death or state.paused or ((hud.menu or hud.options) and state.solo)
	update_match_input()
	hud.remember_chat()
	compose = null
	wipe()
	if covered:
		var screen = panel(overlay("141426ff"), 0, 0, 1440, 900, 70, "141426ff")
		space(screen)
		text(screen, "Screen concealed", 42, GOLD, true).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		button(
			screen,
			"Return to your seat",
			func():
				covered = false
				draw_match(),
			true
		)
		space(screen)
		return
	if story_death:
		show_story_death()
		return
	var v = state
	if hud.options and not reveal:
		options_panel()
		return
	world.wide_view = folded and not reveal
	if camera_enabled():
		camera_controls()
	world.focus_names = (
		v.phase == "DAY_DISCUSSION"
		and tab == "Council"
		and not hud.expanded
		and not v.get("display", false)
	)
	world.hovered = ""
	if not world.focus_names and v.phase == "DAY_DISCUSSION":
		for actor in world.actors.values():
			actor.label.visible = true
	var lobby = v.phase == "LOBBY"
	var summary = v.phase == "GAME_OVER"
	var me = person(v.me)
	if not lobby and not summary and not v.get("display", false):
		live_match(v, me)
		return
	var first = stage.get_child_count()
	phase_banner(v, lobby, summary)
	pin_since(first, Vector2(-1, -1))
	var col = Hearth.panel(panel(stage, 970, 24, 446, 852, 20), 20)
	pin(col.get_parent(), Vector2.RIGHT)
	col.add_theme_constant_override("separation", 8)
	if v.get("display", false):
		text(col, "Shared display", 31, GOLD, true)
		text(col, "PAUSED" if v.paused else t("PUBLIC  /  %s") % code, 16, MINT)
		var public_log = scroll(col)
		if v.result != "":
			plain_text(public_log, language.event(v.result), 24, GOLD, true, true)
		for message in v.news:
			plain_text(public_log, language.event(message), 18, MINT, false, true)
		if lobby:
			for p in v.players:
				text(public_log, p.name + "   ·   " + t("Ready" if p.ready else "Waiting"), 20, CREAM)
		else:
			for item in v.lines:
				plain_text(public_log, person(item.speaker).name, 16, GOLD)
				plain_text(public_log, language.line(item), 19, CREAM, false, true)
		public_log.get_parent().set_deferred("scroll_vertical", 99999)
		return
	if lobby:
		Hearth.lettering(text(col, "At the fire", 32, CREAM), 31)
		if chapter >= 0:
			var story = catalog.chapters[chapter]
			Hearth.fit(text(col, story.title, 25, GOLD, true),24,376)
			text(col, story.story, 18, CREAM, false, true)
			if chapter > 0 and chapter % 5 == 0:
				var previous = int(chapter / 5) - 1
				var picked = Firelight.CHOICES.find(Firelight.read(profile).voices[previous])
				if picked >= 0:
					text(col, Firelight.WITNESSES[previous].echo[picked], 16, GOLD, false, true)
			text(col, t("Stage goal    /    %s") % t(story.bonus), 17, MINT, false, true)
		text(
			col,
			"Share the room code with your friends." if not v.solo else "Your companions join when you deal.",
			17,
			MUTED,
			false,
			true
		)
		if not v.solo:
			Hearth.fit(plain_text(col, lan.party_code(), 36, GOLD, true), 36, 396)
		chips(col, v.seats, v.players.size())
		var people = scroll(col)
		for p in v.players:
			var seat_line = row(frame(people, "23253a", "393951", 9))
			emblem(seat_line, "cloak", Color(world.CLOAKS[int(p.skin)]), 25)
			plain_text(seat_line, p.name, 18, CREAM)
			gap(seat_line)
			text(
				seat_line,
				(
					"Away"
					if not p.online
					else "Ready" if p.ready else "Waiting"
				),
				16,
				MINT if p.ready else MUTED
			)
			if p.id != v.me and not p.online:
				button(
					people,
					t("Free %s’s seat") % p.name,
					command.bind({"type": "release", "seat": p.id}),
					false,
					39
				)
		text(
			col,
			t("%d open seats will be filled by bots.") % (int(v.seats) - v.players.size()),
			17,
			MUTED
		)
		if not v.solo:
			text(
				col,
				lan.status() if lan.transport else "Online",
				16,
				MUTED,
				false,
				true
			)
			if lan.transport:
				text(col, lan.hint(), 16, MUTED, false, true)
		if v.solo:
			Hearth.button(
				button(col, "Deal the roles", func(): command({"type": "start"}), true, 58),
				true,
				20,
				"cards",
				26
			)
		else:
			text(col, t("%d s per turn · Starts when everyone is ready") % v.get("turnSeconds", 60), 17, GOLD, false, true)
			button(col, "Ready" if not me.ready else "Unready", func(): command({"type": "ready"}), true)
		var tip = Hearth.panel(panel(stage, 25, 790, 888, 78, 18), 18)
		tip.alignment = BoxContainer.ALIGNMENT_CENTER
		text(tip, "Tap to move   ·   At night, choose a target and confirm.", 18, CREAM, false, true)
		return
	if summary:
		results(col)
		return


func live_match(v, me):
	hud.banner(v)
	if hud.menu or v.paused:
		hud.pause_panel(v)
		return
	hud.role_tile()
	var full = hud.expanded or tab != "Council"
	var first = stage.get_child_count()
	if folded:
		var toggle = Hearth.button(
			button(
				stage,
				t("Council") + ("  ·  " + str(unread) if unread else ""),
				toggle_council,
				false,
				70
			),
			false,
			25,
			"talk",
			36
		)
		toggle.position = Vector2(1118, 162)
		toggle.size = Vector2(295, 70)
		toggle.name = "ExpandCouncil"
	elif tab == "Chat":
		council(hud.large_chat(), false, true)
	elif full:
		var col = Hearth.panel(panel(stage, 972, 145, 446, 544, 16), 16)
		col.add_theme_constant_override("separation", 6)
		council_panel(col, v)
	else:
		council(hud.compact_panel(), true)
	pin_since(first, Vector2(1, -1))
	first = stage.get_child_count()
	if not reveal and (folded or (full and tab != "Chat")):
		var subtitle = Hearth.panel(panel(stage, 99, 621, 774, 65, 10), 10)
		caption = subtitle.get_parent()
		caption_text = text(subtitle, "", 19, CREAM, false, true)
		caption_text.max_lines_visible = 2
		caption_text.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		caption_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		caption_text.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		caption_text.size_flags_vertical = Control.SIZE_EXPAND_FILL
		for control in [caption, subtitle, caption_text]:
			control.mouse_filter = Control.MOUSE_FILTER_IGNORE
		show_exchange(world.council.current)
	turn_button(v)
	action_tray(v, me)
	pin_since(first, Vector2.DOWN)
	if reveal:
		role_card()


func instruction():
	if state.done:
		return "Ready. Waiting for the others."
	if not state.solo:
		if state.get("acted", false):
			return "Your choice is locked. Finish Turn when ready."
		return "No action needed. Finish Turn when ready."
	if not person(state.me).alive:
		return "Only spirits hear you. Keep guessing roles."
	if state.phase == "DAY_VOTING":
		return "Continue to reveal the verdict."
	if state.phase == "NIGHT":
		return "Open Role for clues, or continue to dawn."
	return "Continue when ready."


func say(kind):
	var id = target.back() if not target.is_empty() else ""
	if not kind in ["claim", "doctor", "deny"] and (id == "" or id == state.me or not person(id).alive):
		notice("Select another living villager first.")
		return
	command({"type": "say", "kind": kind, "target": id})


func council(col, compact = false, chat_only = false):
	var v = state
	var living = person(v.me).alive
	var speak = living and v.phase == "DAY_DISCUSSION" and not v.done
	var pack_chat = v.get("nightTeam", false)
	if not (compact or chat_only) and not v.news.is_empty():
		plain_text(col, language.event(v.news.back()), 18, MINT, false, true)
	if not (compact or chat_only) and v.phase == "DAY_DISCUSSION" and not v.facts.is_empty():
		button(
			col,
			"Private clues",
			func():
				reveal = true
				draw_match(),
			false,
			37
		)
	if speak and not (compact or chat_only):
		text(col, "PUBLIC CLAIMS", 15, GOLD)
		var choices = grid(col, 3)
		for k in ["claim", "doctor", "deny", "clear", "expose"]:
			if v.deck == "quick" and (k == "doctor" or (v.seats == 3 and k != "deny")):
				continue
			button(
				choices,
				{
					"claim": "Scout" if v.deck == "quick" else "Seer",
					"doctor": "Doctor",
					"deny": "Villager",
					"clear": "Saw ally",
					"expose": "Saw wolf"
				}[k],
				say.bind(k),
				false,
				38
			)
		if not v.actions.is_empty():
			button(
				choices,
				"Discuss" if knight_mode else "Knight",
				func():
					knight_mode = not knight_mode
					draw_match(),
				false,
				38
			)
	var list = scroll(col)
	list.add_theme_constant_override("separation", 4)
	if compact and v.phase != "DAY_DISCUSSION" and not v.news.is_empty():
		plain_text(list, language.event(v.news.back()), 18, MINT, false, true)
	var eligible = []
	for a in v.actions:
		eligible.append_array(a.ids)
	if pack_chat:
		var privacy = row(list)
		text(privacy, "Private · Only living pack members can hear and read this chat.", 17, MINT, false, true)
		if eligible and not chat_only:
			var seats_button = button(privacy, "Seats", func():
				tab = "Seats"
				draw_match()
			)
			seats_button.size_flags_horizontal = Control.SIZE_SHRINK_END
	if not pack_chat and not chat_only and eligible and v.phase != "DAY_DISCUSSION":
		var title = row(list)
		emblem(title, "vote" if v.phase == "DAY_VOTING" else "aim", GOLD, 23)
		text(title, "Cast your ballot" if v.phase == "DAY_VOTING" else "Choose targets", 23, CREAM, true)
		seat_picker(list, eligible)
		if v.lines and not pack_chat:
			text(list, "COUNCIL RECORD", 15, GOLD)
	elif v.lines.is_empty() and not pack_chat:
		var info = column(frame(list, "173443", "3f5f67", 18), 10)
		var symbol = emblem(info, "moon" if v.phase == "NIGHT" else "chat", MINT, 46)
		symbol.custom_minimum_size.y = 65
		text(info, "The village sleeps" if v.phase == "NIGHT" else "Around the fire", 23, CREAM, true).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		var summary = (
			"No night action. Continue to dawn."
			if v.phase == "NIGHT"
			else "Choose a villager and start the discussion." if speak else "Continue when ready."
		)
		if not v.solo and v.phase != "DAY_DISCUSSION":
			summary = instruction()
		if v.get("matched", false):
			summary = t("You are %s. %s") % [person(v.me).name, t(summary)]
		text(info, summary, 17, MUTED, false, true).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	for item in v.lines:
		if pack_chat and item.kind != "whisper":
			continue
		var p = person(item.speaker)
		if not p.is_empty():
			hud.message(list, item, p)
	var follow = (
		chat_only
		or pack_chat
		or v.phase == "DAY_DISCUSSION"
		or (not eligible and v.phase != "DAY_VOTING" and (not compact or v.news.is_empty()))
	)
	hud.track_chat(list.get_parent(), follow)
	var allow_chat = pack_chat or ((speak or not living) and not v.get("matched", false))
	var h = row(col) if allow_chat or compact else null
	if compact:
		var details = illustrated(
			button(
				h,
				"" if allow_chat else "Journal",
				func():
					tab = "Journal"
					draw_match(),
				false,
				47
			),
			"book",
			GOLD,
			25
		)
		details.tooltip_text = t("Journal")
		details.accessibility_name = details.tooltip_text
		if allow_chat:
			details.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		else:
			button(
				h,
				"Seats",
				func():
					tab = "Seats"
					draw_match(),
				false,
				47
			)
	if allow_chat:
		var edit = field(
			h,
			"Ghost chat" if not living else "Pack chat" if pack_chat else "Speak to the village…",
			draft,
			150
		)
		compose = edit
		edit.name = "ChatInput"
		if hud.caret >= 0:
			edit.grab_focus()
			edit.caret_column = mini(edit.text.length(), hud.caret)
		var submit = func():
			if not waiting and edit.text.strip_edges() != "":
				command({"type": "say", "kind": "chat", "text": edit.text})
				if waiting:
					edit.text = ""
					draft = ""
					hud.history_scroll = null
		button(h, "Send", submit, false, 43).size_flags_horizontal = Control.SIZE_SHRINK_END
		edit.text_submitted.connect(func(_t): submit.call())


func journal(col):
	text(col, "Private  ·  select a name to record a guess.", 17, MINT, false, true)
	var list = scroll(col)
	if chapter >= 0:
		text(
			list,
			t("Stage goal    /    %s") % t(catalog.chapters[chapter].bonus),
			17,
			GOLD,
			false,
			true
		)
	var trails = state.get("trails", []).duplicate()
	trails.reverse()
	for trail in trails:
		text(
			list, t("Day %d    /    %s") % [trail.round, t(world.LANDMARKS[int(trail.place)])], 18, GOLD
		)
		text(
			list,
			(
				t("Tracks from %s") % ", ".join(trail.names)
				if not trail.names.is_empty()
				else "No tracks here."
			),
			18,
			CREAM,
			false,
			true
		)
	for p in state.players:
		var txt = p.name + ("   ◇" if not p.alive else "")
		if guesses.has(p.id):
			txt += "   /   " + t(guesses[p.id].capitalize())
		button(list, txt, pick.bind(p.id), target.has(p.id), 40, false)
	if target.size() == 1:
		var id = target[0]
		var edit = field(col, t("Private note on %s") % person(id).name, notes.get(id, ""), 110)
		edit.text_changed.connect(func(t): notes[id] = t)
		var options = dropdown(col, 44)
		options.add_item(t("Unknown role"))
		var ids = [""]
		for r in catalog.roles:
			ids.append(r.id)
			options.add_item(t(r.name))
		if state.deck == "quick":
			ids.append("SCOUT")
			options.add_item(t("Scout"))
		options.select(ids.find(guesses.get(id, "")))
		options.item_selected.connect(
			func(i):
				if i == 0:
					guesses.erase(id)
				else:
					guesses[id] = ids[i]
				draw_match()
		)


func guide(col):
	var list = scroll(col)
	if state.deck == "quick":
		text(list, "Quick Hunt", 24, GOLD, true)
		text(
			list,
			"One wolf. One vote. Ties favor the wolf. A Scout joins at four seats.",
			18,
			CREAM,
			false,
			true
		)
		return
	text(list, "How to play", 24, GOLD, true)
	for tip in [
		["moon", "Use your power or pass."],
		["sun", "Question claims and compare votes."],
		["vote", "Vote out the pack before it reaches parity."]
	]:
		var line = row(list)
		emblem(line, tip[0], MINT, 22)
		text(line, tip[1], 17, CREAM, false, true)
	if state.explore:
		text(list, "Search one landmark each dawn for tracks.", 17, MINT, false, true)
	for entry in state.composition:
		for r in catalog.roles:
			if r.id == entry.role:
				text(list, str(int(entry.count)) + " × " + t(r.name), 19, GOLD, true, true)
				text(list, r.info, 17, CREAM, false, true)


func history(col):
	var list = scroll(col)
	var entries = state.get("record", []).duplicate()
	if not entries.is_empty():
		text(list, "Claims and pledges", 23, CREAM, true)
		text(list, "A change of story can have an innocent explanation.", 16, MUTED, false, true)
		entries.reverse()
		for entry in entries:
			text(
				list,
				t("Day %d  /  %s") % [entry.round, language.line(entry)],
				17,
				MINT if entry.kind == "kept" else GOLD,
				false,
				true
			)
	text(list, "Village record", 24, CREAM, true)
	for line in state.news:
		plain_text(list, language.event(line), 17, MUTED, false, true)
	var lines = state.lines.duplicate()
	lines.reverse()
	for item in lines:
		if item.kind == "whisper" or not item.has("seq"):
			continue
		var header = row(list)
		text(header, t("Day %d  /  %s") % [item.round, person(item.speaker).name], 17, GOLD)
		space(header)
		var play = button(header, "Replay", world.council.replay.bind(item), false, 36)
		play.size_flags_horizontal = Control.SIZE_SHRINK_END
		play.add_theme_font_size_override("font_size", Hearth.text_size(16))
		plain_text(list, language.line(item), 17, GOLD if item.kind == "vote" else CREAM, false, true)


func role_card():
	var veil = overlay()
	var col = panel(veil, 276, 111, 888, 680, 28, "171628", "d6a763")
	text(col, "  YOUR SECRET     /     KEEP THIS SCREEN PRIVATE", 17, GOLD)
	var wrap = row(col, 24)
	wrap.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var pic = TextureRect.new()
	wrap.add_child(pic)
	pic.texture = load(
		"res://art/" + ("seer" if state.role == "SCOUT" else state.role.to_lower()) + ".png"
	)
	pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	pic.custom_minimum_size.x = 348
	var details = column(wrap, 16)
	text(details, state.roleName, 36, CREAM, true, true)
	var info = scroll(details)
	text(info, state.info, 20, CREAM, false, true)
	text(info, "FINDINGS", 16, GOLD)
	if state.facts.is_empty():
		text(info, "Nothing discovered yet.", 18, MUTED)
	for f in state.facts:
		plain_text(info, language.event(f), 18, MINT, false, true)
	button(
		details,
		"Keep card visible",
		func():
			sounds.cue("flip")
			card_up = true
			reveal = false
			draw_match(),
		false,
		48
	)
	button(
		details,
		"Conceal & return",
		func():
			sounds.cue("flip")
			card_up = false
			reveal = false
			draw_match(),
		true,
		52,
		true,
		false
	)


func results(col):
	Hearth.fit(text(col, "Victory" if state.won else "Defeat", 44, GOLD, true), 44, 388)
	text(col, t("%s wins") % t(state.winner.capitalize()), 24, CREAM, true)
	plain_text(col, language.event(state.result), 17, MUTED, false, true)
	if state.has("rating"):
		text(
			col, t("Ranked   %d pts    (%+d)") % [state.rating.value, state.rating.delta], 20, MINT, true
		)
	var list = scroll(col)
	var correct = 0
	for p in state.players:
		var flag = ""
		if guesses.has(p.id):
			if guesses[p.id] == p.role:
				correct += 1
				flag = "  ✓"
			else:
				flag = "  ×"
		text(
			list,
			p.name + "    /    " + t(p.role.capitalize()) + flag,
			18,
			MINT if p.alive else CREAM,
			false,
			true
		)
	if guesses.size():
		text(list, t("Correct guesses   %d / %d") % [correct, guesses.size()], 17, GOLD)
	text(list, "\nHOW IT HAPPENED", 16, GOLD)
	for line in state.news:
		plain_text(list, language.event(line), 17, CREAM, false, true)
	for line in state.recap:
		plain_text(list, language.event(line), 16, MUTED, false, true)
	if chapter >= 0:
		var story = catalog.chapters[chapter]
		if state.won:
			var stars = Progress.earned(state)
			text(
				col,
				t("%d stars this match    ·    Best %d/3") % [stars, profile.stars[chapter]],
				17,
				GOLD,
				false,
				true
			)
			if story.role == "ALPHA_WEREWOLF":
				text(col, "Wolf memory", 18, MINT, true)
			text(col, story.ending, 17, CREAM, false, true)
			if (chapter + 1) % 5 == 0:
				var title = "The final page" if chapter == 29 else "By the fire"
				button(col, title, firelight_journal.open.bind(self, int(chapter / 5)), true).name = "HearWitness"
			else:
				var locked = chapter + 1 >= catalog.guestStages and cloud.token.is_empty()
				button(col, "Sign in" if locked else "Next stage", advance_story, true)
		else:
			text(col, t("%s    /    Try again") % t(story.title), 18, MINT, false, true)
		button(col, "Story map", book_after_match)
	if state.get("matched", false):
		button(
			col,
			"Find another match",
			func():
				requeue = "ranked" if state.get("ranked", false) else state.deck
				leave(),
			true
		)
	else:
		button(col, "Rematch", func(): command({"type": "rematch"}), true)
	button(col, "Return home", leave)


func confirm_leave():
	voice.suspend()
	var veil = overlay()
	var col = panel(veil, 461, 302, 518, 280, 25)
	Hearth.fit(text(col, "Leave the village?", 31, CREAM, true), 31, 440)
	text(col, "Leaving gives up your seat for this session.", 18, MUTED, false, true)
	button(col, "Stay", draw_match, true)
	button(col, "Leave village", leave)
