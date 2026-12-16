extends RefCounted

var game
var challenge = ""
var roster = false
var selected = ""
var report_target = ""
var board = []
var page = 1
var pages = 1
var personal = null
var verified = false
var loading = false
var install_key = ""


func setup(owner):
	game = owner
	var testing = "--smoke" in OS.get_cmdline_user_args() or "--capture" in OS.get_cmdline_user_args()
	if not testing and FileAccess.file_exists("user://guest.id"):
		install_key = FileAccess.get_file_as_string("user://guest.id")
	if install_key.length() != 64:
		install_key = Crypto.new().generate_random_bytes(32).hex_encode()
		if not testing:
			var file = FileAccess.open("user://guest.id", FileAccess.WRITE)
			if file:
				file.store_string(install_key)


func secure_host():
	return (
		game.address.begins_with("wss://")
		or game.address.begins_with("ws://127.0.0.1:")
		or game.address.begins_with("ws://localhost:")
	)


func open_ranked():
	board = []
	page = 1
	pages = 1
	personal = null
	verified = false
	loading = true
	ranked_menu()
	request_page(1)


func request_page(number):
	var message = {"type": "leaders", "page": number}
	if not game.cloud.token.is_empty() and secure_host():
		var previous = challenge
		while game.cloud.busy and game.mode == "ranked":
			await game.get_tree().process_frame
		if game.mode != "ranked" or previous != challenge:
			return
		game.cloud.busy = true
		var permit = await game.cloud.request(
			"traveler/ranked", HTTPClient.METHOD_POST, {"challenge": challenge}
		)
		game.cloud.busy = false
		if game.mode != "ranked" or previous != challenge:
			return
		if permit and permit.has("pass"):
			message.pass = permit.pass
	game.send_packet(message)


func receive_board(message):
	loading = false
	board = message.leaders
	page = int(message.get("page", 1))
	pages = int(message.get("pages", 1))
	verified = message.has("personal")
	personal = message.get("personal")
	ranked_menu()


func score_line(parent, label, entry, tint):
	var line = game.row(parent)
	var title = game.plain_text(line, label, 18, tint)
	title.clip_text = true
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	game.plain_text(
		line, game.t("%d / %d wins     %d pts") % [entry.wins, entry.played, entry.rating], 17, tint
	)


func ranked_menu():
	game.wipe()
	game.mode = "ranked"
	var col = game.panel(game.stage, 730, 44, 660, 812, 28)
	game.text(col, "RANKED    /    CLASSIC     •     6 PLAYERS", 16, game.GOLD)
	game.text(col, "Village standings", 36, game.CREAM, true)
	game.text(
		col,
		"Your username is public. Start at 1,000 points. The wolf plays for 30 points and each villager for 6. Leaving counts as a loss.",
		17, game.MUTED, false, true
	)
	if not game.cloud.token.is_empty() and not loading:
		var card = game.column(game.frame(col, "183848", "3d5a63", 12))
		if personal:
			score_line(card, game.t("Your rank  #%d") % personal.rank, personal, game.MINT)
		else:
			var hint = "Play your first ranked game to earn a rank." if verified else "Personal rank unavailable."
			game.text(card, hint, 17, game.MINT, false, true)
	var list = game.scroll(col)
	if loading:
		game.text(list, "Loading standings…", 18, game.MINT)
	elif board.is_empty():
		game.text(list, "The first result will open the leaderboard.", 18, game.MINT, false, true)
	else:
		game.text(list, "Equal points share a rank.", 16, game.MUTED)
	for i in range(board.size()):
		var u = board[i]
		var mine = personal and personal.name == u.name
		score_line(
			list, "#%d   %s" % [u.get("rank", i + 1), u.name], u, game.GOLD if mine else game.CREAM
		)
	if pages > 1:
		var nav = game.row(col, 12)
		var prev = game.button(nav, "Previous page", request_page.bind(page - 1), false, 40)
		prev.disabled = page <= 1
		game.plain_text(nav, game.t("Page %d of %d") % [page, pages], 16, game.GOLD)
		var next = game.button(nav, "Next page", request_page.bind(page + 1), false, 40)
		next.disabled = page >= pages
	if game.cloud.token.is_empty():
		game.button(col, "Sign in to compete", game.cloud.enter.bind("ranked"), true)
	else:
		game.button(col, "Join ranked queue", ranked_join, true)
	game.button(col, "Back", game.find_match)


func ranked_join():
	if game.cloud.busy or game.cloud.token.is_empty():
		game.notice("Wait for account sync or sign in again.")
		return
	if not secure_host():
		game.notice("Ranked play requires a secure village host.")
		return
	var previous = challenge
	game.cloud.busy = true
	var permit = await game.cloud.request(
		"traveler/ranked", HTTPClient.METHOD_POST, {"challenge": challenge}
	)
	game.cloud.busy = false
	if game.mode != "ranked" or challenge != previous:
		return
	if not permit or not permit.has("pass"):
		game.notice("Check your account and the ranked service.")
		return
	game.search_match("ranked", permit.pass)


func show(id = ""):
	roster = true
	report_target = ""
	selected = id
	game.voice.suspend()
	game.world.input_enabled = false
	game.wipe()
	game.overlay()
	var people = game.state.players
	if selected.is_empty() or game.person(selected).is_empty():
		selected = people[0].id
	var person = game.person(selected)
	var card = preload("res://traveler_card.gd").new()
	card.setup(game, person, false)
	var col = game.panel(game.stage, 790, 54, 504, 792, 26)
	game.text(col, game.t("TRAVELERS    /    %d AT THE FIRE") % people.size(), 16, game.GOLD)
	game.text(col, "Character cards", 33, game.CREAM, true)
	game.text(col, "Select a player. Drag the card to turn the model.", 17, game.MUTED, false, true)
	var list = game.scroll(col)
	for p in people:
		var tag = (
			"You"
			if p.id == game.state.me
			else (
				"Bot"
				if p.get("bot", false)
				else "Blocked" if p.get("blocked", false) else "Online" if p.online else "Away"
			)
		)
		game.button(list, p.name + "    ·    " + game.t(tag), show.bind(p.id), p.id == selected, 40)
	if person.has("member"):
		game.text(
			col,
			"Block to hide their chat and voice and avoid matching with them again on this host.",
			16,
			game.MUTED,
			false,
			true
		)
		var row = game.row(col)
		game.button(
			row, "Unblock" if person.get("blocked", false) else "Block", action.bind("block", person, "")
		)
		game.button(row, "Report", report.bind(person))
	game.button(col, "Return to game", close, true)


func report(person):
	if not roster:
		return
	report_target = person.member
	var veil = game.overlay()
	var col = game.panel(veil, 448, 163, 544, 574, 29)
	game.text(col, game.t("Report %s") % person.name, 30, game.CREAM, true, true)
	(
		game
		. text(
			col,
			"Choose a reason to send the player reference and room number to this host’s operator. No audio or chat is attached.",
			18,
			game.MUTED,
			false,
			true
		)
	)
	for reason in ["Harassment", "Cheating", "Disruption", "Inappropriate name"]:
		game.button(col, reason, action.bind("report", person, reason))
	game.space(col)
	game.button(col, "Cancel", show.bind(selected))


func action(kind, person, reason):
	game.send_packet(
		{
			"type": kind,
			"code": game.state.code,
			"match": game.state.match,
			"seat": person.id,
			"member": person.member,
			"enabled": not person.get("blocked", false),
			"reason": reason
		}
	)
	show(person.id)


func close():
	roster = false
	report_target = ""
	game.draw_match()
