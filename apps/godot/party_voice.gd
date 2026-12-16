extends Node

const Hearth = preload("res://hearth.gd")

var game
var audio = preload("res://party_audio.gd").new()
var peers = []
var muted = []
var joined = false
var channel = ""
var scope = ""
var bar
var settings_button
var talk
var dialog
var focused = true
var room_code = ""


func _ready():
	game = get_parent()
	add_child(audio)
	audio.outgoing.connect(transmit)
	audio.problem.connect(game.notice)


func open_mic():
	return game.profile.open_mic == true


func mode_picker(col):
	var row = game.row(col, 14)
	game.text(row, "Microphone mode", 17, game.CREAM)
	var picker = game.dropdown(row, 45, 17)
	picker.name = "MicrophoneMode"
	picker.accessibility_name = game.t("Microphone mode")
	picker.add_item(game.t("Push to talk"))
	picker.add_item(game.t("Open mic"))
	picker.select(1 if open_mic() else 0)
	picker.item_selected.connect(set_mode)


func set_mode(index):
	audio.stop()
	game.profile.open_mic = index == 1
	if game.mode == "game" and not game.verifier:
		game.save()
	update_bar()
	if is_instance_valid(dialog):
		options()


func clear_panel(node):
	if is_instance_valid(node):
		node.hide()
		node.queue_free()


func close_dialog():
	if is_instance_valid(dialog):
		clear_panel(dialog)
		dialog = null
		game.update_match_input()


func suspend():
	if (
		joined
		and channel != ""
		and is_instance_valid(bar)
		and game.peer.get_ready_state() == WebSocketPeer.STATE_OPEN
	):
		game.send_packet({"type": "listen", "enabled": false, "code": room_code})
	audio.silence()
	if is_instance_valid(game.world):
		for actor in game.world.actors.values():
			actor.speaking = false
			actor.badge.visible = false
	close_dialog()
	clear_panel(bar)
	bar = null
	scope = ""


func reset():
	suspend()
	room_code = ""
	channel = ""
	peers.clear()
	muted.clear()
	joined = false


func available():
	var state = game.state
	return (
		not state.is_empty()
		and not (state.solo or state.get("display", false))
		and (not state.get("ranked", false) or state.get("nightTeam", false))
		and state.get("voiceAvailable", state.get("voiceChannel", "") != "")
	)


func refresh():
	var state = game.state
	if not available():
		if room_code != "":
			reset()
		return
	if state.code != room_code:
		reset()
		room_code = state.code
	if (
		not focused
		or game.reveal
		or game.covered
		or game.hud.menu
		or game.hud.options
		or game.social.roster
		or state.paused
	):
		if is_instance_valid(bar):
			suspend()
		return
	var next = state.get("voiceChannel", "")
	var key = str(state.match, "/", state.rev, "/", next)
	if key != scope:
		suspend()
		channel = next
		scope = key
		peers.clear()
		if joined and channel != "":
			subscribe()
	for p in state.players:
		if p.get("blocked", false):
			audio.discard(p.id)
	if is_instance_valid(dialog):
		return
	if not is_instance_valid(bar):
		var can_talk = joined and channel != ""
		var panel = game.panel(game.root, 28, 151, 456 if can_talk else 240, 61, 7, "101d2df5", "8e7954")
		bar = panel.get_parent()
		bar.name = "VoiceBar"
		var row = game.row(panel, 6)
		settings_button = Hearth.button(
			game.button(row, "Join voice", options, false, 47), false, 17, "mic", 24
		)
		settings_button.name = "OpenVoice"
		settings_button.tooltip_text = game.t("Voice chat")
		settings_button.clip_text = true
		settings_button.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		if can_talk:
			talk = Hearth.button(
				game.button(row, "Hold V to talk", toggle_mic, true, 47), true, 17, "mic", 23
			)
			talk.clip_text = true
			talk.button_down.connect(
				func():
					if not open_mic():
						begin(true)
			)
			talk.button_up.connect(release.bind(true))
			talk.focus_mode = Control.FOCUS_NONE
	update_bar()


func update_bar():
	if not is_instance_valid(bar):
		return
	bar.position = Vector2(28, 151) - game.hud_margin
	if not joined:
		return
	if channel.is_empty():
		settings_button.text = game.t("Voice paused")
		return
	var label = "%s  ·  %d" % [game.t(channel), peers.size()]
	for id in audio.outputs:
		var person = game.person(id)
		if not person.is_empty():
			label = person.name
			break
	settings_button.text = label
	settings_button.icon = game.Glyph.icon("audio" if audio.outputs else "mic", 24)
	var hands_free = open_mic()
	var button_name = "ToggleMic" if hands_free else "PushToTalk"
	if talk.name != button_name:
		talk.name = button_name
	talk.icon = game.Glyph.icon("mic_off" if hands_free and not audio.holding else "mic", 23)
	if hands_free:
		talk.text = game.t("LIVE  ·  Mute" if audio.holding else "Unmute mic")
	else:
		var prompt = "Hold to talk" if DisplayServer.is_touchscreen_available() else "Hold V to talk"
		talk.text = game.t("LIVE  ·  Release" if audio.holding else prompt)
	talk.accessibility_name = talk.text
	talk.modulate = Color("ffad88") if audio.holding else Color.WHITE


func subscribe():
	if game.peer.get_ready_state() == WebSocketPeer.STATE_OPEN:
		game.send_packet(
			{
				"type": "listen",
				"enabled": joined,
				"muted": muted,
				"code": room_code,
				"match": game.state.match,
				"rev": game.state.rev
			}
		)


func toggle():
	suspend()
	joined = not joined
	peers.clear()
	refresh()


func mute(id):
	if muted.has(id):
		muted.erase(id)
	else:
		muted.append(id)
		audio.discard(id)
	subscribe()
	options()


func receive(msg):
	if not joined or game.state.is_empty() or msg.get("code") != room_code:
		return
	if msg.get("rev") != game.state.rev or msg.get("match") != game.state.match:
		return
	if msg.has("voicePeers"):
		peers = msg.voicePeers
		if audio.holding and (peers.size() < 2 or not peers.has(game.state.me)):
			audio.stop()
		for id in audio.outputs.keys():
			if not peers.has(id):
				audio.discard(id)
		update_bar()
		if is_instance_valid(dialog):
			options()
		return
	if not is_instance_valid(bar) or not focused or channel == "":
		return
	var id = msg.get("voice")
	if (
		id != game.state.me
		and peers.has(id)
		and not muted.has(id)
		and not game.person(id).get("blocked", false)
	):
		audio.receive(id, msg.get("audio"))


func transmit(data):
	if not joined or not focused or not is_instance_valid(bar) or channel == "":
		return
	if not peers.has(game.state.me) or game.peer.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return
	if game.peer.get_current_outbound_buffered_amount() > 16384:
		return
	game.send_packet(
		{
			"type": "voice",
			"code": room_code,
			"match": game.state.match,
			"rev": game.state.rev,
			"audio": data
		}
	)


func toggle_mic(source: AudioStream = null):
	if not open_mic():
		return
	if audio.holding:
		audio.stop()
		update_bar()
	else:
		begin(false, source)


func begin(pointer, source: AudioStream = null):
	if (
		not joined
		or channel.is_empty()
		or not is_instance_valid(bar)
		or is_instance_valid(dialog)
		or audio.holding
		or not focused
	):
		return
	if not peers.has(game.state.me) or peers.size() < 2:
		game.notice("Waiting for another player to join voice.")
		return
	if (pointer or open_mic()) and get_viewport().gui_get_focus_owner() is LineEdit:
		get_viewport().gui_get_focus_owner().release_focus()
	audio.start(pointer, source, open_mic())
	update_bar()


func release(pointer):
	if audio.holding and not audio.continuous and pointer == audio.pointer:
		audio.stop()
		update_bar()


func _input(event):
	if event is InputEventKey and not event.echo:
		if event.keycode == KEY_V and not open_mic():
			if not event.pressed:
				release(false)
			elif not get_viewport().gui_get_focus_owner() is LineEdit:
				begin(false)
		elif event.pressed and event.keycode == KEY_ESCAPE and is_instance_valid(dialog):
			close_dialog()
			get_viewport().set_input_as_handled()
	elif (
		event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed
	):
		release(true)
	elif event is InputEventScreenTouch and not event.pressed:
		release(true)


func _process(_delta):
	if not is_instance_valid(bar):
		return
	if not joined or channel.is_empty():
		bar.position = Vector2(28, 151) - game.hud_margin
		return
	if audio.holding and not audio.continuous:
		if not audio.pointer and not Input.is_key_pressed(KEY_V):
			audio.stop()
		elif get_viewport().gui_get_focus_owner() is LineEdit:
			audio.stop()
	update_bar()
	for id in game.world.actors:
		game.world.actors[id].speaking = (
			audio.outputs.has(id) or (id == game.state.me and audio.speaking())
		)


func options():
	if not available() or not is_instance_valid(bar):
		return
	audio.stop()
	close_dialog()
	var veil = game.overlay("080b19b9", true)
	dialog = veil
	game.world.rig.cancel()
	game.update_match_input()
	var focus = get_viewport().gui_get_focus_owner()
	if focus is LineEdit:
		focus.release_focus()
	var height = 588 if not joined else mini(802, 664 + maxi(0, peers.size() - 2) * 48)
	if game.state.get("matched", false):
		height = mini(802, height + 66)
	var col = game.panel(veil, 356, (900 - height) * .5, 728, height, 26)
	dialog.name = "VoiceSettings"
	var heading = game.row(col)
	game.emblem(heading, "mic", game.GOLD, 35)
	game.text(heading, "Voice chat", 31, game.CREAM, true)
	game.gap(heading)
	var status = game.t(channel) if channel else game.t("Voice paused")
	if not joined:
		status = game.t("OFF")
	elif channel:
		status += "  ·  " + str(peers.size())
	game.plain_text(heading, status, 18, game.MINT)
	if not channel:
		game.text(col, "Voice resumes during discussion.", 17, game.GOLD, false, true)
	mode_picker(col)
	var hint = "Tap Unmute mic to speak hands-free. Tap LIVE to mute. Changing channels or leaving the window mutes you."
	if not open_mic():
		hint = "Hold V or the Talk button to speak. Release to stop."
	game.text(col, hint, 17, game.CREAM, false, true)
	(
		game
		. text(
			col,
			"Living players and spirits speak separately. At night only the living pack shares voice. Voting is silent.",
			16,
			game.MUTED,
			false,
			true
		)
	)
	if game.state.get("matched", false):
		game.text(
			col,
			"Other players in this match can hear your voice when you talk.",
			17,
			game.GOLD,
			false,
			true
		)
	if game.address.begins_with("ws://"):
		game.text(
			col,
			"This connection is unencrypted. Only use it on a trusted network.",
			16,
			game.GOLD,
			false,
			true
		)
	var volume_row = game.row(col, 14)
	game.text(volume_row, "Voice volume", 17, game.CREAM)
	var slider = HSlider.new()
	volume_row.add_child(slider)
	slider.name = "VoiceVolume"
	slider.accessibility_name = game.t("Voice volume")
	slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	slider.custom_minimum_size.y = 41
	slider.max_value = 100
	slider.step = 5
	slider.value = audio.volume
	slider.add_theme_stylebox_override("slider", game.skin("12283a", "876e43", 5, 5))
	slider.add_theme_stylebox_override("grabber_area", game.skin("58bea9", "81e0c2", 5, 5))
	var readout = game.plain_text(volume_row, str(audio.volume) + "%", 17, game.MINT)
	readout.custom_minimum_size.x = 62
	slider.value_changed.connect(
		func(value):
			audio.set_volume(value)
			readout.text = str(audio.volume) + "%"
	)
	var list = game.scroll(col)
	if joined and channel:
		game.text(list, "IN THIS CHANNEL", 16, game.GOLD)
		for id in peers:
			if id == game.state.me:
				continue
			var person = game.person(id)
			if person.is_empty() or person.get("blocked", false):
				continue
			game.button(
				list,
				game.t("Unmute   %s" if muted.has(id) else "Mute   %s") % person.name,
				mute.bind(id),
				false,
				39
			)
		if peers.size() < 2:
			game.text(list, "Waiting for another player to join voice.", 17, game.MUTED, false, true)
	game.button(col, "Leave voice" if joined else "Join and listen", toggle, not joined).name = "ToggleVoice"
	game.button(col, "Back", close_dialog)
