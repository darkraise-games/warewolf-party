extends RefCounted

# The menu and rooms without a village use the shared score.
const LOOPS = {
	"title": preload("res://audio/title.ogg"),
	"day": preload("res://audio/day.ogg"),
	"night": preload("res://audio/night.ogg"),
	"vote": preload("res://audio/vote.ogg"),
	"hearth": preload("res://audio/hearth.ogg"),
	"grove": preload("res://audio/grove.ogg"),
}
const CUES = {
	"flip": preload("res://audio/flip.wav"),
	"choose": preload("res://audio/choose.wav"),
	"dawn": preload("res://audio/dawn.wav"),
	"dusk": preload("res://audio/dusk.wav"),
	"ballot": preload("res://audio/ballot.wav"),
	"clue": preload("res://audio/clue.wav"),
	"victory": preload("res://audio/victory.wav"),
	"defeat": preload("res://audio/defeat.wav"),
}
const SCENES = {
	"title": {"title": .46, "hearth": .08},
	"day": {"day": .28, "grove": .16},
	"night": {"night": .32, "hearth": .065},
	"vote": {"vote": .32, "grove": .09},
	"results": {"hearth": .06},
}
const VILLAGE_MIX = {
	"title": {"theme": .43, "shadow": .18},
	"day": {"theme": .32, "shadow": .12},
	"night": {"theme": .16, "shadow": .36},
	"vote": {"theme": .14, "shadow": .2, "pulse": .28},
	"results": {"shadow": .14},
}
const STEMS = ["theme", "shadow", "pulse"]
var village = ""
var village_cues = {}
var layers = {}
var effects = []
var scene = ""
var enabled = false
var mix = 1.0
var cue_index = 0


func setup(game):
	for key in LOOPS:
		var player = game.theme_music if key == "title" else make_player(game)
		player.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
		player.stream = LOOPS[key]
		player.volume_db = -80.0
		layers[key] = player
	for key in STEMS:
		for slot in [key, "old_" + key]:
			var player = make_player(game)
			player.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
			layers[slot] = player
	for i in 3:
		effects.append(make_player(game))


func make_player(game):
	var player = AudioStreamPlayer.new()
	game.add_child(player)
	return player


func set_enabled(value):
	enabled = value
	if not enabled:
		for player in layers.values() + effects:
			player.stop()
			player.volume_db = -80.0


func switch_village(location):
	if location == village:
		return
	var folder = "res://audio/villages/" + location.to_lower().replace(" ", "_") + "/"
	village = location
	village_cues.clear()
	if not village.is_empty():
		village_cues.dusk = load(folder + "call.ogg")
		village_cues.clue = load(folder + "find.ogg")
	# Keep at most one outgoing set, even when paging rapidly through the atlas.
	for key in STEMS:
		var old = "old_" + key
		if layers[key].playing:
			var outgoing = layers[key]
			layers[key] = layers[old]
			layers[old] = outgoing
		layers[key].stop()
		layers[key].stream = null if village.is_empty() else load(folder + key + ".ogg")


func phase(value, location = ""):
	switch_village(location)
	var next = "night"
	match value:
		"HOME", "LOBBY", "TOUR":
			next = "title"
		"DAY_DISCUSSION":
			next = "day"
		"DAY_VOTING":
			next = "vote"
		"GAME_OVER":
			next = "results"
		"HUNTER_SHOT":
			if scene in ["day", "vote", "night"]:
				return
	if scene == next:
		return
	scene = next
	match scene:
		"day":
			cue("dawn")
		"night":
			cue("dusk")
		"vote":
			cue("ballot")


func cue(key):
	if not enabled:
		return
	var player = effects[cue_index]
	cue_index = (cue_index + 1) % effects.size()
	player.stream = village_cues.get(key, CUES[key])
	player.volume_db = -6.0 if key in ["victory", "defeat"] else -12.0
	player.play()


func tick(delta, voice):
	if not enabled or scene.is_empty():
		return
	var talking = voice.speaking() or not voice.outputs.is_empty()
	mix = move_toward(mix, .32 if talking else 1.0, delta * (6.0 if talking else 1.1))
	var targets = SCENES[scene] if village.is_empty() else VILLAGE_MIX[scene]
	for key in layers:
		var player = layers[key]
		var target = targets.get(key, 0.0) * mix
		if not player.playing:
			if target <= 0:
				continue
			player.volume_db = -80.0
			player.play()
		# Use linear gain so a new track is audible immediately even on
		# short turns. A reversal fades the same stream back in at its position.
		var speed = 1.8 if talking and target > 0 else .35
		var gain = move_toward(db_to_linear(player.volume_db), target, delta * speed)
		if gain <= .0001:
			player.stop()
			if key.begins_with("old_"):
				player.stream = null
		else:
			player.volume_db = linear_to_db(gain)
