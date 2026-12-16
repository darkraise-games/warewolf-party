extends SceneTree

# Drive the same private snapshot/command interface as the native solo player.
const Room = preload("res://nearby_room.gd")
var data
var log_entry


func play(config):
	var game = Room.new()
	var err = game.setup(data, config)
	if err:
		return err
	game.add_player({"name": "Player"})
	game.start()
	var previous = -1
	for step in 220:
		var view = game.snapshot("p0")
		log_entry.phase = view.phase
		log_entry.round = view.round
		log_entry.steps = step
		if view.players.size() != config.seats or view.rev < previous:
			return "Invalid seat count or revision"
		previous = view.rev
		if view.phase == "GAME_OVER":
			if not view.winner or not view.players.all(func(p): return p.role != ""):
				return "Incomplete result"
			if (
				view.won != ("p0" in view.winnerIds)
				or not view.winnerIds.all(func(id): return game.people.has(id))
			):
				return "Winner mismatch"
			log_entry.winner = view.winner
			log_entry.reason = view.result
			return ""
		if view.players.any(func(p): return p.role != ""):
			return "Early role reveal"
		if view.canSearch:
			err = game.command(
				"p0", {"type": "search", "place": randi_range(0, 2), "match": view.match, "rev": view.rev}
			)
			if err or game.can_search("p0"):
				return "Search failed " + err
			log_entry.searches += 1
		var others = view.players.filter(func(p): return p.alive and p.id != "p0")
		if view.phase == "DAY_DISCUSSION" and view.players[0].alive and others:
			err = game.command(
				"p0",
				{
					"type": "say",
					"kind": ["ask", "accuse", "why", "defend", "promise"].pick_random(),
					"target": others.pick_random().id,
					"match": view.match,
					"rev": view.rev
				}
			)
			if err:
				return err
			log_entry.statements += 1
		var cmd = {"type": "next", "match": view.match, "rev": view.rev}
		if view.actions:
			var action = view.actions.pick_random()
			var ids = action.ids.duplicate()
			ids.shuffle()
			if ids.size() < action.count:
				return "Impossible action " + action.label
			cmd.type = "act"
			cmd.action = action.label
			cmd.targets = ids.slice(0, action.count)
			log_entry.actions[action.label] = log_entry.actions.get(action.label, 0) + 1
		err = game.command("p0", cmd)
		if err:
			return str(err, " ", cmd)
	return "Phase limit exceeded"


func _initialize():
	data = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	var out = FileAccess.open(OS.get_cmdline_user_args()[0], FileAccess.WRITE)
	if not out:
		quit(1)
		return
	var failures = 0
	for i in range(280):
		var seats = 3 + i % 14
		var decks = data.layouts.keys().filter(func(k): return data.layouts[k].has(str(seats)))
		var deck = "quick" if seats < 6 else decks[(i / 14 + seats * 5) % decks.size()]
		var config = {"solo": true, "seats": seats, "deck": deck, "difficulty": i % 3, "explore": i % 4 < 2}
		seed(730000 + i)
		log_entry = {
			"id": i + 1,
			"mode": "native",
			"seats": seats,
			"deck": deck,
			"clients": 1,
			"seed": 730000 + i,
			"difficulty": i % 3,
			"actions": {},
			"searches": 0,
			"statements": 0
		}
		var start = Time.get_ticks_usec()
		var issue = play(config)
		log_entry.ms = (Time.get_ticks_usec() - start) / 1000.0
		if issue:
			failures += 1
			log_entry.error = issue
		out.store_line(JSON.stringify(log_entry))
	out.close()
	print("Native offline: ", 280 - failures, " finished, ", failures, " errors")
	quit(1 if failures else 0)
