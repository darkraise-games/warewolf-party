extends RefCounted

# Small vector drawings are rasterized once per size and reused across HUD redraws.
static var textures = {}
const PATHS = {
	"mic_off": '<path d="M5 4l26 28M13 12V8a5 5 0 0 1 10 0v9M13 16v1a5 5 0 0 0 7 4M8 16a10 10 0 0 0 16 8M28 16l-1 4M18 26v7m-6 0h12"/>',
	"mic": '<rect x="13" y="3" width="10" height="19" rx="5"/><path d="M8 16a10 10 0 0 0 20 0M18 26v7m-6 0h12"/>',
	"expand": '<path d="M5 14V5h9M22 5h9v9M31 22v9h-9M14 31H5v-9M6 6l8 8m16 16-8-8"/>',
	"shrink": '<path d="M14 5v9H5m17-9v9h9M5 22h9v9m8 0v-9h9M5 5l9 9m8 8 9 9"/>',
	"settings": '<path d="M15 3h6l1 4 3 1 4-2 3 5-3 3 1 3 4 2-2 6h-4l-2 2 1 4-6 2-2-4h-3l-3 4-5-3 1-4-2-2H3l-1-6 4-2 1-3-3-3 4-5 4 3 3-1Z"/><circle cx="18" cy="18" r="5.5"/>',
	"moon": '<path d="M18 4A14 14 0 1 0 31 23 13 13 0 0 1 18 4Z"/><path d="M26 4v9m-4-5h8M10 21l3 3"/>',
	"sun":
	'<circle cx="18" cy="18" r="7"/><path d="M18 2v5m0 22v5M2 18h5m22 0h5M7 7l3 3m16 16 3 3M7 29l3-3m16-16 3-3"/>',
	"vote": '<path d="M10 15 21 4l9 9-11 11zM8 18H5L3 30h30l-2-12h-4M12 24h13M16 14l2 2 5-5"/>',
	"cards":
	'<rect x="13" y="7" width="17" height="24" rx="3"/><path d="m10 26-6-2L9 4l13 2m0 8 3 5-3 5-4-5z"/>',
	"role": '<path d="M4 10Q11 9 18 14 25 9 32 10 32 29 22 25L18 21 14 25Q4 28 4 10ZM10 16l3 2m13-2-3 2"/>',
	"exit": '<path d="M17 6H6v24h11M14 18h17m-7-7 7 7-7 7"/>',
	"audio": '<path d="M5 13h6l8-7v24l-8-7H5ZM24 12q6 6 0 12m4-16q10 10 0 20"/>',
	"mute": '<path d="M4 13h6l8-7v24l-8-7H4Zm20 0 9 10m0-10-9 10"/>',
	"flame":
	'<path d="M18 3Q18 12 12 15L9 11C-1 28 16 35 23 31Q34 25 27 13l-3 5Q24 9 18 3ZM18 20q-9 12 0 12 8-2 0-12"/>',
	"book":
	'<path d="M18 10Q11 5 3 7v21q8-2 15 2 7-4 15-2V7q-8-2-15 3v20M8 13l5 1m-5 5 5 1m10-6 5-1m-5 7 5-1"/>',
	"globe":
	'<circle cx="18" cy="18" r="14"/><ellipse cx="18" cy="18" rx="6" ry="14"/><path d="M5 13h26M5 23h26"/>',
	"people":
	'<circle cx="17" cy="11" r="6"/><path d="M5 30q0-10 12-10t12 10zM26 7q8 4 1 10m1 4q5 2 5 7"/>',
	"ghost": '<path d="M6 31V16a12 12 0 0 1 24 0v15l-6-4-6 4-6-4Z M14 14v4m8-4v4"/>',
	"cloak":
	'<path d="M18 3q-11 3-11 15l-4 9q15 9 30 0l-5-9Q28 5 18 3Z" fill="white" stroke="none"/><path d="M18 9Q4 18 18 23Q31 18 18 9Z" fill="#17182b" stroke="none"/>',
	"bell": '<path d="M6 25Q10 21 10 13a8 8 0 0 1 16 0q0 8 4 12ZM15 29q3 5 6 0M18 3v2"/>',
	"map": '<path d="m3 8 10-4 10 4 10-4v23l-10 4-10-4-10 4zM13 4v23M23 8v23"/>',
	"star": '<path d="m18 3 4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7 11-1Z"/>',
	"aim":
	'<circle cx="18" cy="18" r="11"/><circle cx="18" cy="18" r="4"/><path d="M18 2v7m0 18v7M2 18h7m18 0h7"/>',
	"eye": '<path d="M2 18Q18-3 34 18 18 39 2 18Z"/><circle cx="18" cy="18" r="5"/>',
	"minus": '<path d="M5 18h26"/>',
	"orbit": '<path d="M27 13l5 5 2-7M32 18a14 14 0 1 0-4 10"/>',
	"prev": '<path d="M23 6 11 18l12 12"/>',
	"next": '<path d="M13 6 25 18 13 30"/>',
	"plus": '<path d="M18 5v26M5 18h26"/>',
	"join": '<path d="M18 5h12v26H18M3 18h18m-7-7 7 7-7 7"/>',
	"timer": '<circle cx="18" cy="20" r="12"/><path d="M14 3h8m-4 0v5m0 6v6l5 3M27 10l3-3"/>',
	"chat": '<path d="M5 6h26v18H15l-8 6v-6H5ZM11 13h14m-14 5h9"/>'
}


static func icon(key, size = 22):
	var name_key = key + str(size)
	if not textures.has(name_key):
		var img = Image.new()
		var svg = (
			'<svg width="36" height="36" viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'
			+ PATHS[key]
			+ "</svg>"
		)
		img.load_svg_from_string(svg, 2)
		img.resize(size, size, Image.INTERPOLATE_LANCZOS)
		textures[name_key] = ImageTexture.create_from_image(img)
	return textures[name_key]
