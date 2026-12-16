extends SceneTree

# Exercise the real streams with Godot's dummy audio driver. Only a synthetic
# voice activity flag is used here. No microphone or server is opened.
const Sound = preload("res://village_audio.gd")
var sound = Sound.new()
var failed = false
var captured = AudioEffectCapture.new()
var demo = PackedVector2Array()
var preview = "--sound-preview" in OS.get_cmdline_user_args()


class Voice:
	var outputs = {}
	var local = false

	func speaking():
		return local


var voice = Voice.new()


func _initialize():
	run.call_deferred()


func check(ok, why):
	if not ok:
		push_error(why)
		failed = true


func listen(seconds):
	var start = Time.get_ticks_usec()
	var last = start
	var peak = 0.0
	while Time.get_ticks_usec() - start < seconds * 1000000:
		await process_frame
		var now = Time.get_ticks_usec()
		sound.tick((now - last) / 1000000.0, voice)
		last = now
		var count = captured.get_frames_available()
		if count:
			var buffer = captured.get_buffer(count)
			for pair in buffer:
				peak = maxf(peak, maxf(absf(pair.x), absf(pair.y)))
			if preview:
				demo.append_array(buffer)
	return peak


func check_villages():
	var maps = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json")).villages
	var paths = {}
	for region in maps:
		var folder = "res://audio/villages/" + region.name.to_lower().replace(" ", "_") + "/"
		sound.phase("TOUR", region.name)
		for key in Sound.STEMS:
			var stream = sound.layers[key].stream
			check(stream.resource_path == folder + key + ".ogg", "Wrong stem " + folder + key)
			check(stream.loop and stream.get_length() > 2, "Invalid loop " + folder + key)
			paths[stream.resource_path] = true
		await listen(.06)
		check(sound.layers.theme.playing and sound.layers.shadow.playing, "Silent tour")
		var theme = sound.layers.theme
		sound.phase("NIGHT", region.name)
		var index = sound.cue_index
		sound.phase("WITCH_ACTION", region.name)
		check(sound.cue_index == index and sound.layers.theme == theme, "Night restarted")
		sound.cue("clue")
		for key in ["call", "find"]:
			var stream = sound.effects[(index + (2 if key == "call" else 0)) % 3].stream
			check(stream.resource_path == folder + key + ".ogg", "Wrong cue " + folder + key)
			check(not stream.loop and stream.get_length() > .1, "Invalid cue " + folder + key)
			paths[stream.resource_path] = true
	check(paths.size() == maps.size() * 5, "Village audio reused")
	for pair in [
		["NIGHT", "night"],
		["DAY_DISCUSSION", "day"],
		["DAY_VOTING", "vote"],
		["GAME_OVER", "results"]
	]:
		sound.phase(pair[0], maps.back().name)
		var peak = await listen(1.5)
		check(peak > .001 and peak < .99, "Unexpected village level " + str(peak))
		for key in sound.layers:
			check(sound.layers[key].playing == Sound.VILLAGE_MIX[pair[1]].has(key), "Layer " + key)
	sound.set_enabled(false)
	sound.phase("LOBBY", maps.front().name)
	await listen(.2)
	check(await listen(.2) == 0, "Muted village switch")
	sound.set_enabled(true)
	check(await listen(.6) > .001 and sound.layers.theme.playing, "Silent village on resume")
	sound.phase("HOME")
	await listen(1.6)
	check(sound.layers.title.playing and not sound.layers.old_theme.playing, "Menu transition")


func run():
	var game = preload("res://ui.gd").new()
	root.add_child(game)
	game.setup()
	sound.setup(game)
	captured.buffer_length = 1.0
	AudioServer.add_bus_effect(0, captured)
	for stream in Sound.LOOPS.values():
		check(stream.loop and stream.get_length() > 20, "Invalid loop")
	for stream in Sound.CUES.values():
		check(stream.get_length() > .1 and stream.get_length() < 3, "Invalid cue")
	sound.set_enabled(true)
	for pair in [
		["HOME", "title"], ["NIGHT", "night"], ["DAY_DISCUSSION", "day"], ["DAY_VOTING", "vote"]
	]:
		sound.phase(pair[0])
		var peak = await listen(8.0 if preview else 1.6)
		check(peak > .004 and peak < .99, "Unexpected audio level " + str(peak))
		for key in sound.layers:
			check(sound.layers[key].playing == Sound.SCENES[pair[1]].has(key), "Layer " + key)
		var index = sound.cue_index
		sound.phase(pair[0])
		check(sound.cue_index == index, "Duplicate cue")
		if pair[1] == "night":
			sound.phase("WITCH_ACTION")
			check(sound.cue_index == index, "Repeated night cue")
			sound.cue("flip")
		if pair[1] == "day":
			sound.cue("clue")
		if preview:
			await listen(1.2)
	voice.local = true
	await listen(.3)
	check(sound.mix < .4, "Voice did not lower music")
	voice.local = false
	voice.outputs["guest"] = true
	await listen(.2)
	check(sound.mix < .4, "Received voice did not lower music")
	voice.outputs.clear()
	await listen(.9)
	check(sound.mix == 1.0, "Mix did not recover")
	sound.phase("GAME_OVER")
	for key in ["choose", "victory", "defeat"]:
		sound.cue(key)
		await listen(Sound.CUES[key].get_length() + .25 if preview else .15)
	var end_frame = demo.size()
	sound.set_enabled(false)
	sound.phase("NIGHT")
	sound.cue("flip")
	await listen(.2)
	check(await listen(.2) == 0, "Mute leaked audio")
	sound.set_enabled(true)
	check(await listen(.6) > .001 and sound.layers.night.playing, "Resume current phase")
	await check_villages()
	sound.set_enabled(false)
	# Give the mixer a few buffers to release the last Ogg playback objects.
	await create_timer(.2).timeout
	AudioServer.remove_bus_effect(0, AudioServer.get_bus_effect_count(0) - 1)
	if preview:
		demo.resize(end_frame)
		var pcm = PackedByteArray()
		pcm.resize(demo.size() * 4)
		for i in demo.size():
			pcm.encode_s16(i * 4, clampi(roundi(demo[i].x * 32767), -32768, 32767))
			pcm.encode_s16(i * 4 + 2, clampi(roundi(demo[i].y * 32767), -32768, 32767))
		var stream = AudioStreamWAV.new()
		stream.format = AudioStreamWAV.FORMAT_16_BITS
		stream.mix_rate = int(AudioServer.get_mix_rate())
		stream.stereo = true
		stream.data = pcm
		var folder = ProjectSettings.globalize_path("res://../../.superpowers/vertex-audio")
		DirAccess.make_dir_recursive_absolute(folder)
		check(stream.save_to_wav(folder.path_join("preview.wav")) == OK, "Preview export")
	if not failed:
		print("Verified shared and village soundtracks, cues, phase fades, voice ducking and mute")
	quit(1 if failed else 0)
