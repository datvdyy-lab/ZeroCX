shader_type spatial;

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = wpos.xz * 0.85;
	float line = step(0.90, fract(p.x)) + step(0.90, fract(p.y));
	vec3 tile = vec3(0.55, 0.52, 0.46);
	vec3 mortar = vec3(0.32, 0.30, 0.28);
	ALBEDO = mix(tile, mortar, clamp(line, 0.0, 1.0));
	ROUGHNESS = 0.9;
	METALLIC = 0.0;
}
