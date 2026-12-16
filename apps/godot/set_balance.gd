extends RefCounted

# Relative influence, not a prediction of win rates. Positive values support
# the village, negative values represent wolf pressure. The first wolf also
# unlocks the shared night attack, regardless of how many wolves vote.
const POINTS = {
	"VILLAGER": 2,
	"SEER": 6,
	"DOCTOR": 5,
	"HUNTER": 4,
	"WITCH": 6,
	"CUPID": 2,
	"GUARD": 4,
	"LITTLE_GIRL": 4,
	"IDIOT": 3,
	"ELDER": 3,
	"KNIGHT": 4,
	"FORTUNE_TELLER": 5,
	"DEFENDER": 4,
	"CURSED_VILLAGER": -2,
	"VIGILANTE": 4,
	"FOOL": 0,
	"MILLER": 2,
	"DISEASED_VILLAGER": 4,
	"WEREWOLF": -9,
	"ALPHA_WEREWOLF": -16,
	"WHITE_WEREWOLF": -3,
	"BEAUTY_WEREWOLF": -11,
	"WOLF_CUB": -9,
	"TANNER": 0,
	"BELLKEEPER": 4,
	"MEDIUM": 3,
	"CARTOGRAPHER": 4,
	"ARCHIVIST": 3,
}
const INDEPENDENT = ["TANNER", "FOOL", "WHITE_WEREWOLF", "CUPID"]
const CLOSE = 80
const ROOM = preload("res://nearby_room.gd")


static func evaluate(cards, explore):
	var village = 0
	var wolves = 0
	var other_goals = false
	var protectors = 0
	var allied_wolves = 0
	for id in cards:
		var points = POINTS[id]
		village += maxi(points, 0)
		wolves += maxi(-points, 0)
		if id in INDEPENDENT:
			other_goals = true
		if id in ROOM.PACK and id != "WHITE_WEREWOLF":
			allied_wolves += 1
		if id in ["DOCTOR", "GUARD", "DEFENDER", "WITCH"]:
			protectors += 1
	var modifiers = {"Shared night attack": -5}
	# Extra pack votes put pressure on the ballot even though the attack is shared.
	if allied_wolves > 2:
		modifiers["Coordinated votes beyond two wolves"] = -2 * (allied_wolves - 2)
	if explore:
		modifiers["Explore for tracks"] = 2
	if protectors >= 2:
		modifiers["Multiple protectors"] = 2
	if "SEER" in cards and "FORTUNE_TELLER" in cards:
		modifiers["Seer and Fortune Teller"] = 2
	if "SEER" in cards and "MILLER" in cards:
		modifiers["Miller misleads the Seer"] = -3
	if "WOLF_CUB" in cards and allied_wolves >= 2:
		modifiers["Wolf Cub with a pack ally"] = -3
	for points in modifiers.values():
		village += maxi(points, 0)
		wolves += maxi(-points, 0)
	var score = roundi(100.0 * mini(village, wolves) / maxi(village, wolves))
	var verdict = "Balanced"
	if score < CLOSE:
		verdict = "Village favored" if village > wolves else "Wolves favored"
	return {
		"village": village,
		"wolves": wolves,
		"score": score,
		"verdict": verdict,
		"other_goals": other_goals,
		"modifiers": modifiers,
	}


# Only propose legal, same-size swaps, preserving independent objectives.
# Prefer ordinary cards for ties. Never change a set without a player action.
static func suggest(cards, explore, catalog, current):
	if current.score >= CLOSE:
		return {}
	var best = {}
	var best_score = current.score
	var available = [
		"VILLAGER", "WEREWOLF", "SEER", "DOCTOR", "GUARD", "HUNTER", "WITCH", "ALPHA_WEREWOLF"
	]
	var candidates = {}
	for id in cards:
		if id not in INDEPENDENT:
			candidates[id] = true
	for replacement in available:
		if replacement in cards and replacement not in ["WEREWOLF", "VILLAGER"]:
			continue
		for id in candidates:
			if id == replacement:
				continue
			var trial = cards.duplicate()
			trial[trial.find(id)] = replacement
			if ROOM.check_cards(trial, catalog):
				continue
			var next = evaluate(trial, explore)
			if next.score > best_score:
				best_score = next.score
				best = {"before": id, "after": replacement, "score": best_score}
	return best
