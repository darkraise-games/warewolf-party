extends RefCounted

# Five councils collect testimony. The sixth resolves the trial.
const OPENING = "We gathered around the fire to find the monsters. We never imagined we were creating them."
const ACTS = [
	"The Whispering Embers",
	"The Forgotten Names",
	"Beneath the Wolfskin",
	"The Price of Truth",
	"The First Lie",
	"The Last Fire",
]
const WITNESSES = [
	{
		"name": "Nell",
		"echo": ["Someone in the orchard whistles Nell’s tune. A wolf answers with the verse she forgot.", "A ribbon marks the safe path to Nell’s hiding place. I leave it tied."],
		"question": "My father still knows the tune he used to whistle. If I sing it here, will the hunters follow me home?",
		"options": ["Write down the tune", "Keep her hiding place secret"],
		"replies": [
			"Nell sings. From beyond the trees a wolf finishes the last bar. The hunters lower their lanterns.",
			"Nell slips away unseen. A pair of paw prints keeps pace beside her all the way home."
		]
	},
	{
		"name": "The younger sister",
		"echo": ["The sisters send a lantern for their mother. For once it bears her whole name.", "Two blank lanterns drift past, tied together by the sisters."],
		"question": "My sister remembers nothing. I remember you scraping names off the wax. Will you let her hear what I saw?",
		"options": ["Read her account aloud", "Spare her sister the memory"],
		"replies": [
			"The sisters argue over the date until dawn. By morning they remember their mother’s birthday.",
			"They sleep back to back. At dawn the portrait holds two empty chairs."
		]
	},
	{
		"name": "Ivo",
		"echo": ["Ivo’s signature buys us passage. The merchant once sailed on his boat.", "The merchant asks who carried the coals. I pay for my silence with the last of my silver."],
		"question": "I carried the coals to every village. If you tell them, Nell will have to live with what her father did.",
		"options": ["Let Ivo sign his account", "Hide the boat’s register"],
		"replies": [
			"Nell steadies his paw. Together they sign his name in a crooked line.",
			"Ivo sinks the register in the well. The children bring him warm bread but never ask his name."
		]
	},
	{
		"name": "Mara",
		"echo": ["Mara sets our two prints in the window for the whole village to see.", "With every stroke the folded ballot cuts deeper into my finger."],
		"question": "You kept the page with your thumbprint. Will you show them who broke the tie, or shall I carry that for you too?",
		"options": ["Show the casting vote", "Fold the page away"],
		"replies": [
			"Mara presses her paw beside my print. “Now they can see us both.”",
			"She folds it once more, small enough to slip beneath my ring. “So you feel it when you write.”"
		]
	},
	{
		"name": "The bell keeper",
		"echo": ["The bell keeper’s son ferries us across. A new net dries on his shoulder.", "From the far tower a boy rings the bell. The dead fall silent out of habit."],
		"question": "I rang until my palms bled. They made my son a keeper too. If I speak, he loses the only home he knows.",
		"options": ["Record why he rang", "Protect his son"],
		"replies": [
			"His son takes down the rope. “I can mend nets,” he says. “Let them hear her.”",
			"The tower stays lit for the boy. The bell keeps tolling long after we leave."
		]
	},
]
const ENDINGS = {
	"witness": {
		"option": "Confess to the council",
		"title": "The Last Witness",
		"text": "I read Mara’s warning aloud and confess what I did. Fingers uncurl from claws all around the fire. At dawn I take the seat of the accused. Mara waits for me to speak."
	},
	"ashes": {
		"option": "Burn the book",
		"title": "Ashes of Yesterday",
		"text": "The ink burns green. By morning nobody remembers the curse, or the names of those we lost. A girl at the ferry whistles half a tune. She waits a long time for the answer."
	},
	"hunt": {
		"option": "Repeat the lie",
		"title": "The Eternal Hunt",
		"text": "“The accused offered no defense.” This time the fire knows my voice. My teeth grow long. The pack bows to its new leader. Across the valley thirty fires flare to life."
	},
	"dawn": {
		"option": "Give Mara the pen",
		"title": "The Unbroken Dawn",
		"text": "Mara reads all five accounts. “I did offer a defense,” she writes. “And so did they.” She passes the pen around the circle. By sunrise the wolves have hands again. Ivo teaches Nell the second verse."
	},
}
const CHOICES = ["recorded", "sealed"]


static func blank():
	return {"voices": ["", "", "", "", ""], "ending": ""}


static func valid(data, cleared):
	if not data is Dictionary or data.size() != 2 or not data.has_all(["voices", "ending"]):
		return false
	if not data.ending is String or not data.voices is Array or data.voices.size() != WITNESSES.size():
		return false
	for i in WITNESSES.size():
		var choice = data.voices[i]
		if choice != "" and (choice not in CHOICES or cleared < (i + 1) * 5):
			return false
	return data.ending == "" or (
		cleared == 30 and data.ending in ENDINGS
		and (data.ending != "dawn" or data.voices.count("recorded") == WITNESSES.size())
	)


static func read(profile):
	var data = profile.get("firelight")
	return data if valid(data, profile.chapter) else blank()


static func choose(profile, act, choice):
	var data = read(profile).duplicate(true)
	if act == WITNESSES.size() and choice in ENDINGS:
		data.ending = choice
	elif act >= 0 and act < WITNESSES.size() and choice in CHOICES:
		if data.voices[act] != choice:
			data.ending = ""
		data.voices[act] = choice
	else:
		return false
	if not valid(data, profile.chapter):
		return false
	profile.firelight = data
	return true
