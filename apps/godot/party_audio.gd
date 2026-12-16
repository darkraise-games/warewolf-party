extends Node

# One 50 ms mono PCM16 frame. Server and web worklet use the same format.
const RATE = 16000
const SAMPLES = 800
const BYTES = SAMPLES * 2
const BUS = "Party microphone"
var capture: AudioEffectCapture
var mic: AudioStreamPlayer
var browser
var outputs = {}
var volume = 100
var holding = false
var continuous = false
var speech_until = 0
var pointer = false
var began = 0
signal outgoing(audio)
signal problem(message)


func set_volume(percent):
	volume = clampi(int(percent), 0, 100)
	if volume == 0:
		for id in outputs.keys():
			discard(id)
		return
	for output in outputs.values():
		output.player.volume_db = playback_db()


func playback_db():
	return -80.0 if volume == 0 else -5.0 + linear_to_db(volume / 100.0)


func _ready():
	if OS.has_feature("web"):
		browser = JavaScriptBridge.get_interface("hollowMic")


func start(from_pointer, source: AudioStream = null, hands_free = false):
	if holding:
		return
	if source == null and OS.has_feature("android") and not OS.request_permission("RECORD_AUDIO"):
		problem.emit("Allow microphone access, then try again.")
		return
	continuous = hands_free
	pointer = from_pointer and not continuous
	holding = true
	began = Time.get_ticks_msec()
	if OS.has_feature("web"):
		if browser == null:
			stop()
			problem.emit("Microphone unavailable. Reload the latest game build.")
			return
		browser.start(pointer)
		return
	if not mic:
		# Keep capture on a muted bus. Never feed the player's own voice to speakers.
		AudioServer.add_bus()
		var index = AudioServer.bus_count - 1
		AudioServer.set_bus_name(index, BUS)
		AudioServer.set_bus_mute(index, true)
		capture = AudioEffectCapture.new()
		capture.buffer_length = .3
		AudioServer.add_bus_effect(index, capture)
		mic = AudioStreamPlayer.new()
		mic.bus = BUS
		add_child(mic)
	mic.stream = source if source != null else AudioStreamMicrophone.new()
	capture.clear_buffer()
	mic.play()


func stop():
	if holding and browser != null:
		browser.stop()
	if mic:
		mic.stop()
		mic.stream = null
	if capture:
		capture.clear_buffer()
	holding = false
	continuous = false
	speech_until = 0
	pointer = false


static func encode(source):
	var packet = PackedByteArray()
	packet.resize(BYTES)
	var first = 0
	for i in range(SAMPLES):
		var end = (i + 1) * source.size() / SAMPLES
		var mono = 0.0
		for j in range(first, end):
			mono += source[j].x + source[j].y
		mono /= 2.0 * maxi(1, end - first)
		packet.encode_s16(2 * i, roundi(clampf(mono, -1.0, 1.0) * 32767))
		first = end
	return Marshalls.raw_to_base64(packet)


static func decode(audio):
	if not audio is String or audio.length() != 2136:
		return PackedVector2Array()
	var packet = Marshalls.base64_to_raw(audio)
	var pcm = PackedVector2Array()
	if packet.size() == BYTES:
		pcm.resize(SAMPLES)
		for i in range(SAMPLES):
			pcm[i] = Vector2.ONE * (packet.decode_s16(2 * i) / 32768.0)
	return pcm


func receive(id, audio):
	if volume == 0:
		return false
	var pcm = decode(audio)
	if pcm.is_empty():
		return false
	if not outputs.has(id):
		var generator = AudioStreamGenerator.new()
		generator.mix_rate = RATE
		generator.buffer_length = .3
		var player = AudioStreamPlayer.new()
		player.stream = generator
		player.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
		player.volume_db = playback_db()
		add_child(player)
		player.play()
		outputs[id] = {"player": player, "stream": player.get_stream_playback(), "until": 0}
	var output = outputs[id]
	var stream = output.stream
	if not stream or not stream.can_push_buffer(SAMPLES):
		return false
	# A small lead at the start of each utterance absorbs network jitter.
	if output.until < Time.get_ticks_msec() and stream.can_push_buffer(2 * SAMPLES):
		var lead = PackedVector2Array()
		lead.resize(SAMPLES)
		stream.push_buffer(lead)
	output.until = Time.get_ticks_msec() + 380
	return stream.push_buffer(pcm)


func discard(id):
	if outputs.has(id):
		var player = outputs[id].player
		player.stop()
		player.queue_free()
		outputs.erase(id)


func silence():
	stop()
	for id in outputs.keys():
		discard(id)


func _exit_tree():
	silence()
	var index = AudioServer.get_bus_index(BUS)
	if index > 0 and capture:
		AudioServer.remove_bus(index)


func speaking():
	return holding and (not continuous or Time.get_ticks_msec() < speech_until)


func send_frame(data):
	# Suppress quiet open-mic frames. Keep short pauses and the ends of words.
	if continuous:
		var pcm = Marshalls.base64_to_raw(data)
		for i in range(0, pcm.size() - 1, 2):
			if absi(pcm.decode_s16(i)) >= 64:
				speech_until = Time.get_ticks_msec() + 350
				break
		if not speaking():
			return
	outgoing.emit(data)


func _process(_delta):
	var now = Time.get_ticks_msec()
	for id in outputs.keys():
		if outputs[id].until < now:
			discard(id)
	if not holding:
		return
	if not continuous and now - began > 60000:
		stop()
		problem.emit("Talk paused after one minute. Hold again to continue.")
		return
	if browser != null:
		var error = str(browser.error())
		if not error.is_empty():
			stop()
			problem.emit(error)
			return
		for i in range(4):
			var data = str(browser.read())
			if data.is_empty():
				break
			send_frame(data)
		return
	var count = roundi(AudioServer.get_mix_rate() / 20.0)
	if capture.get_frames_available() > count * 4:
		capture.clear_buffer()
	while holding and capture.can_get_buffer(count):
		send_frame(encode(capture.get_buffer(count)))
