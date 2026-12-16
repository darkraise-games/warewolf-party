shader_type canvas_item;
render_mode unshaded;

// Inverse orthographic projection of the atlas on the visible hemisphere.
uniform vec2 turn = vec2(0.0);
uniform vec2 span;
void fragment() {
	vec2 xy = UV*2.0-1.0;
	float r2 = dot(xy,xy);
	float z = sqrt(max(0.0,1.0-r2));
	float y = cos(turn.y)*xy.y + sin(turn.y)*z;
	float depth = cos(turn.y)*z - sin(turn.y)*xy.y;
	vec2 chart = vec2(atan(xy.x,depth)+turn.x,asin(clamp(y,-1.0,1.0)))/span+0.5;
	vec3 albedo = texture(TEXTURE,clamp(chart,vec2(0.0),vec2(1.0))).rgb;
	float edge = max(abs(chart.x-0.5),abs(chart.y-0.5));
	albedo = mix(albedo,vec3(0.05,0.22,0.34),smoothstep(0.47,0.51,edge));
	float light = dot(vec3(xy,z),normalize(vec3(-0.32,-0.47,0.86)));
	vec3 lit = albedo*(0.56+0.60*light)+vec3(0.12,0.48,0.54)*pow(1.0-z,2.4);
	COLOR = vec4(lit,1.0-smoothstep(0.979,1.0,r2));
}

