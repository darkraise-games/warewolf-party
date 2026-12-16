extends RefCounted

# Translations are local presentation data. Leave protocol IDs and save data in their original form.
const LANGUAGES = {"en": "English", "vi": "Tiếng Việt", "es": "Español"}
var code = "en"
var words = {}
var patterns = []
var placeholder = RegEx.create_from_string("@?\\{([0-3])\\}")
var preferences = "user://language.cfg"


func setup():
	var config = ConfigFile.new()
	var preferred = OS.get_locale_language()
	if config.load(preferences) == OK:
		preferred = config.get_value("game", "language", preferred)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--lang="):
			preferred = arg.trim_prefix("--lang=")
	select(preferred)


func select(id, persist = false):
	code = id if LANGUAGES.has(id) else "en"
	words = {}
	patterns.clear()
	if code != "en":
		var data = JSON.parse_string(FileAccess.get_file_as_string("res://i18n/" + code + ".json"))
		if data is Dictionary:
			words = data
		else:
			code = "en"
	for key in words:
		if "{0}" in key:
			var expression = RegEx.new()
			var pattern = "\\Q" + key + "\\E"
			for i in range(4):
				pattern = pattern.replace("{%d}" % i, "\\E(.+?)\\Q")
			if expression.compile("^" + pattern + "$") == OK:
				patterns.append([expression, words[key], placeholder.search_all(words[key])])
	if persist:
		var config = ConfigFile.new()
		config.set_value("game", "language", code)
		if config.save(preferences) != OK:
			push_warning("Could not save language choice")


func set_catalog(catalog):
	if code == "en":
		return
	for role in catalog.get("roles", []):
		words[role.info] = t("role." + role.id) if words.has("role." + role.id) else role.info
		words[role.id.capitalize()] = t(role.name)
	for deck in catalog.get("decks", []):
		words[deck.id.replace("-", " ").capitalize()] = t(deck.name)


func t(value):
	return words.get(str(value), str(value))


func line(item):
	if item.get("kind", "") in ["chat", "whisper"]:
		return item.text
	if item.get("kind", "") in ["promise", "claim", "doctor", "clear", "expose"] and " · " in item.text:
		var parts = item.text.rsplit(" · ", true, 1)
		return parts[0] + " · " + event(parts[1])
	return event(item.text)


# Match only generated messages, keeping player names in captured fields verbatim.
func event(value, nested = false):
	if words.has(value) or code == "en":
		return t(value)
	if not nested and value.ends_with(" I want an explanation."):
		return event(value.trim_suffix(" I want an explanation."), true) + " " + t("I want an explanation.")
	for pair in patterns:
		var found = pair[0].search(value)
		if found:
			# Build once so punctuation or braces inside names can never become fields.
			var result = ""
			var offset = 0
			for field in pair[2]:
				result += pair[1].substr(offset, field.get_start() - offset)
				var part = found.get_string(int(field.get_string(1)) + 1)
				if field.get_string().begins_with("@"):
					part = t(part) if nested else event(part, true)
				result += part
				offset = field.get_end()
			return result + pair[1].substr(offset)
	return value
