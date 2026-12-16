shader_type spatial;
render_mode diffuse_lambert, specular_disabled;

uniform sampler2D field : filter_linear_mipmap, repeat_disable;
uniform sampler2D grain : filter_linear_mipmap, repeat_enable;
uniform vec2 offset;
uniform vec2 padding;
uniform vec2 extent;
uniform bool ocean = false;
uniform vec4 grass : source_color;
uniform vec4 foliage : source_color;
uniform vec4 trail : source_color;
uniform vec4 clearing : source_color;
uniform vec4 water : source_color;
uniform vec4 bank : source_color;

varying vec2 ground;

void vertex() {
	ground = VERTEX.xz;
}

void fragment() {
	vec2 p = ground + offset;
	vec2 outside = max(-p,p-extent);
	float border = max(outside.x,outside.y);
	vec2 uv = (p+padding+0.5)/vec2(textureSize(field,0));
	float broad = texture(grain,p/105.0).r - 0.5;
	float fine = texture(grain,p/21.0).r - 0.5;
	float detail = texture(grain,p/6.5).r - 0.5;
	vec4 local = textureLod(field,uv,0.45);
	vec4 soft = textureLod(field,uv,1.55);
	vec4 district = textureLod(field,uv,3.0);
	float variation = broad*0.34 + fine*0.115 + detail*0.035;
	float far_edge = smoothstep(0.0,30.0,border);
	vec3 turf = mix(grass.rgb,foliage.rgb,clamp(district.b*2.4 + 0.42*far_edge,0.0,0.65));
	turf *= 1.0 + variation - 0.14*far_edge;
	// A soft grassy shoulder and a worn center tie perpendicular lanes together.
	float path = local.r + 0.07*fine + 0.035*detail;
	float coverage = 1.0-smoothstep(0.0,2.0,border);
	float lane = smoothstep(0.65,0.77,path)*coverage;
	vec3 earth = trail.rgb*(0.85 + 0.21*smoothstep(0.66,0.99,path) + variation*0.6);
	vec3 color = mix(turf,trail.rgb,0.25*smoothstep(0.28,0.75,path)*coverage);
	color = mix(color,earth,lane);
	float coast = mix(local.g,soft.g,0.22)+0.15*broad+0.08*fine+0.016*detail;
	float depth = mix(coast,district.g,0.55);
	if (ocean) {
		depth = mix(depth,1.0,smoothstep(-6.0,0.0,border));
	}
	float shore = smoothstep(0.15,0.375,coast+0.075*fine);
	float pool = smoothstep(0.43,0.58,coast);
	vec3 shallows = mix(water.rgb,vec3(0.63,0.96,0.86),0.38);
	vec3 stream = mix(shallows,water.rgb,smoothstep(0.45,0.87,depth));
	stream *= 1.0+0.18*broad+0.065*fine;
	color = mix(color,bank.rgb*(1.0+variation*0.55),shore);
	color = mix(color,stream,pool);
	if (ocean) {
		color = mix(color,stream,smoothstep(0.0,4.0,border));
	}
	// The clearing meets each path at ground level, with a soft tread around it.
	float ring = length(ground/vec2(8.0,7.0)) + 0.025*fine;
	float court = 1.0-smoothstep(0.93,1.04,ring);
	vec3 sand = clearing.rgb*(1.0+variation*0.36-0.085*smoothstep(0.77,0.95,ring));
	color = mix(color,sand,clearing.a*court*(1.0-lane*smoothstep(0.83,1.02,ring)));
	float contact = min(0.42,soft.a*2.3 + district.a*0.60);
	ALBEDO = color*(1.0-contact*coverage);
	ROUGHNESS = 1.0;
}
