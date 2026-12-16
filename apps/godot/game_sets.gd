extends RefCounted

const Room = preload("res://nearby_room.gd")
const Hearth = preload("res://hearth.gd")
const LIMIT = 30
const Balance = preload("res://set_balance.gd")
const WOLF_COLOR = Color("ffac9c")
var balance_row
var breakdown
var village_total
var wolf_total
var village_bar
var wolf_bar
var swap_button
var previous = []
var suggestion = {}
var estimate = {}
var game
var solo = false
var cards = []
var title = ""
var active_name = ""
var layouts = {}
var controls = {}
var totals
var warning
var help
var use_button
var save_button
var busy = false


func _init(owner):
	game = owner


func built_in(id, seats):
	if layouts.is_empty():
		layouts = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json")).layouts
	var result = []
	for entry in layouts.get(id, {}).get(str(seats), []):
		for i in int(entry.count):
			result.append(entry.role)
	return result


func begin(single):
	previous = []
	solo = single
	title = ""
	if game.deck == "custom":
		cards = game.custom.duplicate()
		title = active_name
	elif game.deck == "quick":
		cards = built_in("classic", 6)
	else:
		cards = built_in(game.deck, game.seats)
	editor()


func sign_out():
	if game.deck == "custom":
		game.deck = "classic"
		game.role = ""
	game.custom = []
	active_name = ""
	title = ""
	cards = []


func back():
	var overlay = game.stage.get_node_or_null("BalanceOverlay")
	if overlay:
		overlay.queue_free()
		return
	if not busy:
		game.configure(solo)


func editor():
	game.wipe()
	game.mode = "set_editor"
	var col = game.panel(game.stage, 35, 10, 1370, 880, 18)
	col.add_theme_constant_override("separation", 5)
	var head = game.row(col, 20)
	Hearth.fit(game.text(head, "Custom game set", 32, game.GOLD, true), 32, 408)
	var name_field = game.field(head, "Set name", title, 32)
	name_field.name = "SetName"
	name_field.text_changed.connect(func(value): title = value)
	totals = game.text(head, "", 19, game.MINT)
	build_balance(col)
	warning = game.text(col, "", 16, game.CREAM)
	var list = game.grid(game.scroll(col), 4)
	controls.clear()
	for entry in game.catalog.roles:
		var id = entry.id
		var frame = game.frame(list, "342332" if id in Room.PACK else "152d39", "485060", 6)
		frame.custom_minimum_size = Vector2(318, 78)
		var line = game.row(frame, 6)
		var pic = TextureRect.new()
		pic.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
		pic.texture = load("res://art/" + id.to_lower() + ".png")
		pic.custom_minimum_size = Vector2(56, 70)
		pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		pic.mouse_filter = Control.MOUSE_FILTER_STOP
		pic.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		pic.gui_input.connect(show_info.bind(entry))
		line.add_child(pic)
		var detail = game.column(line, 0)
		var heading = game.row(detail, 4)
		var label = Hearth.fit(game.text(heading, entry.name, 17), 17, 178)
		game.gap(heading)
		var points = Balance.POINTS[id]
		var tint = game.MINT if points > 0 else WOLF_COLOR if points < 0 else game.MUTED
		game.plain_text(heading, str(absi(points)), 15, tint)
		label.mouse_filter = Control.MOUSE_FILTER_PASS
		label.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		label.gui_input.connect(show_info.bind(entry))
		var stepper = game.row(detail, 6)
		var minus = game.button(stepper, "−", adjust.bind(id, -1), false, 38)
		var count = game.text(stepper, "0", 18, game.MINT)
		count.custom_minimum_size.x = 34
		count.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		var plus = game.button(stepper, "+", adjust.bind(id, 1), false, 38)
		plus.name = "Add_" + id
		minus.name = "Remove_" + id
		plus.accessibility_name = "+ " + game.t(entry.name)
		minus.accessibility_name = "− " + game.t(entry.name)
		controls[id] = {"minus": minus, "plus": plus, "count": count, "label": label}
	help = game.text(
		col,
		"Select a portrait for role details or the balance score for a breakdown.",
		16,
		game.MUTED,
		false,
		true
	)
	help.custom_minimum_size.y = 52
	var actions = game.row(col)
	game.button(actions, "Cancel", back)
	save_button = game.button(
		actions, "Sign in to save" if game.cloud.token.is_empty() else "Save set", save
	)
	save_button.name = "SaveSet"
	use_button = game.button(actions, "Use set", apply_set, true)
	use_button.name = "UseSet"
	update()


func show_info(event, entry):
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		help.text = game.t(entry.name) + "    ·    " + game.t(entry.info)


func adjust(id, delta):
	previous = []
	if delta < 0:
		cards.erase(id)
	elif cards.size() < game.catalog.maxSeats:
		cards.append(id)
	update()


func update():
	for id in controls:
		var part = controls[id]
		var amount = cards.count(id)
		part.count.text = str(amount)
		part.minus.disabled = amount == 0
		part.plus.disabled = (
			cards.size() >= game.catalog.maxSeats
			or (amount > 0 and id not in ["VILLAGER", "WEREWOLF"])
		)
		part.label.modulate = Color.WHITE if amount else game.MUTED
	var wolves = cards.filter(func(id): return id in Room.PACK).size()
	totals.text = game.t("Seats  %d    ·    Wolves  %d") % [cards.size(), wolves]
	var error = Room.check_cards(cards, game.catalog)
	if cards.size() < 6:
		error = "Add at least 6 cards."
	balance_row.visible = error.is_empty()
	if error.is_empty():
		update_balance()
	else:
		estimate = {}
		suggestion = {}
		warning.text = game.t(error)
		warning.modulate = game.GOLD
	use_button.disabled = not error.is_empty()
	save_button.disabled = use_button.disabled


func apply_set():
	if Room.check_cards(cards, game.catalog):
		return
	game.deck = "custom"
	game.custom = cards.duplicate()
	game.seats = cards.size()
	game.role = ""
	active_name = title.strip_edges()
	back()


func return_from_login(destination):
	if destination == "set_editor":
		editor()
	elif game.cloud.token.is_empty():
		back()
	else:
		browse(solo)


func valid(data):
	if not data is Dictionary or not data.get("sets") is Array or data.sets.size() > LIMIT:
		return false
	if not game.Dress.valid_index(data.get("revision"), 10000001):
		return false
	for entry in data.sets:
		if (
			not entry is Dictionary
			or not entry.get("name") is String
			or entry.name.strip_edges().is_empty()
		):
			return false
		if not game.Dress.valid_index(entry.get("difficulty"), 3):
			return false
		if (
			not game.Dress.valid_index(entry.get("turnSeconds"), 301)
			or int(entry.turnSeconds) not in game.TURN_LENGTHS
		):
			return false
		if not entry.get("explore") is bool or Room.check_cards(entry.get("roles"), game.catalog):
			return false
	return true


# Only keep a list while the library or a confirmation dialog is open.
func request(body = null):
	if busy or game.cloud.token.is_empty():
		return null
	busy = true
	var session = game.cloud.token
	var veil = game.overlay()
	var col = game.panel(veil, 450, 400, 540, 100)
	game.text(col, "Connecting…" if body == null else "Saving…", 22, game.GOLD)
	var data = await game.cloud.request(
		"traveler/sets", HTTPClient.METHOD_GET if body == null else HTTPClient.METHOD_PUT, body
	)
	busy = false
	if not is_instance_valid(veil) or not veil.is_inside_tree():
		return null
	veil.queue_free()
	if data == null or session != game.cloud.token or not valid(data):
		game.notice(game.cloud.status if data == null else "Incompatible cloud save.")
		if game.cloud.token.is_empty():
			if game.mode == "set_editor":
				editor()
			else:
				back()
		return null
	return data


func save():
	if game.cloud.token.is_empty():
		game.cloud.enter("set_editor")
		return
	title = title.strip_edges()
	if title.is_empty():
		game.notice("Enter a set name.")
		return
	var library = await request()
	if library == null:
		return
	var entry = {
		"name": title,
		"roles": cards.duplicate(),
		"difficulty": game.difficulty,
		"turnSeconds": game.turn_seconds,
		"explore": game.explore
	}
	for i in library.sets.size():
		if library.sets[i].name.nocasecmp_to(title) == 0:
			library.sets[i] = entry
			confirm_change(title, library, false)
			return
	if library.sets.size() == LIMIT:
		game.notice("You have 30 sets. Delete one or replace an existing set.")
		return
	library.sets.append(entry)
	await write(library, false)


func confirm_change(label, library, remove):
	var veil = game.overlay()
	var col = game.panel(veil, 380, 286, 680, 328, 28)
	game.text(col, "Delete this set?" if remove else "Replace this set?", 30, game.GOLD, true)
	game.plain_text(col, label, 22, game.CREAM, false, true)
	game.space(col)
	var actions = game.row(col)
	game.button(actions, "Cancel", veil.queue_free)
	var confirm = game.button(
		actions,
		"Delete" if remove else "Replace",
		func():
			veil.queue_free()
			write(library, remove),
		true
	)
	confirm.name = "ConfirmSet"


func write(library, remove):
	var data = await request(library)
	if data == null:
		if remove and game.mode == "set_library":
			back()
		return
	if remove:
		show_library(data)
	else:
		apply_set()
		game.notice("Game set saved.")


func browse(single):
	solo = single
	if game.cloud.token.is_empty():
		game.cloud.enter("set_library")
		return
	var data = await request()
	if data != null:
		show_library(data)


func show_library(data):
	game.wipe()
	game.mode = "set_library"
	var col = game.panel(game.stage, 182, 42, 1076, 816, 28)
	game.text(col, "My sets", 35, game.GOLD, true)
	var list = game.scroll(col)
	if data.sets.is_empty():
		game.text(
			list,
			"No saved sets yet. Customize a set and choose Save set.",
			19,
			game.MUTED,
			false,
			true
		)
	for i in data.sets.size():
		var entry = data.sets[i]
		var box = game.column(game.frame(list, "152d39", "485060", 14))
		var line = game.row(box)
		game.plain_text(line, entry.name, 22, game.CREAM, true, true)
		var use = game.button(line, "Use set", load_set.bind(entry), true)
		use.name = "LoadSet" + str(i)
		var remove = game.button(line, "Delete", delete_set.bind(data, i))
		remove.name = "DeleteSet" + str(i)
		for b in [use, remove]:
			b.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
			b.custom_minimum_size.x = 155
		var details = game.t("   %d seats   ").strip_edges() % entry.roles.size()
		details += "    ·    " + game.t("%d seconds") % entry.turnSeconds
		details += "    ·    " + game.t(["Casual", "Clever", "Ruthless"][int(entry.difficulty)])
		details += (
			"    ·    "
			+ game.t("Explore for tracks   ·   %s") % game.t("On" if entry.explore else "Off")
		)
		game.plain_text(box, details, 16, game.MINT, false, true)
		balance_summary(box, entry.roles, entry.explore)
		game.plain_text(box, summary(entry.roles), 16, game.MUTED, false, true)
	game.button(col, "Back", back)


func delete_set(data, index):
	var copy = data.duplicate(true)
	var label = copy.sets[index].name
	copy.sets.remove_at(index)
	confirm_change(label, copy, true)


func load_set(entry):
	title = entry.name
	cards = entry.roles.duplicate()
	game.turn_seconds = int(entry.turnSeconds)
	game.difficulty = int(entry.difficulty)
	game.explore = entry.explore
	apply_set()


func summary(roles):
	var result = []
	for entry in game.catalog.roles:
		var amount = roles.count(entry.id)
		if amount:
			result.append(("%d × " % amount if amount > 1 else "") + game.t(entry.name))
	return "  ·  ".join(result)


func balance_summary(parent, roles, tracks):
	var report = Balance.evaluate(roles, tracks)
	var line = game.t("Balance %d/100") % report.score + "   ·   " + game.t(report.verdict)
	if report.other_goals:
		line += "   ·   " + game.t("Other win conditions")
	game.plain_text(parent, line, 16, game.MINT if report.score >= Balance.CLOSE else game.GOLD, false, true).name = "SetBalance"


func build_balance(col):
	# Reserve the meter height while a temporarily invalid edit hides the score.
	# The role controls should stay under the pointer during repeated taps.
	var slot = game.column(col, 0)
	slot.custom_minimum_size.y = 46
	balance_row = game.row(slot, 14)
	balance_row.name = "BalanceRow"
	breakdown = game.button(balance_row, "", explain, false, 46, false)
	breakdown.name = "BalanceDetails"
	breakdown.custom_minimum_size.x = 388
	breakdown.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	breakdown.tooltip_text = game.t("How balance works")
	breakdown.accessibility_name = game.t("How balance works")
	var meter = game.column(balance_row, 4)
	var labels = game.row(meter)
	village_total = game.text(labels, "", 17, game.MINT)
	game.gap(labels)
	wolf_total = game.text(labels, "", 17, WOLF_COLOR)
	var strip = game.row(meter, 3)
	village_bar = game.frame(strip, "8cd8c0", "8cd8c0", 0)
	wolf_bar = game.frame(strip, "ffac9c", "ffac9c", 0)
	for bar in [village_bar, wolf_bar]:
		bar.custom_minimum_size.y = 10
	swap_button = game.button(balance_row, "", swap, false, 46, false)
	swap_button.name = "BalanceSwap"
	swap_button.custom_minimum_size.x = 448
	swap_button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER


func update_balance():
	estimate = Balance.evaluate(cards, game.explore)
	suggestion = Balance.suggest(cards, game.explore, game.catalog, estimate)
	breakdown.text = (
		game.t("Balance %d/100") % estimate.score + "   ·   " + game.t(estimate.verdict)
	)
	Hearth.fit(breakdown, 18, 358)
	village_total.text = game.t("Village") + "   " + str(estimate.village)
	wolf_total.text = str(estimate.wolves) + "   " + game.t("Wolves")
	village_bar.size_flags_stretch_ratio = estimate.village
	wolf_bar.size_flags_stretch_ratio = estimate.wolves
	swap_button.visible = not previous.is_empty() or not suggestion.is_empty()
	if previous:
		swap_button.text = game.t("Undo swap")
	elif suggestion:
		swap_button.text = (
			game.t("Swap %s → %s  ·  %d/100")
			% [role_name(suggestion.before), role_name(suggestion.after), suggestion.score]
		)
	Hearth.fit(swap_button, 17, 420)
	warning.text = game.t(
		(
			"Other win conditions make this estimate less reliable."
			if estimate.other_goals
			else "6–16 cards. Each special role can appear once. Roles are dealt at random."
		)
	)
	warning.modulate = game.GOLD if estimate.other_goals else game.MINT


func role_name(id):
	for entry in game.catalog.roles:
		if entry.id == id:
			return game.t(entry.name)
	return id


func swap():
	if previous:
		cards = previous
		previous = []
	elif suggestion:
		previous = cards.duplicate()
		cards[cards.find(suggestion.before)] = suggestion.after
	update()


func explain():
	var veil = game.overlay()
	veil.name = "BalanceOverlay"
	var col = game.panel(veil, 268, 40, 904, 820, 26)
	Hearth.fit(game.text(col, "How balance works", 30, game.GOLD, true), 30, 830)
	(
		game
		. text(
			col,
			"Divide the lower total by the higher one and multiply by 100. Scores of 80 or more suggest a close match. Actual results depend on how people play.",
			17,
			game.CREAM,
			false,
			true
		)
	)
	(
		game
		. text(
			col,
			"Green points favor the village. Coral points favor the wolves. The Cursed Villager adds wolf points because a night attack can turn them into a wolf.",
			17,
			game.MUTED,
			false,
			true
		)
	)
	if estimate.other_goals:
		game.text(
			col,
			"Other win conditions make this estimate less reliable.",
			17,
			game.GOLD,
			false,
			true
		)
	var list = game.scroll(col)
	for entry in game.catalog.roles:
		var amount = cards.count(entry.id)
		if amount:
			var name = game.t(entry.name)
			if amount > 1:
				name = "%d × " % amount + name
			if entry.id in Balance.INDEPENDENT:
				name += "   ·   " + game.t("Other win conditions")
			points_line(list, name, amount * Balance.POINTS[entry.id])
	for key in estimate.modifiers:
		points_line(list, game.t(key), estimate.modifiers[key])
	var footer = game.row(game.frame(col, "152d39", "485060", 10))
	game.plain_text(footer, village_total.text, 18, game.MINT)
	game.gap(footer)
	game.plain_text(footer, game.t("Balance %d/100") % estimate.score, 18, game.GOLD)
	game.gap(footer)
	game.plain_text(footer, wolf_total.text, 18, WOLF_COLOR)
	game.button(col, "Back", veil.queue_free, true)


func points_line(parent, label, amount):
	var line = game.row(parent)
	game.plain_text(line, label, 16, game.CREAM, false, true)
	var side = game.t("Village") if amount > 0 else game.t("Wolves")
	var value = side + "   +" + str(absi(amount)) if amount else "0"
	game.plain_text(
		line, value, 16, game.MINT if amount > 0 else WOLF_COLOR if amount < 0 else game.MUTED
	)
