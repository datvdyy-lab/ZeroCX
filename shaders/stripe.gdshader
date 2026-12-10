shader_type spatial;
render_mode cull_disabled;

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float band = fract(wpos.y * 3.2 + wpos.x * 0.18 + wpos.z * 0.18);
	float stripe = step(0.5, band);
	vec3 orange = vec3(0.86, 0.38, 0.10);
	vec3 cream = vec3(0.90, 0.86, 0.78);
	ALBEDO = mix(orange, cream, stripe);
	ROUGHNESS = 0.78;
	METALLIC = 0.0;
}
