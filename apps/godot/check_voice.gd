extends RefCounted

# Use a synthetic tone on a private test host. Never open a hardware microphone.
var guest = WebSocketPeer.new()


func run(game, capture, verifier):
	var tree = game.get_tree()
	var voice = game.voice
	var audio = voice.audio
	var deadline = Time.get_ticks_msec() + 12000
	var wave = PackedVector2Array()
	for i in range(2205):
		wave.append(Vector2.ONE * (.2 * sin(TAU * 440 * i / 44100)))
	var frame = audio.encode(wave)
	var decoded = audio.decode(frame)
	if decoded.size() != 800 or absf(decoded[9].x - .2) > .01:
		return fail(tree, "PCM conversion failed")
	var tone = AudioStreamWAV.new()
	tone.format = AudioStreamWAV.FORMAT_16_BITS
	tone.mix_rate = audio.RATE
	tone.data = Marshalls.base64_to_raw(frame)
	tone.loop_mode = AudioStreamWAV.LOOP_FORWARD
	tone.loop_end = audio.SAMPLES
	var previous_mode = game.profile.open_mic
	game.profile.open_mic = false
	game.create(false)
	while game.state.is_empty() and Time.get_ticks_msec() < deadline:
		await tree.process_frame
	if not is_instance_valid(voice.bar) or voice.joined or audio.mic:
		return fail(tree, "Voice must begin off")
	voice.bar.find_child("OpenVoice", true, false).pressed.emit()
	var slider = voice.dialog.find_child("VoiceVolume", true, false)
	slider.value = 45
	if audio.volume != 45 or audio.mic:
		return fail(tree, "Voice volume should work without microphone access")
	if capture:
		await verifier.shot(game, "voice", .55)
	voice.dialog.find_child("ToggleVoice", true, false).pressed.emit()
	if not voice.bar.find_child("PushToTalk", true, false) or audio.mic:
		return fail(tree, "Joining must listen without opening the microphone")
	guest.connect_to_url(game.address)
	var incoming = {"type": "voice", "match": 1, "rev": 0, "code": game.code, "audio": frame}
	var transmitted = false
	var received = false
	while Time.get_ticks_msec() < deadline:
		await tree.process_frame
		guest.poll()
		while guest.get_available_packet_count():
			var msg = JSON.parse_string(guest.get_packet().get_string_from_utf8())
			if msg.has("catalog"):
				guest.send_text(
					JSON.stringify({"type": "join", "code": game.code, "name": "Rowan", "skin": 1})
				)
			elif msg.has("ticket"):
				guest.send_text(
					JSON.stringify(
						{"type": "listen", "code": game.code, "match": 1, "rev": 0, "enabled": true}
					)
				)
			elif msg.get("voice") == "p0" and not received:
				for sample in audio.decode(msg.audio):
					if absf(sample.x) > .05:
						received = true
						voice.release(true)
						guest.send_text(JSON.stringify(incoming))
						break
		if voice.peers.size() == 2 and not transmitted:
			transmitted = true
			voice.begin(true, tone)
		if received and audio.outputs.has("p1") and game.world.actors.p1.badge.visible:
			if capture:
				await verifier.shot(game, "talk", .08)
			if not is_equal_approx(audio.outputs.p1.player.volume_db, -5.0 + linear_to_db(0.45)):
				return fail(tree, "New speaker did not use the selected volume")
			audio.set_volume(100)
			if not is_equal_approx(audio.outputs.p1.player.volume_db, -5.0):
				return fail(tree, "Active speaker volume did not update")
			voice.mute("p1")
			if audio.outputs.has("p1"):
				return fail(tree, "Muting should drop queued audio")
			if capture:
				await verifier.shot(game, "mixer", .18)
			var picker = voice.dialog.find_child("MicrophoneMode", true, false)
			if not picker or picker.selected != 0:
				return fail(tree, "Push to talk setting missing")
			picker.item_selected.emit(1)
			voice.close_dialog()
			if audio.holding or not voice.bar.find_child("ToggleMic", true, false):
				return fail(tree, "Choosing open mic must leave the mic muted")
			voice.toggle_mic(tone)
			voice.release(false)
			voice.release(true)
			audio.began -= 61000
			await tree.create_timer(.25).timeout
			if not audio.continuous or not audio.speaking():
				return fail(tree, "Open mic stopped on release or timed out")
			guest.poll()
			var heard = false
			while guest.get_available_packet_count():
				var packet = JSON.parse_string(guest.get_packet().get_string_from_utf8())
				if packet.get("voice") == "p0":
					heard = true
			if not heard:
				return fail(tree, "No open microphone audio delivered")
			voice.talk.pressed.emit()
			if audio.holding or audio.mic.stream != null:
				return fail(tree, "Open mic mute did not stop capture")
			voice.toggle_mic(tone)
			voice.set_mode(0)
			if audio.holding or not voice.bar.find_child("PushToTalk", true, false):
				return fail(tree, "Mode change left mic active")
			voice.set_mode(1)
			for cause in ["focus", "channel"]:
				voice.toggle_mic(tone)
				if not audio.holding:
					return fail(tree, "Cannot unmute before testing " + cause)
				if cause == "focus":
					voice.focused = false
				else:
					game.state.voiceChannel = ""
				voice.refresh()
				if audio.holding or audio.mic.stream != null:
					return fail(tree, "Mic survived loss of " + cause)
				voice.focused = true
				game.state.voiceChannel = "Party"
				voice.refresh()
				while voice.peers.size() < 2 and Time.get_ticks_msec() < deadline:
					await tree.process_frame
				if audio.holding or voice.peers.size() < 2 or not voice.open_mic():
					return fail(tree, "Voice must resume muted after " + cause)
			voice.toggle_mic(tone)
			voice.toggle()
			game.profile.open_mic = previous_mode
			if voice.joined or audio.holding or audio.mic.playing or audio.mic.stream != null:
				return fail(tree, "Voice was still on")
			game.social.show("p1")
			if capture:
				await verifier.shot(game, "cards", .5)
			game.social.close()
			guest.close()
			game.leave()
			while not game.state.is_empty() and Time.get_ticks_msec() < deadline:
				await tree.process_frame
			if not game.state.is_empty():
				return fail(tree, "Could not leave test party")
			print(
				"Verified synthetic speech, push to talk, open mic, two-way transport, playback, 3D indicator and mute"
			)
			return true
	return fail(tree, "Voice did not reach both seats")


func fail(tree, reason):
	push_error(reason)
	tree.quit(1)
	return false
