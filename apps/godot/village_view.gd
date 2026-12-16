extends TextureRect

# The HUD stays at display resolution. Render the village independently, including
# on Compatibility/Web where the available 3D scaling modes differ.
const TIERS = ["Low", "Medium", "High", "Ultra  ·  4K"]
const LIMITS = [Vector2i(1280, 720), Vector2i(1920, 1080), Vector2i(2560, 1440), Vector2i(3840, 2160)]
var view = SubViewport.new()
var tier = 1


func attach(game, village, level):
	game.add_child(self)
	game.move_child(self, 0)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	material = ShaderMaterial.new()
	material.shader = preload("res://forest.gdshader")
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	view.own_world_3d = true
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(view)
	texture = view.get_texture()
	get_window().size_changed.connect(resize_view)
	configure(level)
	view.add_child.call_deferred(village)


static func resolution(display, level):
	var limit = LIMITS[level]
	var factor = minf(float(limit.x) / display.x, float(limit.y) / display.y)
	if level < 2:
		factor = minf(factor, .78 if level == 0 else 1.0)
	return Vector2i((Vector2(display) * factor).round()).max(Vector2i(2, 2))


func resize_view():
	var display = get_window().size
	if display.x > 0 and display.y > 0:
		view.size = resolution(display, tier)


func configure(level):
	tier = level
	Engine.max_fps = 30 if level == 0 else 0
	view.msaa_3d = [Viewport.MSAA_DISABLED, Viewport.MSAA_2X, Viewport.MSAA_4X, Viewport.MSAA_4X][tier]
	resize_view()


func render_point(screen_point):
	return (screen_point - global_position) * Vector2(view.size) / size
