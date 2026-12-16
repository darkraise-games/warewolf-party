extends RefCounted

# Legacy saves stored only the highest win and titles with bonus seals.
const LEGACY = [
	"The broken bell",
	"Tracks in ash",
	"The red thread",
	"A coat of flour",
	"The still pond",
	"When the bell tolls"
]


static func ratings(profile):
	var saved = profile.get("stars", [])
	if not saved is Array:
		saved = []
	var scores = []
	for i in clampi(int(profile.get("chapter", 0)), 0, 30):
		if i < saved.size() and typeof(saved[i]) in [TYPE_INT, TYPE_FLOAT]:
			scores.append(clampi(int(saved[i]), 1, 3))
		else:
			scores.append(2 if i < LEGACY.size() and LEGACY[i] in profile.get("seals", []) else 1)
	return scores


static func total(profile):
	return ratings(profile).reduce(func(sum, rating): return sum + int(rating), 0)


static func earned(state):
	if not state.get("won", false):
		return 0
	var survived = state.players.any(func(p): return p.id == state.me and p.alive)
	return 1 + int(survived) + int(state.get("seal", false))


static func record(profile, index, state):
	var score = earned(state)
	var progress = ratings(profile)
	if score == 0 or index < 0 or index > progress.size():
		return
	if index == progress.size():
		progress.append(score)
	else:
		progress[index] = maxi(score, int(progress[index]))
	profile.stars = progress
	profile.chapter = progress.size()
