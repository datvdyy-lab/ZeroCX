extends Node3D

const Layout = preload("res://scripts/layout.gd")
const CityBuilder = preload("res://scripts/city_builder.gd")
const SoftVehicle = preload("res://scripts/soft_vehicle.gd")
const FollowCamera = preload("res://scripts/follow_camera.gd")

const SHOT_PATH := "/cursor/stores/bc-fde5d5a6-4777-48df-84d8-1296860625d8/media/2024x-crash.png"
const VIDEO_PATH := "/cursor/stores/bc-fde5d5a6-4777-48df-84d8-1296860625d8/media/2024x-crash.mp4"
const FRAME_DIR := "/tmp/zerocx-frames"

var car
var cam
var hud: Label


func _ready() -> void:
	_build_scene()
	var args := OS.get_cmdline_user_args()
	if _has_arg(args, "--selftest"):
		await _selftest()
	elif _has_arg(args, "--shot"):
		await _shot()


func _build_scene() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.63, 0.74, 0.86)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.78, 0.80, 0.84)
	env.ambient_light_energy = 0.62
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 0.92
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-46.0, -36.0, 0.0)
	sun.light_color = Color(1.0, 0.97, 0.92)
	sun.light_energy = 1.05
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_max_distance = 75.0
	sun.shadow_bias = 0.06
	add_child(sun)

	var city = CityBuilder.new()
	add_child(city)
	city.build()

	car = SoftVehicle.new()
	add_child(car)
	car.setup(city.obstacle_aabbs())
	car.play_origin = Layout.PLAY_SPAWN
	car.play_yaw = Layout.PLAY_YAW
	car.demo_origin = Layout.DEMO_SPAWN
	car.demo_yaw = Layout.DEMO_YAW
	car.demo_speed = Layout.DEMO_SPEED
	car.reset_to(Layout.PLAY_SPAWN, Layout.PLAY_YAW)

	cam = FollowCamera.new()
	add_child(cam)
	cam.vehicle = car

	var layer := CanvasLayer.new()
	add_child(layer)
	var backdrop := ColorRect.new()
	backdrop.color = Color(0.04, 0.05, 0.06, 0.42)
	backdrop.position = Vector2(14, 12)
	backdrop.size = Vector2(320, 108)
	layer.add_child(backdrop)
	hud = Label.new()
	hud.position = Vector2(26, 18)
	hud.add_theme_font_size_override("font_size", 18)
	hud.add_theme_color_override("font_color", Color(0.95, 0.94, 0.90))
	layer.add_child(hud)


func _process(_delta: float) -> void:
	if hud == null or car == null:
		return
	var d: Dictionary = car.damage_report()
	var kmh := int(round(float(car.speed_mps()) * 3.6))
	hud.text = "ZeroCX\n2024X    %d km/h\nWASD drive    R reset    C crash\nbent %d   broken %d   %d fps" % [
		kmh, int(d.bent), int(d.broken), int(Engine.get_frames_per_second())
	]


func _has_arg(args: PackedStringArray, flag: String) -> bool:
	for a in args:
		if a == flag:
			return true
	return false


func _selftest() -> void:
	car.set_physics_process(false)
	cam.set_process(false)
	await get_tree().physics_frame
	car.reset_to(Layout.PLAY_SPAWN, Layout.PLAY_YAW)
	for _i in 36:
		car.simulate(1.0 / 60.0, false)
	var sag: float = car.max_dent()
	var settled: Dictionary = car.damage_report()
	print("SAG %.4f broken=%d plastic=%.3f" % [sag, int(settled.broken), float(settled.max_plastic)])
	car.launch_demo(Layout.DEMO_SPAWN, Layout.DEMO_YAW, Layout.DEMO_SPEED)
	for i in 180:
		car.simulate(1.0 / 60.0, false)
		if i % 30 == 29:
			var mid: Dictionary = car.damage_report()
			print("T %.2f pos=%s plastic=%.3f dent=%.3f broken=%d scrapes=%d speed=%.2f" % [
				(i + 1) / 60.0, str(mid.pos), mid.max_plastic, mid.max_dent_m,
				mid.broken, mid.world_scrapes, mid.speed
			])
	var report: Dictionary = car.damage_report()
	var ok: bool = sag < 0.08 and int(settled.broken) == 0
	ok = ok and float(report.max_plastic) > 0.02
	ok = ok and float(report.max_dent_m) > 0.05 and float(report.max_dent_m) < 1.6
	ok = ok and int(report.broken) > 0 and int(report.broken) < 90
	ok = ok and int(report.world_scrapes) > 0
	ok = ok and float(report.speed) < 5.0
	ok = ok and float(report.pos.z) > 8.0
	print("SELFTEST %s %s sag=%.4f sim_ms=%.2f" % ["PASS" if ok else "FAIL", str(report), sag, car.sim_ms])
	get_tree().quit(0 if ok else 1)


func _shot() -> void:
	car.set_physics_process(false)
	cam.set_process(false)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	DisplayServer.window_set_size(Vector2i(1280, 720))
	await get_tree().process_frame
	await get_tree().physics_frame
	DirAccess.make_dir_recursive_absolute(FRAME_DIR)
	DirAccess.make_dir_recursive_absolute(SHOT_PATH.get_base_dir())
	var clear := DirAccess.open(FRAME_DIR)
	if clear:
		clear.list_dir_begin()
		var fname := clear.get_next()
		while fname != "":
			if not clear.current_is_dir():
				clear.remove(fname)
			fname = clear.get_next()

	car.launch_demo(Layout.DEMO_SPAWN, Layout.DEMO_YAW, Layout.DEMO_SPEED)
	cam.snap()
	var fps := 24
	var frames := fps * 4
	var hero_index := int(2.6 * fps)
	var physics_hz := 60.0
	for f in frames:
		var sim_t := float(f) / float(fps)
		if sim_t < 1.35:
			cam.hero_blend = 0.0
		elif sim_t < 1.9:
			cam.hero_blend = (sim_t - 1.35) / 0.55
		else:
			cam.hero_blend = 1.0
		var budget := 1.0 / float(fps)
		while budget > 1e-4:
			var step := minf(1.0 / physics_hz, budget)
			budget -= step
			car.simulate(step, budget <= 1e-4)
		cam.apply(1.0 / float(fps))
		await get_tree().process_frame
		var img := get_viewport().get_texture().get_image()
		if img.get_width() > 0:
			img.save_png("%s/f%04d.png" % [FRAME_DIR, f])
			if f == hero_index:
				img.save_png(SHOT_PATH)
		if f % 12 == 0:
			var d: Dictionary = car.damage_report()
			print("FRAME %d plastic=%.3f dent=%.3f broken=%d scrapes=%d pos=%s" % [
				f, d.max_plastic, d.max_dent_m, d.broken, d.world_scrapes, str(d.pos)
			])

	var report: Dictionary = car.damage_report()
	print("SHOT_DONE ", report)
	var ff := []
	var code := OS.execute("ffmpeg", [
		"-y", "-framerate", str(fps),
		"-i", FRAME_DIR + "/f%04d.png",
		"-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
		VIDEO_PATH
	], ff, true)
	print("FFMPEG ", code)
	if ff.size() > 0:
		print(ff[0])
	get_tree().quit(0)
