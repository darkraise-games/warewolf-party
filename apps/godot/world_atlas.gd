extends Control

const Globe = preload("res://world_globe.gd")
const Hearth = preload("res://hearth.gd")
var chart = preload("res://travel_chart.gd").new()
var globe = Globe.new()
var game
var picker
var list
var detail
var route_text
var confirm
var previous
var following
var selected
var former_focus
var hidden_ui = []


func build(owner_game, village_picker):
	name = "WorldAtlas"
	game = owner_game
	picker = village_picker
	former_focus = game.get_viewport().gui_get_focus_owner()
	if former_focus:
		former_focus.release_focus()
	for item in game.stage.get_children():
		if item is Control and item.visible:
			hidden_ui.append(item)
			item.hide()
	game.stage.add_child(self)
	size = game.DESIGN
	game.world.rig.cancel()
	game.world.input_enabled = false
	var shade = ColorRect.new()
	shade.color = Color("081525e4")
	add_child(shade)
	game.get_viewport().size_changed.connect(fit_backdrop.bind(shade))
	fit_backdrop(shade)
	var title = game.text(self, "World map", 36, game.CREAM, true)
	title.position = Vector2(43, 41)
	Hearth.fit(title, 36, 410)
	var count = game.text(
		self, game.t("{0} villages").replace("{0}", str(game.world.land.MAPS.size())), 21, game.MINT
	)
	count.position = Vector2(title.position.x + title.get_minimum_size().x + 30, 55)
	var controls = game.row(self, 10)
	controls.position = Vector2(802, 35)
	for item in [["minus", .75, "Zoom out"], ["plus", 1.33, "Zoom in"], ["aim", 0, "Reset zoom"]]:
		var action = game.button(controls, "", magnify.bind(item[1]), false, 67)
		Hearth.button(action, false, 0, item[0], 31)
		action.tooltip_text = game.t(item[2])
		action.accessibility_name = action.tooltip_text
		action.custom_minimum_size.x = 76
		action.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var back = Hearth.button(game.button(self, "Back", dismiss, false, 70), false, 22, "prev", 26)
	back.position = Vector2(1195, 35)
	back.size = Vector2(198, 70)
	var frame = game.panel(self, 26, 119, 1042, 708, 16)
	frame.get_parent().mouse_filter = MOUSE_FILTER_IGNORE
	add_child(chart)
	chart.position = Vector2(46, 139)
	chart.build(game)
	chart.picked.connect(select)
	chart.arrived.connect(apply)
	var col = game.panel(self, 1074, 119, 339, 708, 21)
	col.add_theme_constant_override("separation", 12)
	var space = Control.new()
	col.add_child(space)
	space.custom_minimum_size.y = 286
	globe.build(space, chart.maps, 282, game.village_id)
	globe.position.x = 7
	space.mouse_default_cursor_shape = CURSOR_POINTING_HAND
	space.gui_input.connect(globe_input)
	list = game.dropdown(col, 57, 19)
	list.fit_to_longest_item = false
	list.get_popup().max_size = Vector2i(0, 480)
	for title_text in chart.names:
		list.add_item(title_text)
	list.item_selected.connect(select)
	var arrows = game.row(col, 10)
	previous = Hearth.button(game.button(arrows, "", step.bind(-1), false, 55), false, 0, "prev", 26)
	following = Hearth.button(game.button(arrows, "", step.bind(1), false, 55), false, 0, "next", 26)
	previous.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	following.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	previous.accessibility_name = game.t("Previous village")
	following.accessibility_name = game.t("Next village")
	detail = game.text(col, "", 18, game.MINT)
	detail.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	route_text = game.text(col, "", 20, game.CREAM, true, true)
	route_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	route_text.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	route_text.size_flags_vertical = Control.SIZE_EXPAND_FILL
	confirm = Hearth.button(game.button(col, "", begin, true, 74), true, 23, "map", 30)
	confirm.name = "ConfirmVillage"
	var hint = game.text(self, "Choose a village on the map or globe", 19, game.CREAM)
	hint.position = Vector2(45, 837)
	select(game.village_id)
	confirm.grab_focus()


func fit_backdrop(shade):
	shade.size = game.get_viewport().get_visible_rect().size
	shade.position = (size - shade.size) * .5


func magnify(factor):
	chart.zoom_at(chart.zoom * factor, chart.size * .5)


func globe_input(event):
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		var id = globe.nearest(event.position - globe.position)
		if id >= 0:
			select(id)


func step(delta):
	select(selected + delta)


func select(index):
	if chart.travel >= 0:
		return
	selected = wrapi(index, 0, chart.maps.size())
	list.select(selected)
	chart.choose(selected)
	globe.focus(selected, game.profile.reduced)
	var plan = chart.maps[selected]
	detail.text = (
		"%02d / %02d    ·    %d × %d" % [selected + 1, chart.maps.size(), plan.width, plan.depth]
	)
	var here = selected == chart.origin
	route_text.text = (
		game.t("Current village")
		if here
		else (
			game.t("From {0}").replace("{0}", chart.names[chart.origin])
			+ "\n"
			+ game.t("{0} km").replace("{0}", str(roundi(chart.route_km)))
		)
	)
	confirm.text = game.t("Use village" if game.world.previewing else ("Visit" if here else "Travel"))
	Hearth.lettering(confirm, 22, false, 203)


func begin():
	if chart.travel >= 0:
		return
	if game.world.previewing or game.profile.reduced or selected == chart.origin:
		apply()
		return
	for control in [confirm, previous, following, list]:
		control.disabled = true
	confirm.text = game.t("Traveling…")
	chart.depart()


func apply():
	game.select_village(selected, picker)
	dismiss()


func dismiss():
	game.world.input_enabled = game.world.touring
	game.atlas = null
	for item in hidden_ui:
		if is_instance_valid(item):
			item.show()
	if is_instance_valid(former_focus):
		former_focus.grab_focus()
	get_parent().remove_child(self)
	queue_free()
