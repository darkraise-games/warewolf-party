extends RefCounted

const Book = preload("res://firelight.gd")
const Hearth = preload("res://hearth.gd")
const NUMERALS = ["I", "II", "III", "IV", "V", "VI"]
var game
var act
var data


func open(owner_game, selected, reconsider = false):
	game = owner_game
	game.wipe()
	game.mode = "firelight"
	act = selected
	data = Book.read(game.profile)
	var veil = game.overlay("071521d6")
	veil.name = "Firelight"
	var left = game.panel(veil, 80, 83, 425, 734, 32)
	var right = game.panel(veil, 519, 83, 841, 734, 40)
	heading(left, "Firelight Journal", 32, 348)
	var count = data.voices.count("recorded")
	game.text(left, game.t("Testimonies") + "   %d / 5" % count, 18, game.MINT)
	for i in Book.ACTS.size():
		var label = NUMERALS[i] + "    " + game.t(Book.ACTS[i])
		var tab = game.button(left, label, open.bind(game, i), i == act, 68)
		tab.name = "Act%d" % (i + 1)
		var icon = "fire" if i == 5 else "book"
		if i < 5 and data.voices[i] == "recorded":
			icon = "star"
		Hearth.button(tab, i == act, 0, icon, 24)
		Hearth.lettering(tab, 19, i != act, 276)
		if game.profile.chapter < 5 * (i + 1):
			tab.modulate = Color("b0baca")
	game.space(left)
	var back = "Story map" if game.state.is_empty() else "Return to results"
	game.button(left, back, game.close_firelight, false, 62).name = "CloseJournal"
	var required = 5 * (act + 1)
	var unlocked = game.profile.chapter >= required
	var stage = game.t("Stage %d") % required
	game.text(right, stage + "    /    " + game.t(Book.ACTS[act]), 19, game.MINT, true, true)
	if not unlocked:
		game.space(right)
		vista(right, 202)
		heading(right, "The fire remembers", 38, 730)
		var hint = game.t("Win stage %d to hear this voice.") % required if act < 5 else "Finish all 30 stages to decide the fate of the villages."
		game.text(right, hint, 22, game.CREAM, false, true)
		game.space(right)
		return
	if act < 5:
		witness(right, reconsider)
	else:
		final_page(right, reconsider)


func vista(parent, height, ending = ""):
	var scene = preload("res://firelight_vista.gd").new()
	scene.act = act
	scene.ending = ending
	scene.custom_minimum_size.y = height
	scene.clip_contents = true
	scene.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(scene)


func heading(parent, value, px, width):
	Hearth.fit(game.text(parent, value, px, game.GOLD, true), px, width)


func action(parent, title, callback, primary = false):
	var item = game.button(parent, title, callback, primary, 61)
	Hearth.lettering(item, 21, not primary, 675)
	return item


func witness(col, reconsider):
	var scene = Book.WITNESSES[act]
	heading(col, scene.name, 42, 720)
	var body = game.scroll(col)
	vista(body, 167 if reconsider or data.voices[act] == "" else 110)
	game.text(body, scene.question, 24, game.CREAM, false, true)
	var chosen = Book.CHOICES.find(data.voices[act])
	if chosen < 0 or reconsider:
		if data.ending:
			game.text(body, "Revisiting a choice reopens the final page.", 17, game.GOLD, false, true)
		for i in 2:
			var caption = game.t(["Record", "Seal"][i]) + "   ·   " + game.t(scene.options[i])
			action(col, caption, decide.bind(Book.CHOICES[i])).name = "Choose" + str(i)
	else:
		game.text(body, scene.options[chosen], 19, game.GOLD, true, true)
		game.text(body, scene.replies[chosen], 22, game.MINT, false, true)
		game.text(body, ["Recorded", "Sealed"][chosen], 17, game.GOLD, true)
		action(col, "Reconsider", open.bind(game, act, true)).name = "Reconsider"
		if not game.state.is_empty() and game.chapter == 5 * act + 4:
			var login = game.chapter + 1 >= game.catalog.guestStages and game.cloud.token.is_empty()
			action(col, "Sign in" if login else "Next stage", game.advance_story, true).name = "ContinueStory"
		elif game.profile.chapter == 30:
			action(col, "The final page", open.bind(game, 5), true)


func final_page(col, reconsider):
	if data.ending and not reconsider:
		var ending = Book.ENDINGS[data.ending]
		heading(col, ending.title, 41, 720)
		var epilogue = game.scroll(col)
		vista(epilogue, 188, data.ending)
		game.text(epilogue, ending.text, 23, game.CREAM, false, true)
		action(col, "Reconsider", open.bind(game, 5, true)).name = "Reconsider"
		return
	heading(col, "What will you write?", 38, 720)
	var body = game.scroll(col)
	if data.voices.count("recorded") == 5:
		vista(body, 120)
	game.text(body, game.catalog.chapters[29].ending, 20, game.CREAM, false, true)
	var complete = data.voices.count("recorded") == 5
	if not complete:
		game.text(body, "Record all five testimonies to let Mara speak. You can revisit any witness.", 17, game.MINT, false, true)
	for key in Book.ENDINGS:
		var button = action(col, Book.ENDINGS[key].option, decide.bind(key), key == "dawn" and complete)
		button.name = "Ending_" + key
		button.disabled = key == "dawn" and not complete


func decide(choice):
	if Book.choose(game.profile, act, choice):
		game.save()
		game.sounds.cue("clue")
		open(game, act)
