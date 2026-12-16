extends RefCounted

# Match-only artwork. Keep lobby and private role-card controls independent.
const Hearth = preload("res://hearth.gd")
const Glyph = preload("res://glyphs.gd")
const ICONS = {
	"settings": preload("res://hearth/hud/settings.svg"),
	"shirt": preload("res://hearth/hud/shirt.svg"),
	"fire": preload("res://hearth/hud/fire.svg"),
	"book": preload("res://hearth/hud/book.svg"),
	"sound": preload("res://hearth/hud/sound.svg"),
	"pause": preload("res://hearth/hud/pause.svg"),
	"more": preload("res://hearth/hud/more.svg"),
	"ask": preload("res://hearth/hud/ask.svg"),
	"defend": preload("res://hearth/hud/defend.svg"),
	"accuse": preload("res://hearth/hud/accuse.svg"),
	"vote": preload("res://hearth/hud/hammer.svg"),
}
# Center lines in the 1440 × 900 design canvas. Each SVG has a different
# amount of shadow below the face, so align the faces, including on resize.
const TOP_Y = 82
const ACTION_Y = 784
const STACK_HEIGHT = 160
const STACK_Y = ACTION_Y - 75
const HEADER_Y = 49
const SLAB = preload("res://hearth/hud/slab.svg")
const VERDICT = preload("res://hearth/hud/verdict.svg")
const LAUREL = preload("res://hearth/hud/laurel.svg")
var game
var expanded = false
var history_scroll
var scroll_tab = ""
var scroll_position = -1
var caret = -1
var menu = false
var options = false
var started = 0.0
var portraits = {}
var studio


func _init(owner):
	game = owner


func clear_portraits():
	if is_instance_valid(studio):
		studio.queue_free()
	studio = null
	portraits.clear()


# Render all heads together once per deal. Subsequent messages and redraws
# reuse atlas regions, so no animation loops or readbacks run for portraits.
func prepare_portraits(preview = []):
	clear_portraits()
	if DisplayServer.get_name() == "headless":
		return
	studio = SubViewport.new()
	studio.own_world_3d = true
	studio.transparent_bg = true
	studio.render_target_update_mode = SubViewport.UPDATE_ONCE
	var tile = [128, 128, 192, 256][game.profile.quality]
	studio.size = Vector2i.ONE * tile * (4 if preview.is_empty() else 1)
	game.add_child(studio)
	var camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 7.2 if preview.is_empty() else 1.8
	camera.position.z = 4
	studio.add_child(camera)
	for k in range(2):
		var light = DirectionalLight3D.new()
		light.rotation_degrees = Vector3(-34, -30 if k == 0 else 114, 0)
		light.light_color = Color("ffdfbd" if k == 0 else "bbdcff")
		light.light_energy = 1.27 if k == 0 else 1.65
		studio.add_child(light)
	var players = game.state.players if preview.is_empty() else preview
	for i in players.size():
		var id = players[i].id
		var head = game.world.actors[id].head.duplicate(0)
		studio.add_child(head)
		for mesh in head.find_children("*", "MeshInstance3D", true, false):
			mesh.material_override = null
		head.position = Vector3(i % 4 - 1.5, 1.5 - i / 4, 0) * 1.8 - Vector3.UP * .14
		head.rotation = Vector3(.18, .31, -.08)
		if not preview.is_empty():
			head.position = Vector3(0, -.14, 0)
		var atlas = AtlasTexture.new()
		atlas.atlas = studio.get_texture()
		atlas.region = Rect2(i % 4 * tile, i / 4 * tile, tile, tile)
		portraits[id] = atlas


func center(parent, value, at, dimensions, px):
	var label = game.plain_text(parent, value, px)
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	Hearth.fit(label, px, dimensions.x)
	label.position = at
	label.size = dimensions
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


func bare(parent, title, cb, pos, dims):
	var b = game.button(parent, "", cb)
	b.tooltip_text = game.t(title)
	b.accessibility_name = b.tooltip_text
	b.position = pos
	b.size = dims
	for key in ["normal", "hover", "pressed", "hover_pressed"]:
		b.add_theme_stylebox_override(key, StyleBoxEmpty.new())
	b.mouse_entered.connect(func(): b.modulate = Color(1.24, 1.19, 1.1))
	b.mouse_exited.connect(func(): b.modulate = Color.WHITE)
	b.button_down.connect(func(): b.self_modulate = Color(.72, .72, .72))
	b.button_up.connect(func(): b.self_modulate = Color.WHITE)
	return b


func disc(title, key, action, x, extent = 100, axis = TOP_Y):
	var radius = roundi(extent * 51.0 / 110.0)
	var b = bare(game.stage, title, action, Vector2(x, axis - radius), Vector2.ONE * extent)
	var medallion = Hearth.image(b, preload("res://hearth/hud/disc.svg"), Vector2.ZERO, b.size)
	var art = ICONS.get(key)
	if not art:
		art = Glyph.icon(key, 62)
	var glyph = Hearth.image(
		medallion, art, Vector2(extent * .21, radius - extent * .29), Vector2.ONE * extent * .58
	)
	if key == "book":
		# The spine extends below the open pages.
		glyph.position.y -= 1
	if not ICONS.has(key):
		glyph.modulate = game.GOLD
	b.button_down.connect(func(): medallion.position.y = 4)
	b.button_up.connect(func(): medallion.position.y = 0)
	return b


func ticker():
	if game.state.has("remainingMs"):
		return maxi(0, ceili((game.phase_ends - Time.get_ticks_msec()) / 1000.0))
	return maxi(0, floori(game.world.clock - started))


func banner(v):
	var stage = game.stage
	var first = stage.get_child_count()
	Hearth.image(
		stage, preload("res://hearth/hud/clock.svg"), Vector2(339, TOP_Y - 36), Vector2(274, 82)
	)
	Hearth.image(
		stage, preload("res://hearth/hud/phase.svg"), Vector2(111, TOP_Y - 43), Vector2(309, 96)
	)
	var face = Hearth.image(
		stage, preload("res://hearth/hud/sunmoon.svg"), Vector2(23, TOP_Y - 71), Vector2(152, 152)
	)
	face.flip_h = v.phase in ["NIGHT", "CUPID_LINK", "WITCH_ACTION"]
	var heading = game.t(game.PHASES[v.phase])
	if v.phase in ["DAY_DISCUSSION", "NIGHT"]:
		heading = game.t("Day %d" if v.phase == "DAY_DISCUSSION" else "Night %d") % v.round
	center(stage, heading.to_upper(), Vector2(173, TOP_Y - 40), Vector2(200, 80), 45)
	var jewel = Control.new()
	stage.add_child(jewel)
	jewel.position = Vector2(436, TOP_Y)
	jewel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	jewel.draw.connect(
		func():
			jewel.draw_colored_polygon(
				PackedVector2Array(
					[
						Vector2(0, -13),
						Vector2(4, -4),
						Vector2(12, 0),
						Vector2(4, 4),
						Vector2(0, 13),
						Vector2(-4, 4),
						Vector2(-12, 0),
						Vector2(-4, -4)
					]
				),
				game.GOLD
			)
	)
	game.phase_clock = center(stage, "00:00", Vector2(449, TOP_Y - 31), Vector2(126, 64), 37)
	game.update_clock()
	game.pin_since(first, Vector2(-1, -1))
	first = stage.get_child_count()
	disc("Settings", "settings", game.match_settings, 942).name = "MatchSettings"
	disc("Role", "book", game.show_role, 1064).name = "RoleBook"
	disc(
		"Sound" if game.sound_on else "Muted",
		"sound" if game.sound_on else "mute",
		game.toggle_audio,
		1186
	)
	var can_pause = v.solo or v.get("canPause", false)
	disc("Menu", "pause" if can_pause else "more", open_menu, 1308).name = "MatchMenu"
	game.pin_since(first, Vector2(1, -1))


func open_menu():
	menu = not menu
	game.draw_match()


func pause_panel(v):
	var veil = game.overlay()
	var col = game.panel(veil, 459, 223, 522, 454, 31)
	var heading = "PAUSED" if v.solo or v.paused else "Menu"
	Hearth.fit(game.text(col, heading, 37, game.GOLD), 37, 400).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var kind = (
		"RANKED"
		if v.get("ranked", false)
		else (
			"ONLINE"
			if v.get("matched", false)
			else "SOLO" if v.solo else game.t("PARTY  %s") % game.lan.party_code()
		)
	)
	game.plain_text(col, game.t(kind) + "   /   " + game.t(v.deck.replace("-", " ").capitalize()), 18, game.MINT).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	game.space(col)
	if v.paused:
		var by = game.person(v.pausedBy).name
		game.plain_text(col, game.t("Paused by %s") % by, 20, game.CREAM, false, true)
		game.phase_clock = game.text(col, "", 32, game.GOLD, true)
		game.phase_clock.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		game.update_clock()
		if v.pausedBy == v.me:
			game.button(col, "Resume", game.command.bind({"type":"resume_turn"}), true, 54).name = "ResumeMatch"
	else:
		if v.get("canPause", false):
			game.button(col, "Pause 30 s · Once per game", game.command.bind({"type":"pause"}), false, 54).name = "PauseTurn"
		game.button(col, "Resume" if v.solo else "Back", open_menu, true, 60).name = "ResumeMatch"
	game.button(col, "Character cards", game.social.show, false, 54)
	game.button(col, "Leave village", game.confirm_leave, false, 54)


func flip_card():
	game.sounds.cue("flip")
	game.card_up = not game.card_up
	game.draw_match()
	var tile = game.stage.get_node_or_null("RoleTile")
	if tile and not game.profile.reduced:
		tile.pivot_offset = tile.size * .5
		tile.scale.x = .05
		tile.create_tween().tween_property(tile, "scale:x", 1.0, .17).set_trans(Tween.TRANS_SINE)


func role_tile():
	var up = game.card_up
	var tile = bare(
		game.stage, "Hide role" if up else "Show role", flip_card,
		Vector2(630, 25), Vector2(284, 110)
	)
	tile.name = "RoleTile"
	game.pin(tile, Vector2.UP)
	var frame = game.skin("142c39f5", "e1b567", 16)
	frame.set_border_width_all(3)
	frame.shadow_size = 7
	frame.shadow_color = Color("08091388")
	for key in ["normal", "hover", "pressed"]:
		tile.add_theme_stylebox_override(key, frame)
	if up:
		var role = game.state.role
		var art = load("res://art/" + ("seer" if role == "SCOUT" else role.to_lower()) + ".png")
		var pic = Hearth.image(tile, art, Vector2(10, 7), Vector2(81, 96))
		pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	else:
		Hearth.image(tile, preload("res://hearth/hud/sunmoon.svg"), Vector2(7, 10), Vector2(90, 90))
	center(tile, game.t(game.state.roleName if up else "Secret role"), Vector2(94, 15), Vector2(179, 44), 27)
	var hint = center(tile, tile.tooltip_text, Vector2(94, 58), Vector2(179, 34), 19)
	hint.add_theme_color_override("font_color", game.MINT)


func compact_panel():
	var frame = Control.new()
	game.stage.add_child(frame)
	frame.position = Vector2(982, 161)
	frame.size = Vector2(432, 468)
	Hearth.image(frame, preload("res://hearth/hud/council.svg"), Vector2.ZERO, frame.size)
	var title = bare(frame, "Council", expand, Vector2(12, HEADER_Y - 40), Vector2(266, 80))
	title.name = "CouncilDetails"
	Hearth.image(title, preload("res://hearth/hud/people.svg"), Vector2(12, 11), Vector2(58, 58))
	var channel = "Pack chat" if game.state.get("nightTeam", false) else "Council"
	var nameplate = center(title, game.t(channel), Vector2(76, 0), Vector2(185, 80), 36)
	if not OS.has_feature("web"):
		nameplate.add_theme_font_override("font", game.title_font)
		nameplate.position.y += 1
	var enlarge = bare(frame, "Enlarge chat", open_chat, Vector2(278, HEADER_Y - 36), Vector2(66, 72))
	enlarge.name = "EnlargeChat"
	Hearth.image(enlarge, Glyph.icon("expand", 36), Vector2(15, 18), Vector2(36, 36)).modulate = (
		game.GOLD
	)
	var fold = bare(frame, "Council", game.toggle_council, Vector2(345, HEADER_Y - 40), Vector2(75, 80))
	fold.name = "FoldCouncil"
	Hearth.image(fold, preload("res://hearth/arrow.svg"), Vector2(16, 28), Vector2(40, 24))
	var content = game.column(frame, 6)
	content.position = Vector2(19, 103)
	content.size = Vector2(394, 341)
	return content


func expand():
	expanded = true
	game.folded = false
	game.tab = "Council"
	game.draw_match()


func open_chat():
	if is_instance_valid(game.phase_notice):
		game.phase_notice.hide()
	game.folded = false
	game.tab = "Chat"
	game.draw_match()


func close_chat():
	game.tab = "Council"
	game.draw_match()


func large_chat():
	var col = game.panel(game.stage, 610, 150, 804, 544, 18)
	col.get_parent().name = "LargeChat"
	col.add_theme_constant_override("separation", 7)
	var header = game.row(col)
	game.emblem(header, "chat", game.GOLD, 32)
	var channel = "Council" if game.person(game.state.me).alive else "Ghost chat"
	if game.state.get("nightTeam", false):
		channel = "Pack chat"
	game.text(header, channel, 25, game.CREAM, true)
	game.gap(header)
	if game.voice.available():
		var mixer = game.illustrated(
			game.button(header, "Voice chat", game.voice.options, false, 45), "mic", game.GOLD, 24
		)
		mixer.name = "ChatVoice"
		mixer.size_flags_horizontal = Control.SIZE_SHRINK_END
	var shrink = game.illustrated(
		game.button(header, "", close_chat, false, 45), "shrink", game.GOLD, 25
	)
	shrink.name = "ShrinkChat"
	shrink.tooltip_text = game.t("Shrink chat")
	shrink.accessibility_name = shrink.tooltip_text
	shrink.custom_minimum_size.x = 58
	shrink.size_flags_horizontal = Control.SIZE_SHRINK_END
	return col


# A new snapshot rebuilds the HUD, even when another player just sent a line.
# Keep readers at their current place and follow the newest line only at the bottom.
func remember_chat():
	caret = -1
	if is_instance_valid(game.compose):
		game.draft = game.compose.text
		if game.compose.has_focus():
			caret = game.compose.caret_column
	scroll_position = -1
	if is_instance_valid(history_scroll) and history_scroll.is_inside_tree() and scroll_tab == game.tab:
		var bar = history_scroll.get_v_scroll_bar()
		if bar.value + bar.page < bar.max_value - 4:
			scroll_position = history_scroll.scroll_vertical
	history_scroll = null


func track_chat(scroller, follow):
	history_scroll = scroller
	scroll_tab = game.tab
	scroller.name = "ChatScroll"
	var bar = scroller.get_v_scroll_bar()
	var saved = scroll_position
	if saved >= 0 or follow:
		# The width of wrapped messages settles after the scroll bar appears.
		var restore = func():
			if scroller.is_inside_tree():
				scroller.set_deferred("scroll_vertical", saved if saved >= 0 else int(bar.max_value))
		bar.changed.connect(restore)
		restore.call()


func message(list, item, p):
	var active = item.speaker == game.state.me
	var private_line = item.kind == "whisper"
	var card = game.frame(list, "184449" if active else "203c50", "42746e" if active else "345365", 6)
	var line = game.row(card, 8)
	if portraits.has(p.id):
		var badge = Control.new()
		line.add_child(badge)
		badge.custom_minimum_size = Vector2(44, 44)
		badge.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		badge.draw.connect(
			func():
				badge.draw_circle(Vector2(22, 22), 20, Color("101c30"), true, -1, true)
				badge.draw_arc(
					Vector2(22, 22), 20, 0, TAU, 40, game.MINT if active else game.GOLD, 1.4, true
				)
		)
		Hearth.image(badge, portraits[p.id], Vector2(-4, -4), Vector2(52, 52))
	else:
		Hearth.portrait(line, p, 42, game.world.CLOAKS)
	var body = game.column(line, 0)
	var top = game.row(body, 5)
	var author = game.plain_text(top, p.name, 16, game.MINT if active else game.GOLD)
	author.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	author.clip_text = true
	author.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	if private_line:
		game.text(top, "Private", 14, game.MINT)
	elif game.tab == "Chat":
		game.plain_text(top, "R%d" % item.round, 14, game.MUTED)
	var words = game.plain_text(body, game.language.line(item), 17, game.CREAM, false, true)
	words.add_theme_constant_override("line_spacing", 0)


func plaque(b, key, primary, stacked, px, icon_px, max_width):
	var art = VERDICT if primary else SLAB
	for state in ["normal", "hover", "pressed", "hover_pressed", "disabled"]:
		var shade = Color.WHITE
		if state == "hover":
			shade = Color(1.28, 1.27, 1.2)
		elif state != "normal":
			shade = Color(.82, .78, .74)
		var style = Hearth.plate(art, 18 if stacked else 25, 68, shade)
		for side in [SIDE_LEFT, SIDE_RIGHT, SIDE_TOP, SIDE_BOTTOM]:
			style.set_texture_margin(side, 0)
		# Reserve the lower shadow and balance the icon above the text.
		style.content_margin_top = 21 if stacked else 19
		style.content_margin_bottom = 27 if stacked else 29
		if not stacked:
			style.content_margin_left = 44 if key == "vote" else 32
			style.content_margin_right = 26
		b.add_theme_stylebox_override(state, style)
	for state in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		b.add_theme_color_override(state, Color("441e12") if primary else Color("fff1c7"))
	b.add_theme_color_override("font_shadow_color", Color("ffe998" if primary else "0c0d19"))
	b.add_theme_constant_override("shadow_offset_y", 3)
	b.add_theme_constant_override("shadow_offset_x", 1)
	b.add_theme_constant_override("h_separation", 10)
	b.add_theme_constant_override("v_separation", 0)
	b.icon = ICONS.get(key)
	if not b.icon:
		b.icon = Glyph.icon(key, icon_px)
		for state in ["icon_normal_color", "icon_pressed_color", "icon_hover_color", "icon_focus_color"]:
			b.add_theme_color_override(state, Color("572310") if primary else Color("ffdf90"))
	b.expand_icon = true
	b.add_theme_constant_override("icon_max_width", icon_px)
	if stacked:
		b.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
		b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	Hearth.fit(b, px, max_width)
	if primary:
		b.add_theme_color_override("font_shadow_color", Color("ffed9c"))
	return b


func turn(title, is_day):
	var holder = Control.new()
	game.stage.add_child(holder)
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.position = Vector2(982, ACTION_Y - 68)
	holder.size = Vector2(426, 153)
	var highlight = is_day or game.state.actions.is_empty() or game.state.phase == "DAY_DISCUSSION"
	if not game.state.solo and not highlight:
		var hint = "Abstain" if game.state.phase == "DAY_VOTING" else "Skip action"
		var warning = center(holder, game.t(hint), Vector2(42, -38), Vector2(342, 38), 21)
		warning.add_theme_constant_override("outline_size", 6)
		warning.add_theme_color_override("font_outline_color", Color("111829"))
	for i in 2 if highlight else 0:
		var sprig = Hearth.image(holder, LAUREL, Vector2(352 if i else 0, 37), Vector2(74, 113))
		sprig.flip_h = i == 1
	var b = game.button(holder, title, func(): game.command({"type": "next"}), true, 143)
	b.name = "NextTurn"
	if is_day:
		b.text = b.text.to_upper()
	b.position = Vector2(35, 0)
	b.size = Vector2(356, 146)
	b.tooltip_text = game.t("Go to trial" if is_day else title)
	plaque(
		b,
		"vote" if is_day else "star",
		highlight,
		false,
		52 if is_day else 32,
		79 if is_day else 47,
		189 if is_day else 229
	)


func discussion():
	var extra = disc("Back" if game.more_actions else "More", "more", secondary, 38, 86, ACTION_Y - 16)
	extra.name = "SecondaryActions"
	center(game.stage, extra.tooltip_text, Vector2(20, ACTION_Y + 27), Vector2(123, 34), 22)
	var choices = game.row(game.stage, 19)
	choices.name = "DiscussionActions"
	choices.position = Vector2(152, STACK_Y)
	choices.size = Vector2(765, STACK_HEIGHT)
	var keys = ["why", "challenge", "promise"] if game.more_actions else ["ask", "defend", "accuse"]
	for k in keys:
		var title = {"why": "Why?", "challenge": "Last vote?", "promise": "Pledge vote"}.get(
			k, k.capitalize()
		)
		var symbol = {"why": "eye", "challenge": "bell", "promise": "star"}.get(k, k)
		var b = game.button(choices, title, game.say.bind(k), false, STACK_HEIGHT)
		b.text = b.text.to_upper()
		plaque(b, symbol, false, true, 34, 72, 193)
	if (game.state.canSearch or game.target) and not (game.folded or expanded or game.tab != "Council"):
		var hint = (
			game.t("Search a landmark  ·  E")
			if game.target.is_empty()
			else game.person(game.target[0]).name
		)
		var label = center(game.stage, hint, Vector2(233, 657), Vector2(575, 48), 25)
		label.add_theme_constant_override("outline_size", 8)
		label.add_theme_color_override("font_outline_color", Color("111829"))


func secondary():
	game.more_actions = not game.more_actions
	expanded = game.more_actions
	game.folded = false
	game.tab = "Council"
	game.draw_match()
