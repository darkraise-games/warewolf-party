extends RefCounted

# One private match per nearby host. Never send the authoritative dictionaries to a peer.
const PACK = ["WEREWOLF", "WOLF_CUB", "ALPHA_WEREWOLF", "WHITE_WEREWOLF", "BEAUTY_WEREWOLF"]
const NAMES = [
	"Ash",
	"Briar",
	"Cora",
	"Dorian",
	"Elin",
	"Flint",
	"Gale",
	"Hazel",
	"Iris",
	"Jasper",
	"Kit",
	"Linden",
	"Rowan",
	"Fern",
	"Wren",
	"Oak"
]
var code = Crypto.new().generate_random_bytes(4).hex_encode().to_upper()
var rules
var descriptions = {
	"SCOUT": {"name": "Scout", "info": "Check one player, then help the village identify the wolf."}
}
var deck
var seats
var difficulty
var solo
var village = 0
var stage_id = -1
var goal = ""
var explore
var practice
var composition = []
var cards = []
var people = {}
var roles = {}
var phase = "LOBBY"
var match_no = 1
var rev = 0
var day = 0
var paused = false
var paused_by = ""
var used_pause = {}
var turn_seconds = 60
var expires = 0
var frozen_ms = 0
var acted = {}
var done = {}
var decisions = {}
var facts = {}
var trails = {}
var crossed = {}
var lines = []
var whispers = {}
var record = []
var news = []
var recap = []
var winner = ""
var winners = []
var result = ""
var lovers = []
var charms = {}
var spent = {}
var previous = {}
var known = {}
var attacks = []
var runoff = []
var suppressed = false
var sick = -1
var cub = -1
var hunters = []
var following = ""
var pledges = {}
var compared = {}
var exposed = []


static func check_cards(list, catalog):
	if not list is Array or list.size() < 6 or list.size() > int(catalog.maxSeats):
		return "Choose a valid deck and seat count."
	var wolves = 0
	for card in list:
		if not card is String or not catalog.roles.any(func(entry): return entry.id == card):
			return "Unknown role."
		if card in PACK:
			wolves += 1
		if card not in ["WEREWOLF", "VILLAGER"] and list.count(card) > 1:
			return "Use each special role only once."
	if not wolves or wolves * 2 >= list.size():
		return "The pack must have at least one member and be in the minority."
	return ""


func setup(data, msg):
	rules = data
	var choice = msg.get("village", 0)
	if not Dress.valid_index(choice, data.villages.size()):
		return "Invalid village."
	village = int(choice)
	for role in data.catalog.roles:
		descriptions[role.id] = role
	solo = msg.get("solo") == true
	var seconds = msg.get("turnSeconds", 60)
	if typeof(seconds) not in [TYPE_INT, TYPE_FLOAT] or seconds != floor(seconds) or seconds < 15 or seconds > 300:
		return "Choose a turn length between 15 and 300 seconds."
	turn_seconds = int(seconds)
	if solo and msg.get("chapter", -1) != -1:
		if not Dress.valid_index(msg.chapter, data.catalog.chapters.size()):
			return "Unknown chapter."
		stage_id = int(msg.chapter)
		msg = data.catalog.chapters[stage_id]
		village = int(msg.village)
		goal = msg.goal
	deck = msg.get("deck", "classic")
	seats = int(msg.get("seats", 6))
	if seats < 3 or seats > int(data.catalog.maxSeats):
		return "Invalid seat count."
	difficulty = clampi(int(msg.get("difficulty", 1)), 0, 2)
	practice = msg.get("role", "") if solo else ""
	explore = msg.get("explore") == true and deck != "quick"
	if deck == "quick" and seats in [3, 4, 5]:
		cards = ["WEREWOLF"]
		if seats >= 4:
			cards.append("SCOUT")
		while cards.size() < seats:
			cards.append("VILLAGER")
	elif deck == "custom" and seats >= 6 and seats <= int(data.catalog.maxSeats):
		var list = msg.get("roles")
		if not list is Array or list.size() != seats:
			return "Choose one role per seat."
		var error = check_cards(list, data.catalog)
		if error:
			return error
		cards = list.duplicate()
	else:
		for entry in data.layouts.get(deck, {}).get(str(seats), []):
			for n in int(entry.count):
				cards.append(entry.role)
	if cards.size() != seats:
		return "Choose a valid deck and seat count."
	for card in cards:
		if composition.all(func(e): return e.role != card):
			composition.append({"role": card, "count": cards.count(card)})
	return ""


const Dress = preload("res://costume.gd")


func add_player(msg, bot = false):
	var appearance = Dress.appearance(msg)
	for n in seats:
		var id = "p" + str(n)
		if people.has(id):
			continue
		var title = str(msg.get("name", NAMES[n])).strip_edges().left(14).replace("\n", " ")
		if title.is_empty():
			title = NAMES[n]
		if people.values().any(func(p): return p.name == title):
			title += " " + str(n + 1)
		people[id] = {
			"id": id,
			"name": title,
			"skin": clampi(int(str(msg.get("skin", n % 12))), 0, 11),
			"look": appearance.look,
			"outfit": n % 6 if bot else appearance.outfit,
			"accessory": n % 4 if bot else appearance.accessory,
			"online": true,
			"alive": true,
			"bot": bot,
			"ready": bot,
			"style": "Villager" if bot else "Player"
		}
		return id
	return ""


func maybe_start():
	if phase == "LOBBY" and people and people.values().all(func(p): return p.online and p.ready):
		start()


func start():
	while people.size() < seats:
		add_player({}, true)
	var pile = cards.duplicate()
	pile.shuffle()
	if practice in pile:
		pile.erase(practice)
		pile.push_front(practice)
	for id in people:
		roles[id] = pile.pop_front()
		facts[id] = []
		trails[id] = []
		whispers[id] = []
		known[id] = {}
	day = 1
	enter("CUPID_LINK" if "CUPID" in roles.values() else "NIGHT")


func alive():
	return people.keys().filter(func(id): return people[id].alive)


func wolf(id):
	return roles.get(id) in PACK


func pack():
	return alive().filter(wolf)


func title(id):
	return people.get(id, {}).get("name", "Nobody")


func names(ids):
	return ", ".join(ids.map(title))


func skill(id):
	var role = roles.get(id, "")
	return "VILLAGER" if suppressed and not wolf(id) and role not in ["TANNER", "FOOL"] else role


func faction(id):
	return "Wolf" if wolf(id) else "Neutral" if roles[id] in ["TANNER", "FOOL"] else "Village"


func enter(next_phase):
	rev += 1
	phase = next_phase
	expires = 0 if solo or phase == "GAME_OVER" else Time.get_ticks_msec() + turn_seconds * 1000
	done.clear()
	acted.clear()
	for id in whispers:
		whispers[id].clear()
	decisions.clear()
	if phase == "NIGHT":
		attacks.clear()
		crossed.clear()
		for id in alive():
			crossed[id] = randi_range(0, 2)
	if phase == "DAY_DISCUSSION":
		pledges.clear()
		if explore and pack():
			var trail = crossed[pack().pick_random()]
			for id in crossed:
				if not people[id].alive:
					crossed[id] = trail
		var speakers = alive().filter(func(x): return people[x].bot)
		speakers.shuffle()
		for id in speakers.slice(0, 5):
			if randf() < .72:
				var suspect = choose(id, others(id))
				if suspect != "":
					var recent = lines.filter(func(x): return x.round == day and x.target == suspect)
					if recent.size() >= 2:
						continue
					var comments = [
						"I suspect %.",
						"Can % explain last night?",
						"I am watching %.",
						"% has my vote.",
						"Something is off about %."
					]
					speak(
						id,
						"accuse",
						suspect,
						comments[lines.size() % comments.size()].replace("%", title(suspect))
					)


func others(id):
	var ids = alive()
	ids.erase(id)
	return ids


func option(label, ids = [], count = 1):
	return {"label": label, "ids": ids, "count": count}


func actions(id):
	var opts = []
	if not people.has(id) or done.has(id) or acted.has(id) or paused:
		return opts
	var ids = others(id)
	if phase == "HUNTER_SHOT":
		return [option("Final shot", ids)] if hunters.has(id) else []
	if not people[id].alive:
		return opts
	var role = skill(id)
	match phase:
		"CUPID_LINK":
			if role == "CUPID":
				opts.append(option("Link lovers", alive(), 2))
		"DAY_DISCUSSION":
			if role == "KNIGHT" and not spent.has("Challenge"):
				opts.append(option("Challenge", ids))
		"DAY_VOTING":
			if not runoff.is_empty():
				ids = ids.filter(func(x): return runoff.has(x))
			if not spent.has("voteless" + id) and not ids.is_empty():
				opts.append(option("Vote", ids))
		"WITCH_ACTION":
			if role == "WITCH":
				if not spent.has("Heal") and attacks:
					opts.append(option("Heal", attacks))
				if not spent.has("Poison"):
					opts.append(option("Poison", ids))
		"NIGHT":
			if deck == "quick":
				if role == "SCOUT":
					opts.append(option("Scout", ids))
			elif wolf(id):
				var prey = ids.filter(func(x): return not wolf(x))
				if sick != day and not decisions.has(id) and prey:
					if cub == day and prey.size() > 1:
						opts.append(option("Two attacks", prey, 2))
						opts.append(option("One attack", prey))
					else:
						opts.append(option("Hunt", prey))
					if extra(id).size():
						opts.append(option("Pass hunt", [], 0))
				else:
					opts = extra(id)
			elif role == "MEDIUM":
				var fallen = people.keys().filter(func(x): return not people[x].alive)
				if fallen:
					opts.append(option("Commune", fallen))
			elif role == "CARTOGRAPHER" and ids.size() >= 2:
				opts.append(option("Survey", ids, 2))
			elif role == "SEER":
				opts.append(option("Investigate", ids))
			elif role in ["DOCTOR", "GUARD", "DEFENDER"]:
				if role == "DOCTOR":
					ids.append(id)
				ids.erase(previous.get(id))
				if ids:
					opts.append(option("Protect", ids))
			elif role == "FORTUNE_TELLER" and ids.size() >= 2:
				opts.append(option("Compare", ids, 2))
			elif role == "LITTLE_GIRL":
				opts.append(option("Peek", [], 0))
			elif role == "VIGILANTE" and not spent.has("Shoot"):
				opts.append(option("Shoot", ids))
	return opts


func extra(id):
	var targets = others(id)
	match roles[id]:
		"ALPHA_WEREWOLF":
			targets = targets.filter(func(x): return not wolf(x))
			if targets and not spent.has("Convert"):
				return [option("Convert", targets)]
		"BEAUTY_WEREWOLF":
			if not spent.has("Charm"):
				return [option("Charm", targets)]
		"WHITE_WEREWOLF":
			targets = targets.filter(wolf)
			if day % 2 == 0 and targets:
				return [option("Betray", targets)]
	return []


func choose(id, ids):
	var best = ""
	var score = -INF
	for x in ids:
		var weight = randf()
		if phase in ["DAY_DISCUSSION", "DAY_VOTING"]:
			if wolf(id) and wolf(x):
				weight -= 2
			if known[id].has(x):
				weight += 3 if known[id][x] else -2
			var witnesses = {}
			for line in lines.slice(-32):
				if line.round != day or line.target != x:
					continue
				if line.kind in ["defend", "clear"]:
					witnesses[line.speaker] = -.12
				if line.kind in ["promise", "accuse", "expose"]:
					witnesses[line.speaker] = .08
			for weight_delta in witnesses.values():
				weight += weight_delta * (1 + difficulty)
			for entry in record.slice(-32):
				if entry.speaker == x and entry.kind == "broken":
					weight += difficulty * .1
		if x in lovers and id in lovers:
			weight -= 4
		if weight > score:
			score = weight
			best = x
	return best


func act(id, action, targets):
	if not decisions.has(id):
		decisions[id] = {}
	decisions[id][action] = targets
	if action in ["Challenge", "Convert", "Charm", "Shoot", "Heal", "Poison"]:
		spent[action] = true
	recap.append("R%d  ·  %s  /  %s   %s" % [day, title(id), action, names(targets)])
	if action not in ["Hunt", "Two attacks", "One attack", "Pass hunt"] or extra(id).is_empty():
		acted[id] = true
		if solo or people[id].bot:
			done[id] = true


func automate(id):
	for step in 2:
		var opts = actions(id)
		if opts.is_empty():
			break
		var a = opts.front()
		if a.label in ["Shoot", "Challenge", "Poison"] and randf() > .18:
			break
		var ids = a.ids.duplicate()
		var targets = []
		for i in a.count:
			var x = choose(id, ids)
			if x == "":
				return
			targets.append(x)
			ids.erase(x)
		var before = rev
		act(id, a.label, targets)
		if rev != before:
			return
		if done.has(id):
			break
	done[id] = true


func can_pause(id):
	return (
		not solo and not paused and people.has(id) and not people[id].bot
		and not used_pause.has(id) and phase in ["DAY_DISCUSSION", "DAY_VOTING"]
	)


func resume_turn(now):
	paused = false
	paused_by = ""
	expires = now + frozen_ms
	advance()


func tick(now):
	if not expires or now < expires:
		return false
	if paused:
		resume_turn(expires)
	if expires and now >= expires:
		advance(true)
	return true


func advance(timeout = false):
	if phase in ["GAME_OVER", "LOBBY"] or paused:
		return
	for id in people:
		if not timeout and not people[id].bot and people[id].online and not done.has(id):
			return
	for id in people:
		if not done.has(id) and (people[id].bot or not people[id].online):
			var before = rev
			automate(id)
			if rev != before:
				return
	match phase:
		"CUPID_LINK":
			lovers = targets_for("Link lovers")
			if not lovers:
				lovers = alive()
				lovers.shuffle()
				lovers.resize(2)
			for id in lovers:
				facts[id].append("Bound for life · " + names(lovers))
			enter("NIGHT")
		"NIGHT":
			night()
		"WITCH_ACTION":
			dawn()
		"HUNTER_SHOT":
			hunters.clear()
			for x in targets_for("Final shot"):
				die(x)
			after_deaths(following)
		"DAY_DISCUSSION":
			for id in decisions:
				if decisions[id].has("Challenge"):
					var target = decisions[id].Challenge[0]
					news.append(title(id) + " challenged " + title(target) + ".")
					if not wolf(target):
						die(id)
					die(target)
					after_deaths("DAY_VOTING")
					return
			enter("DAY_VOTING")
		"DAY_VOTING":
			tally()


func targets_for(label):
	var targets = []
	for id in decisions:
		targets.append_array(decisions[id].get(label, []))
	return targets


func popular(ballots):
	var choices = []
	var high = 0
	for id in alive():
		var count = ballots.count(id)
		if count > high:
			high = count
			choices = []
		if count and count == high:
			choices.append(id)
	return choices


var night_moves = {}


func night():
	var ballots = targets_for("Hunt") + targets_for("One attack") + targets_for("Two attacks")
	for n in 2 if cub == day else 1:
		if ballots.is_empty():
			break
		var victim = popular(ballots).pick_random()
		attacks.append(victim)
		ballots = ballots.filter(func(x): return x != victim)
	night_moves = decisions.duplicate(true)
	if (
		alive().any(func(x): return skill(x) == "WITCH")
		and (not spent.has("Poison") or (attacks and not spent.has("Heal")))
	):
		enter("WITCH_ACTION")
	else:
		dawn()


func dawn():
	var blocked = []
	var protected_ids = targets_for("Heal")
	var doomed = targets_for("Poison")
	for id in alive():
		var moves = night_moves.get(id, {})
		if skill(id) in ["DOCTOR", "GUARD", "DEFENDER"]:
			previous.erase(id)
			for x in moves.get("Protect", []):
				previous[id] = x
				protected_ids.append(x)
				if skill(id) == "DEFENDER":
					blocked.append(x)
				facts[id].append("Night %d · Protected %s" % [day, title(x)])
	doomed = doomed.filter(func(x): return not blocked.has(x))
	for id in night_moves:
		var moves = night_moves[id]
		for x in moves.get("Convert", []):
			if x not in blocked:
				convert_player(x)
		for x in moves.get("Charm", []):
			if x not in blocked:
				charms[id] = x
		for x in moves.get("Betray", []):
			if x not in blocked:
				doomed.append(x)
	for x in attacks:
		if x in protected_ids:
			continue
		if skill(x) == "CURSED_VILLAGER":
			convert_player(x)
		elif skill(x) == "ELDER" and not spent.has("Elder"):
			spent.Elder = true
		elif not wolf(x):
			doomed.append(x)
			if skill(x) == "DISEASED_VILLAGER":
				sick = day + 1
	for id in night_moves:
		var moves = night_moves[id]
		for x in moves.get("Shoot", []):
			if x not in blocked:
				doomed.append(x)
				if not wolf(x):
					doomed.append(id)
		if moves.has("Peek") and pack():
			if randf() < .3:
				doomed.append(id)
			else:
				var seen = pack().pick_random()
				known[id][seen] = true
				facts[id].append("Peek · " + title(seen) + " is a wolf.")
		for x in moves.get("Investigate", []) + moves.get("Scout", []):
			var answer = "Shielded"
			if x not in blocked:
				known[id][x] = wolf(x) or skill(x) == "MILLER"
				answer = "Werewolf" if known[id][x] else "Village"
			facts[id].append("Night %d · %s · %s" % [day, title(x), answer])
		if moves.has("Compare"):
			var pair = moves.Compare
			for x in pair:
				compared[x] = true
			var answer = "Same faction" if faction(pair[0]) == faction(pair[1]) else "Different factions"
			if pair.any(func(x): return x in blocked):
				answer = "Shielded"
			facts[id].append("Night %d · %s · %s" % [day, names(pair), answer])
	if doomed.is_empty():
		news.append("Dawn %d · Everyone survived." % day)
	for x in doomed:
		die(x)
	var living = alive()
	var seats_in_order = people.keys()
	for id in living:
		var moves = night_moves.get(id, {})
		match skill(id):
			"BELLKEEPER":
				var index = living.find(id)
				var near = []
				for other in [living[index - 1], living[(index + 1) % living.size()]]:
					if other != id and other not in near:
						near.append(other)
				facts[id].append("R%d · %s · Wolves %d" % [day, names(near), near.filter(wolf).size()])
			"MEDIUM":
				for other in moves.get("Commune", []):
					facts[id].append(
						"R%d · %s · %s" % [day, title(other), descriptions[roles[other]].name]
					)
			"CARTOGRAPHER":
				if moves.has("Survey"):
					var indices = moves.Survey.map(func(x): return seats_in_order.find(x))
					indices.sort()
					var span = seats_in_order.slice(indices[0] + 1, indices[1])
					var wolves = span.filter(func(x): return x in living and wolf(x))
					facts[id].append(
						(
							"R%d · Between #%d and #%d · Wolves %d"
							% [day, indices[0] + 1, indices[1] + 1, wolves.size()]
						)
					)
	after_deaths("DAY_DISCUSSION")


func convert_player(id):
	roles[id] = "WEREWOLF"
	facts[id].append("You have joined the pack.")


func die(id):
	if not people[id].alive:
		return
	people[id].alive = false
	news.append("Round %d · %s died." % [day, title(id)])
	if skill(id) == "HUNTER":
		hunters.append(id)
	if skill(id) == "WOLF_CUB":
		cub = day + 1
	if charms.has(id):
		die(charms[id])
	if id in lovers:
		for x in lovers:
			die(x)


func tally():
	var votes = []
	for id in decisions:
		for x in decisions[id].get("Vote", []):
			votes.append(x)
			speak(id, "vote", x, "I voted for " + title(x) + ".")
			if not runoff and pledges.has(id):
				var kept = pledges[id] == x
				record.append(
					{
						"kind": "kept" if kept else "broken",
						"round": day,
						"speaker": id,
						"text": title(id) + (" kept a pledge." if kept else " broke a pledge.")
					}
				)
	var tied = popular(votes)
	if tied.size() == 1:
		var votes_from_wolves = pack().filter(
			func(x): return tied[0] in decisions.get(x, {}).get("Vote", [])
		)
		for id in alive():
			if skill(id) == "ARCHIVIST":
				facts[id].append(
					"R%d · Wolf votes for %s · %d" % [day, title(tied[0]), votes_from_wolves.size()]
				)
	if deck != "quick" and tied.size() > 1 and not runoff:
		runoff = tied
		news.append("Runoff · " + names(tied))
		enter("DAY_VOTING")
		return
	runoff = []
	if tied.size() == 1:
		var id = tied.front()
		var role = skill(id)
		if role == "IDIOT" and not spent.has("voteless" + id):
			spent["voteless" + id] = true
			news.append(title(id) + " survived but lost their vote.")
		else:
			if role == "ELDER":
				suppressed = true
				news.append("The Elder fell. Village powers are lost.")
			die(id)
			if role == "TANNER" or (role == "FOOL" and day >= 2):
				finish(role, [id], title(id) + " won by execution.")
				return
	else:
		news.append("Nobody was eliminated.")
	after_deaths("NIGHT")


func finish(team, ids, reason):
	winner = team
	winners = ids
	result = reason
	enter("GAME_OVER")


func after_deaths(next_phase):
	var living = alive()
	var wolves = pack()
	if hunters and living:
		following = next_phase
		enter("HUNTER_SHOT")
	elif living.size() == 2 and living.all(func(x): return x in lovers):
		finish("Lovers", lovers, "Only the lovers remain.")
	elif not living:
		finish("Nobody", [], "The village fell silent.")
	elif not wolves:
		finish(
			"Village",
			people.keys().filter(func(x): return faction(x) == "Village"),
			"The village eliminated the pack."
		)
	elif living.size() == 1 and roles[living[0]] == "WHITE_WEREWOLF":
		finish("White Werewolf", living, "The White Werewolf stands alone.")
	elif (
		deck == "quick" and next_phase == "NIGHT"
		or (
			wolves.size() * 2 >= living.size()
			and wolves.all(func(x): return roles[x] != "WHITE_WEREWOLF")
		)
	):
		finish(
			"Werewolves",
			people.keys().filter(func(x): return wolf(x) and roles[x] != "WHITE_WEREWOLF"),
			"The pack prevailed."
		)
	elif day >= 30 and next_phase == "NIGHT":
		finish("Nobody", [], "The council reached a stalemate.")
	else:
		if next_phase == "NIGHT":
			day += 1
		enter(next_phase)


func speak(id, kind, target, body = ""):
	if body == "":
		body = rules.moves[kind].replace("%", title(target))
	if kind == "promise":
		pledges[id] = target
	if kind in ["claim", "doctor", "clear", "expose", "promise"]:
		record.append({"round": day, "speaker": id, "kind": kind, "text": title(id) + " · " + body})
	if kind == "expose" and id == "p0":
		exposed.append(target)
	lines.append(
		{
			"seq": lines.size() + 1,
			"speaker": id,
			"text": body,
			"kind": kind,
			"round": day,
			"target": target
		}
	)


func say(id, msg):
	var kind = msg.get("kind", "")
	var x = msg.get("target", "")
	if not x is String or x.length() > 5:
		return "Choose a player."
	var body = str(msg.get("text", "")).strip_edges().left(160)
	if kind == "chat" and not body:
		return "Enter a message."
	if kind == "chat" and (not people[id].alive or (wolf(id) and phase == "NIGHT")):
		for other in people:
			if (
				(not people[id].alive and not people[other].alive)
				or (people[id].alive and other in pack())
			):
				whispers[other].append({"speaker": id, "text": body, "kind": "whisper", "round": day})
				if whispers[other].size() > 50:
					whispers[other].pop_front()
		return ""
	if phase != "DAY_DISCUSSION" or done.has(id) or not people[id].alive:
		return "Wait for council."
	if kind == "chat":
		speak(id, kind, "", body)
		return ""
	if not rules.moves.has(kind):
		return "Unknown statement."
	if "%" in rules.moves[kind] and (not x is String or x not in alive()):
		return "Choose a living player."
	speak(id, kind, x)
	if kind in ["ask", "why", "challenge"] and people[x].bot:
		if kind == "challenge":
			for line in range(lines.size() - 1, -1, -1):
				if lines[line].speaker == x and lines[line].kind == "vote":
					speak(
						x,
						"reply",
						lines[line].target,
						"My last vote was for " + title(lines[line].target) + "."
					)
					return ""
			speak(x, "reply", "", "I have not cast a ballot yet.")
			return ""
		var suspect = choose(x, others(x))
		if kind == "why":
			for line in range(lines.size() - 1, -1, -1):
				if (
					lines[line].speaker == x
					and lines[line].kind == "accuse"
					and lines[line].target in alive()
				):
					suspect = lines[line].target
					break
		if suspect:
			var reason = "I checked them." if known[x].get(suspect, false) else "Their story worries me."
			speak(x, "accuse", suspect, "I suspect " + title(suspect) + ". " + reason)
	return ""


func can_search(id):
	return (
		explore
		and phase == "DAY_DISCUSSION"
		and people.has(id)
		and people[id].alive
		and not done.has(id)
		and (not trails[id] or trails[id].back().round != day)
	)


func command(id, msg):
	if not people.has(id):
		return "The shared display cannot play."
	if msg.get("rev") != rev or msg.get("match") != match_no:
		return "That phase has ended."
	var kind = msg.get("type")
	if phase == "LOBBY":
		if kind == "ready":
			people[id].ready = not people[id].ready
			maybe_start()
		elif kind == "start":
			if people.values().any(func(p): return not p.online or (p.id != id and not p.ready)):
				return "Wait for everyone to be ready or free disconnected seats."
			start()
		elif (
			kind == "release"
			and people.has(msg.get("seat"))
			and not people[msg.seat].online
		):
			people.erase(msg.seat)
			maybe_start()
		else:
			return "That lobby action is unavailable."
		return ""
	if phase == "GAME_OVER":
		if kind != "rematch":
			return "That phase has ended."
		return ""
	if kind == "pause":
		if not can_pause(id):
			return "Each player may pause the clock once during the day."
		used_pause[id] = true
		paused = true
		paused_by = id
		var now = Time.get_ticks_msec()
		frozen_ms = maxi(0, expires - now)
		expires = now + 30000
		return ""
	if kind == "resume_turn" and paused and id == paused_by:
		resume_turn(Time.get_ticks_msec())
		return ""
	if paused:
		return "The village is paused."
	if kind in ["story_restart", "story_skip"]:
		if not solo or stage_id < 0 or id != "p0" or people[id].alive:
			return "Action unavailable."
		if kind == "story_skip":
			# Pass the spirit's turns, including any last action, using normal bot play.
			for step in 256:
				var before = rev
				done[id] = true
				advance()
				if phase == "GAME_OVER" or rev == before:
					break
		return ""
	if kind == "say":
		return say(id, msg)
	if kind == "search" and can_search(id):
		# JSON numbers arrive as floats. Reject fractions before indexing a landmark.
		var place = msg.get("place")
		if not (place is float or place is int) or place != floor(place) or place < 0 or place > 2:
			return "Choose an available landmark."
		var found = crossed.keys().filter(func(x): return crossed[x] == int(place))
		trails[id].append({"round": day, "place": int(place), "names": found.map(title)})
		return ""
	if done.has(id):
		return "You already finished this phase."
	if kind == "next":
		done[id] = true
	elif kind == "act":
		var targets = msg.get("targets")
		var legal = false
		for a in actions(id):
			if a.label != msg.get("action") or not targets is Array or targets.size() != a.count:
				continue
			if targets.all(func(x): return a.ids.has(x) and targets.count(x) == 1):
				legal = true
				act(id, a.label, targets)
				break
		if not legal:
			return "Choose valid targets for this action."
	else:
		return "Action unavailable."
	advance()
	return ""


func seal():
	if "p0" not in winners:
		return false
	match goal:
		"vote":
			return lines.any(
				func(line): return line.kind == "vote" and line.speaker == "p0" and wolf(line.target)
			)
		"inn", "chapel", "mill":
			return trails.p0.any(func(t): return t.place == ["inn", "chapel", "mill"].find(goal))
		"expose":
			return exposed.any(wolf)
		"two", "three":
			var places = {}
			for t in trails.p0:
				places[t.place] = true
			return places.size() >= (3 if goal == "three" else 2)
		"lovers":
			return lovers.size() == 2 and lovers.all(func(x): return people[x].alive)
		"pledge":
			return (
				record.any(func(e): return e.speaker == "p0" and e.kind == "kept")
				and not record.any(func(e): return e.speaker == "p0" and e.kind == "broken")
			)
		"compare":
			return compared.size() >= 3
		"pack":
			return pack().any(func(x): return x != "p0")
	return false


func night_team(id):
	return not solo and phase == "NIGHT" and wolf(id) and people[id].alive and pack().size() > 1


func channel(id):
	if not people.has(id) or solo or paused:
		return ""
	if phase in ["LOBBY", "GAME_OVER"]:
		return "Party"
	if night_team(id):
		return "Pack"
	if phase == "DAY_DISCUSSION":
		return "Council" if people[id].alive else "Spirits"
	return ""


func snapshot(id):
	var display = not people.has(id)
	var end = phase == "GAME_OVER"
	var role = roles.get(id, "")
	var detail = descriptions.get(role, {"name": "", "info": ""})
	if deck == "quick" and role in ["WEREWOLF", "VILLAGER"]:
		detail = detail.duplicate()
		detail.info = (
			"Survive one ballot. A tie favors you."
			if wolf(id)
			else "Find the wolf in one ballot. A tie favors the wolf."
		)
	var private_notes = facts.get(id, []).duplicate()
	if trails.get(id, []) and trails[id].back().round == day:
		var tracks = trails[id].back().names
		private_notes.append("Tracks · " + (", ".join(tracks) if tracks else "None here"))
	if wolf(id):
		private_notes.append("Pack · " + names(pack()))
	if phase == "WITCH_ACTION" and role == "WITCH":
		private_notes.append("Attacked · " + names(attacks))
	if runoff and not display:
		private_notes.append("Runoff · choose a tied candidate.")
	var players = people.values().duplicate(true)
	for p in players:
		p.role = roles[p.id] if end else ""
	var output = {
		"code": code,
		"match": match_no,
		"rev": rev,
		"me": id,
		"deck": deck,
		"seats": seats,
		"solo": solo,
		"explore": explore,
		"village": village,
		"phase": phase,
		"paused": paused,
		"pausedBy": paused_by,
		"canPause": can_pause(id),
		"turnSeconds": turn_seconds,
		"nightTeam": night_team(id),
		"acted": decisions.has(id),
		"round": day,
		"display": display,
		"players": players,
		"composition": composition,
		"role": role,
		"roleName": detail.name,
		"info": detail.info,
		"news": news.slice(-18),
		"facts": private_notes,
		"lines": (lines + whispers.get(id, [])).slice(-100),
		"record": record.slice(-32),
		"trails": trails.get(id, []),
		"canSearch": can_search(id),
		"actions": actions(id),
		"prompt": "",
		"done": done.has(id),
		"pack": wolf(id),
		"voiceAvailable": not display and not solo,
		"voiceChannel": channel(id),
		"winner": winner,
		"result": result,
		"won": id in winners,
		"recap": recap.slice(-120) if end else []
	}
	if expires:
		output.remainingMs = maxi(0, expires - Time.get_ticks_msec())
		if done.has(id):
			var connected = people.keys().filter(func(x): return not people[x].bot and people[x].online)
			output.finished = connected.filter(func(x): return done.has(x)).size()
			output.participants = connected.size()
	if end:
		output.winnerIds = winners
		if stage_id >= 0:
			output.seal = seal()
	return output


func rematch(deal = false):
	var fresh = get_script().new()
	fresh.setup(
		rules,
		{
			"deck": deck,
			"seats": seats,
			"solo": solo,
			"role": practice,
			"difficulty": difficulty,
			"turnSeconds": turn_seconds,
			"explore": explore,
			"village": village,
			"roles": cards,
			"chapter": stage_id
		}
	)
	fresh.match_no = match_no + 1
	fresh.code = code
	for id in people:
		if not people[id].bot:
			fresh.people[id] = people[id].duplicate()
			fresh.people[id].alive = true
			fresh.people[id].ready = false
	if deal:
		fresh.start()
	return fresh
