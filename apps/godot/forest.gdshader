shader_type canvas_item;
render_mode unshaded;

uniform bool menu_map = false;

void fragment(){
	vec3 scene = texture(TEXTURE, UV).rgb;
	// Cool the outer forest and let lantern light stand out at dusk.
	vec2 p = UV - vec2(0.47, 0.50);
	float edge = smoothstep(0.095, 0.52, dot(p,p));
	vec3 rich = max(vec3(0.0), (scene - vec3(0.36)) * 1.10 + vec3(0.36));
	if (menu_map) {
		vec2 offset = (UV - vec2(0.5)) * vec2(TEXTURE_PIXEL_SIZE.y / TEXTURE_PIXEL_SIZE.x, 1.);
		float shade = smoothstep(0.21, 0.92, length(offset));
		rich = mix(rich, vec3(0.026, 0.08, 0.15), 0.63 * shade);
	}
	COLOR = vec4(rich * mix(vec3(1.0), vec3(0.58,0.72,0.85),edge),1.);
}
