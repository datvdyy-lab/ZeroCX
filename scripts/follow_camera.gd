extends Camera3D

var vehicle = null
var hero_blend := 0.0

var _eye := Vector3.ZERO
var _look := Vector3.ZERO
var _ready_cam := false
var _last_origin := Vector3.ZERO


func _ready() -> void:
	current = true
	fov = 52.0
	near = 0.08
	far = 220.0


func _process(delta: float) -> void:
	if vehicle == null:
		return
	apply(delta)


func snap() -> void:
	_ready_cam = false


func apply(delta: float) -> void:
	var origin: Vector3 = vehicle.chassis_position()
	if _ready_cam and origin.distance_to(_last_origin) > 6.0:
		_ready_cam = false
	_last_origin = origin

	var fwd: Vector3 = vehicle.flat_forward()
	var right: Vector3 = vehicle.flat_right()
	var chase_look := origin + Vector3.UP * 1.05
	var chase_eye := origin - fwd * 7.4 + Vector3.UP * 2.85 + right * 0.45
	if hero_blend < 0.45:
		chase_eye = _clip(chase_look, chase_eye)

	var hero_look := origin + fwd * 0.35 + Vector3.UP * 0.72
	var hero_eye := origin + right * 4.8 + fwd * 3.6 + Vector3.UP * 2.35
	var eye: Vector3 = chase_eye.lerp(hero_eye, hero_blend)
	var look: Vector3 = chase_look.lerp(hero_look, hero_blend)

	if not _ready_cam:
		_eye = eye
		_look = look
		_ready_cam = true
	else:
		var k := 1.0 - exp(-5.0 * delta)
		_eye = _eye.lerp(eye, k)
		_look = _look.lerp(look, k)

	global_position = _eye
	if _eye.distance_squared_to(_look) > 0.04:
		look_at(_look, Vector3.UP)


func _clip(from: Vector3, to: Vector3) -> Vector3:
	var world := get_world_3d()
	if world == null:
		return to
	var space := world.direct_space_state
	if space == null:
		return to
	var q := PhysicsRayQueryParameters3D.create(from, to)
	q.collision_mask = 2
	q.collide_with_areas = false
	var hit := space.intersect_ray(q)
	if hit.is_empty():
		return to
	return hit.position + hit.normal * 0.28
