extends RefCounted

# Casual progress and custom sets travel independently. Sound, motion,
# connections, private notes and in-progress rooms stay on the device.
const Dress = preload("res://costume.gd")
const Progress = preload("res://story_progress.gd")
const KEYS = ["name", "skin", "won", "played", "chapter", "mastery", "seals", "awards"]
var game
var origin = ""
var return_to = "profile"
var email = ""
var token = ""
var remote = {}
var status = ""
var busy = false
var automatic = false
var dirty = false


func setup(owner):
	game = owner
	if OS.has_feature("web"):
		origin = str(JavaScriptBridge.eval("location.origin"))
		return

	var options = JSON.parse_string(FileAccess.get_file_as_string("res://art/offline.json"))
	if options is Dictionary and valid_origin(options.get("accountServer", "")):
		origin = options.accountServer
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--account-server="):
			var url = arg.trim_prefix("--account-server=").trim_suffix("/")
			if valid_origin(url):
				origin = url


func enter(destination):
	return_to = destination
	open()


func close():
	match return_to:
		"home":
			game.home()
		"ranked":
			game.social.open_ranked()
		"story":
			game.chapters(game.story_page)
		"set_editor", "set_library":
			game.game_sets.return_from_login(return_to)
		_:
			game.settings()


func snapshot():
	var result = {}
	for key in KEYS:
		result[key] = game.profile[key]
	if game.profile.has("firelight"):
		result.firelight = game.Firelight.read(game.profile)
	if game.profile.has("stars"):
		result.stars = game.profile.stars
	if result.name.strip_edges().is_empty():
		result.name = "Aster"
	if game.profile.get("look", -1) >= 0:
		result.look = game.profile.look
	for key in ["outfit", "accessory"]:
		if game.profile.get(key, 0) != 0:
			result[key] = game.profile[key]
	if not game.profile.get("favorites", []).is_empty():
		result.favorites = game.profile.favorites
	return result.duplicate(true)


func valid_origin(value):
	var check = RegEx.new()
	check.compile(
		"^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$|^http://(localhost|127[.]0[.]0[.]1)(:[0-9]{1,5})?$"
	)
	return check.search(value) != null


func valid_save(data):
	if not data is Dictionary or not data.has("revision") or not data.has("profile"):
		return false
	if typeof(data.revision) not in [TYPE_FLOAT, TYPE_INT] or data.revision < 0:
		return false
	var p = data.profile
	if p == null:
		return data.revision == 0
	if not p is Dictionary or not p.has_all(KEYS):
		return false
	if not p.name is String or p.name.length() > 14 or p.name.is_empty():
		return false
	for key in ["skin", "won", "played", "chapter"]:
		if typeof(p[key]) not in [TYPE_FLOAT, TYPE_INT] or p[key] < 0 or p[key] != floor(p[key]):
			return false
	if (
		p.has("look")
		and (
			typeof(p.look) not in [TYPE_FLOAT, TYPE_INT]
			or p.look != floor(p.look)
			or p.look < -1
			or p.look >= 96
		)
	):
		return false
	for key in ["outfit", "accessory"]:
		if not Dress.valid_index(p.get(key, 0), Dress.FIELDS[key]):
			return false
	if not Dress.valid_slots(p.get("favorites", [])):
		return false
	if p.has("firelight") and not game.Firelight.valid(p.firelight, p.chapter):
		return false
	if p.has("stars"):
		if not p.stars is Array or p.stars.size() != p.chapter:
			return false
		for score in p.stars:
			if not Dress.valid_index(score, 4) or score < 1:
				return false
	elif p.chapter > 6:
		return false
	if p.skin >= 12 or p.chapter > 30 or p.won > p.played:
		return false
	if not p.mastery is Dictionary or not p.awards is Array or not p.seals is Array:
		return false
	if p.mastery.size() > 64 or p.seals.size() > 6 or p.awards.size() > 32:
		return false
	for count in p.mastery.values():
		if typeof(count) not in [TYPE_INT, TYPE_FLOAT]:
			return false
	for entry in p.awards + p.seals:
		if not entry is String:
			return false
	return true


func request(path, method, data = null):
	var http = HTTPRequest.new()
	game.add_child(http)
	http.timeout = 12
	http.max_redirects = 0
	http.body_size_limit = 65536
	var headers = PackedStringArray(["Content-Type: application/json"])
	if token != "":
		headers.append("Authorization: Bearer " + token)
	var error = http.request(
		origin + "/api/v1/" + path, headers, method, JSON.stringify(data) if data != null else ""
	)
	if error == OK:
		var reply = await http.request_completed
		http.queue_free()
		var code = int(reply[1])
		if reply[0] == HTTPRequest.RESULT_SUCCESS and code in [200, 201]:
			var value = JSON.parse_string(reply[3].get_string_from_utf8())
			if value is Dictionary:
				return value
		if code == 401:
			status = "Sign-in failed or expired. Sign in again."
			token = ""
			remote = {}
		elif code == 409:
			match path:
				"traveler/sets":
					status = "Your sets changed on another device. Try again."
				"traveler":
					status = "Another device saved progress. Refresh to compare."
					remote = {}
				_:
					status = "Email or username already in use."
		elif code == 400:
			status = (
				"Check the email, password and username."
				if not path.begins_with("traveler")
				else "The server could not read this save."
			)
		elif code == 429:
			status = "Too many requests. Please try again later."
		else:
			status = "Account service unavailable. Try again later."
	else:
		http.queue_free()
		status = "Account service unavailable. Try again later."
	if path != "traveler/sets" or token.is_empty():
		automatic = false
	return null


func finish():
	busy = false
	if game.mode == "cloud":
		open()
	elif not status.is_empty() and not automatic:
		game.notice(status)
	if dirty and automatic:
		local_saved()


func authenticate(url, account, password, username = ""):
	if busy:
		return
	origin = url.strip_edges().trim_suffix("/")
	email = account.strip_edges()
	if not valid_origin(origin):
		status = "Account service unavailable. Try again later."
		open()
		return
	busy = true
	token = ""
	remote = {}
	status = "Connecting…"
	open()
	var body = {"email": email, "password": password}
	if username != "":
		body.username = username
	var data = await request(
		"auth/login" if username == "" else "auth/register", HTTPClient.METHOD_POST, body
	)
	if data is Dictionary and data.get("accessToken") is String:
		token = data.accessToken
		busy = false
		await refresh()
		return
	if data != null:
		status = "Unexpected account response."
	finish()


func refresh():
	if busy or token == "":
		return
	busy = true
	status = "Reading cloud save…"
	redraw()
	var data = await request("traveler", HTTPClient.METHOD_GET)
	if valid_save(data):
		if automatic and remote.get("revision") != data.revision:
			automatic = false
			dirty = false
		remote = data
		status = "Compare both copies before choosing a save."
	elif data != null:
		remote = {}
		automatic = false
		status = "Incompatible cloud save."
	finish()


func upload():
	if busy or token == "" or remote.is_empty():
		return
	busy = true
	dirty = false
	status = "Saving…"
	redraw()
	var data = await request(
		"traveler", HTTPClient.METHOD_PUT, {"profile": snapshot(), "revision": remote.revision}
	)
	if valid_save(data) and data.profile != null:
		remote = data
		status = "Cloud save updated."
	elif data != null:
		automatic = false
		status = "Unexpected save response. Refresh to compare."
	finish()


func restore():
	if busy or remote.is_empty() or remote.profile == null:
		return
	automatic = false
	dirty = false
	var copy = remote.profile.duplicate(true)
	for key in KEYS:
		game.profile[key] = copy[key]
	game.profile.erase("firelight")
	if copy.has("firelight"):
		game.profile.firelight = copy.firelight
	game.profile.stars = Progress.ratings(copy)
	game.profile.merge(Dress.appearance(copy), true)
	game.profile.favorites = copy.get("favorites", [])
	game.save()
	status = "Traveler restored on this device."
	open()


func local_saved():
	if not automatic:
		return
	dirty = true
	if not busy:
		upload()


func sign_out():
	if "game_sets" in game:
		game.game_sets.sign_out()
	token = ""
	automatic = false
	dirty = false
	remote = {}
	email = ""
	status = "Signed out. The local traveler is still on this device."
	open()


func redraw():
	if game.mode == "cloud":
		open()


func summary(p):
	if p == null:
		return "No cloud save yet"
	var details = (
		game.t("%s    ·    %d wins / %d matches    ·    %d stages    ·    %d stars")
		% [p.name, p.won, p.played, p.chapter, Progress.total(p)]
	)
	var story = game.Firelight.read(p)
	var notes = []
	for choice in game.Firelight.CHOICES:
		var acts = []
		for i in story.voices.size():
			if story.voices[i] == choice:
				acts.append(str(i + 1))
		if not acts.is_empty():
			notes.append(game.t(choice.capitalize()) + " " + ",".join(acts))
	if story.ending:
		notes.append(game.t(game.Firelight.ENDINGS[story.ending].title))
	return details if notes.is_empty() else details + "\n" + "   ·   ".join(notes)


func confirm(download):
	var veil = game.overlay()
	var col = game.panel(veil, 392, 260, 656, 360, 25)
	game.text(
		col,
		"Replace the local traveler?" if download else "Replace the cloud save?",
		29,
		game.GOLD,
		true
	)
	game.text(
		col,
		"These copies will not be merged. The selected destination will be overwritten.",
		19,
		game.CREAM,
		false,
		true
	)
	game.space(col)
	game.button(col, "Cancel", open)
	game.button(
		col, "Restore to device" if download else "Save to cloud", restore if download else upload, true
	)


func open(register = false):
	game.wipe()
	game.mode = "cloud"
	var height = 814 if token else 694 if register else 568
	var col = game.panel(game.stage, 714, (900 - height) / 2, 680, height, 27)
	game.text(col, "Account & cloud saves", 34, game.CREAM, true, true)
	game.text(
		col,
		"Sign in for wardrobe backup, cloud saves and ranked play." if token.is_empty() else "Signed in",
		18,
		game.MINT,
		false,
		true
	)
	if busy:
		game.text(col, status, 19, game.MINT, false, true)
		return
	if token == "":
		var account = game.field(col, "Email", email, 200)
		var name_field = game.field(col, "Username", "", 20) if register else null
		var password = game.field(col, "Password", "", 128)
		password.secret = true
		if register:
			(
				game
				. text(
					col,
					"Username 3–20 letters, numbers, _ or -. Password 8+ characters with upper and lower case and a number.",
					16,
					game.MUTED,
					false,
					true
				)
			)
		var submit = game.button(
			col,
			"Create account" if register else "Sign in",
			func():
				if account.text.strip_edges().is_empty() or password.text.is_empty():
					game.notice("Enter your email and password.")
					return
				if register and name_field.text.strip_edges().is_empty():
					game.notice("Choose a username.")
					return
				authenticate(
					origin,
					account.text,
					password.text,
					name_field.text.strip_edges() if register else ""
				),
			true
		)
		password.text_submitted.connect(func(_value): submit.pressed.emit())
		game.button(
			col,
			"Use existing account" if register else "Create an account",
			func():
				email = account.text
				open(not register)
		)
	else:
		game.text(col, email, 16, game.MUTED, false, true)
		game.text(col, "THIS DEVICE", 16, game.GOLD)
		game.text(col, summary(snapshot()), 16, game.CREAM, false, true)
		if not remote.is_empty():
			game.text(col, game.t("CLOUD    /    Revision %d") % remote.revision, 16, game.GOLD)
			game.text(col, summary(remote.profile), 16, game.CREAM, false, true)
			var controls = game.row(col)
			game.button(
				controls,
				"Save to cloud",
				confirm.bind(false) if remote.profile != null else upload,
				true
			)
			game.button(controls, "Restore to device", confirm.bind(true)).disabled = (
				remote.profile == null
			)
			if same_progress() or automatic:
				game.button(
					col,
					game.t("Auto-save this session    %s") % game.t("On" if automatic else "Off"),
					func():
						automatic = not automatic
						open()
				)
		game.button(col, "Refresh cloud save", refresh)
		game.button(col, "Sign out", sign_out)
	game.text(col, status, 17, game.MINT, false, true)
	game.space(col)
	(
		game
		. text(
			col,
			"Custom sets are saved separately from your traveler. Sign-in lasts up to one hour. Passwords are never saved on this device.",
			16,
			game.MUTED,
			false,
			true
		)
	)
	var back = "Back to traveler" if return_to == "profile" else "Back"
	if return_to == "ranked":
		back = "Back to standings"
	if return_to == "story":
		back = "Back to story"
	if return_to in ["set_editor", "set_library"]:
		back = "Back to game sets"
	game.button(col, back, close, return_to in ["ranked", "story"] and not token.is_empty())


func same_progress():
	# Godot's JSON parser reads numbers as floats, including whole numbers.
	return not remote.is_empty() and remote.profile == JSON.parse_string(JSON.stringify(snapshot()))
