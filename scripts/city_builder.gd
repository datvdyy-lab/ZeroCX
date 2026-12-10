extends Node3D

# Low-poly blocks with real volume. Walls, floors, and roofs are 3D boxes.
# Two buildings have a lobby and a second floor (stairs, door, furniture).
# Stories above that are closed shells: exterior walls and a roof, no rooms.

const Layout = preload("res://scripts/layout.gd")

const ASPHALT := Color(0.20, 0.21, 0.22)
const SIDEWALK_C := Color(0.58, 0.56, 0.52)
const DIRT := Color(0.34, 0.40, 0.30)
const WINDOW_C := Color(0.15, 0.20, 0.26)
const MARK := Color(0.86, 0.84, 0.78)

var _aabbs: Array[AABB] = []
var _mats := {}
var _stripe: Material
var _tile: Material
var _glass: Material


func obstacle_aabbs() -> Array[AABB]:
	return _aabbs


func build() -> void:
	_stripe = _shader_mat("res://shaders/stripe.gdshader")
	_tile = _shader_mat("res://shaders/tile.gdshader")
	_glass = _matte(Color(0.62, 0.78, 0.84, 0.28), true)

	_ground()
	_roads()
	_sidewalks()
	_markings()

	# Heights are in stories. Each story is 3 m of real vertical space.
	_enterable(7.0, 7.0, 24.0, 23.0, 5, Color(0.74, 0.63, 0.48), "west")
	_shell(-23.0, 7.0, -7.0, 22.0, 7, Color(0.36, 0.50, 0.54))
	_enterable(7.0, -23.0, 23.0, -7.0, 4, Color(0.62, 0.40, 0.36), "north")
	_shell(-20.0, -20.0, -7.0, -7.0, 3, Color(0.48, 0.52, 0.58))

	_closure()
	_extra_barriers()
	_lamps()
	_parked(Vector3(16.2, 0.7, 1.5), Vector3(4.4, 1.35, 1.7), Color(0.80, 0.76, 0.68))
	_parked(Vector3(-31.2, 1.05, 14.0), Vector3(2.0, 2.05, 4.8), Color(0.28, 0.38, 0.48))


func _ground() -> void:
	_box(Vector3(0, -0.5, 8), Vector3(420, 1, 420), DIRT, 1, false)
	# Collider top is y = 0. The olive mesh sits on that plane.


func _roads() -> void:
	_box(Vector3(0, 0.015, 4), Vector3(8.4, 0.03, 92), ASPHALT, 0, false)
	_box(Vector3(32, 0.015, 4), Vector3(8.4, 0.03, 92), ASPHALT, 0, false)
	_box(Vector3(-32, 0.015, 4), Vector3(8.4, 0.03, 92), ASPHALT, 0, false)
	_box(Vector3(0, 0.02, 0), Vector3(84, 0.03, 8.4), ASPHALT, 0, false)
	_box(Vector3(0, 0.02, 32), Vector3(84, 0.03, 8.4), ASPHALT, 0, false)


func _sidewalks() -> void:
	# Raised curbs are solid slabs, interrupted where cross streets cut through.
	var z_runs: Array[Vector2] = [Vector2(-42, -4.4), Vector2(4.4, 27.6), Vector2(36.4, 48)]
	for seg in z_runs:
		_curb(4.2, 6.9, seg.x, seg.y)
		_curb(-6.9, -4.2, seg.x, seg.y)
	var x_runs: Array[Vector2] = [Vector2(-28, -4.4), Vector2(4.4, 27.6)]
	for seg in x_runs:
		_curb_x(seg.x, seg.y, 4.2, 6.6)
		_curb_x(seg.x, seg.y, -6.6, -4.2)


func _curb(x0: float, x1: float, z0: float, z1: float) -> void:
	_box(Vector3((x0 + x1) * 0.5, 0.045, (z0 + z1) * 0.5), Vector3(x1 - x0, 0.09, z1 - z0), SIDEWALK_C, 1, false)


func _curb_x(x0: float, x1: float, z0: float, z1: float) -> void:
	_curb(x0, x1, z0, z1)


func _markings() -> void:
	var z := -38.0
	while z < 46.0:
		if absf(z) > 6.0 and (z < 5.0 or z > 19.0) and absf(z - 32.0) > 6.0:
			_box(Vector3(0, 0.04, z), Vector3(0.14, 0.01, 1.5), MARK, 0, false)
		z += 4.2
	for i in 8:
		var x := -3.6 + float(i) * 1.05
		_box(Vector3(x, 0.04, 4.55), Vector3(0.45, 0.01, 0.28), MARK, 0, false)
		_box(Vector3(x, 0.04, -4.55), Vector3(0.45, 0.01, 0.28), MARK, 0, false)


func _closure() -> void:
	_box(Layout.SIDE_CENTER, Layout.SIDE_SIZE, Color.WHITE, 2, true, _stripe)
	var x := Layout.END_CENTER.x - Layout.END_SIZE.x * 0.5
	var remain := Layout.END_SIZE.x
	var gap := 0.18
	var piece := (remain - gap * 2.0) / 3.0
	for i in 3:
		var c := Vector3(x + piece * 0.5, Layout.END_CENTER.y, Layout.END_CENTER.z)
		_box(c, Vector3(piece, Layout.END_SIZE.y, Layout.END_SIZE.z), Color.WHITE, 2, true, _stripe)
		x += piece + gap


func _extra_barriers() -> void:
	for z in [9.5, 12.5, 15.5]:
		_box(Vector3(-5.55, 0.42, z), Vector3(0.42, 0.84, 1.7), Color.WHITE, 2, true, _stripe)


func _lamps() -> void:
	for z in [-24.0, -8.0, 10.0, 22.0, 42.0]:
		_lamp(Vector3(5.55, 0.0, z))
		_lamp(Vector3(-5.55, 0.0, z))


func _lamp(at: Vector3) -> void:
	_cylinder(at + Vector3(0, 2.15, 0), 0.07, 4.3, Color(0.22, 0.23, 0.24), 2)
	_box(at + Vector3(0, 4.35, 0), Vector3(0.55, 0.08, 0.28), Color(0.18, 0.18, 0.2), 0, false)
	var head := _box(at + Vector3(0, 4.22, 0.22), Vector3(0.28, 0.1, 0.16), Color(1, 0.95, 0.8), 0, false)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.95, 0.82)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.92, 0.75)
	mat.emission_energy_multiplier = 2.4
	head.material_override = mat
	head.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _parked(center: Vector3, size: Vector3, color: Color) -> void:
	_box(center, size, color, 2, true)
	var cabin_h := size.y * 0.42
	_box(center + Vector3(0, size.y * 0.42, -size.z * 0.06), Vector3(size.x * 0.72, cabin_h, size.z * 0.48), color.darkened(0.12), 0, false)
	var wheel_y := 0.28
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_cylinder(Vector3(center.x + sx * size.x * 0.38, wheel_y, center.z + sz * size.z * 0.32), 0.28, 0.18, Color(0.08, 0.08, 0.08), 0, true)


func _shell(minx: float, minz: float, maxx: float, maxz: float, floors: int, color: Color) -> void:
	var height := float(floors) * 3.0
	var t := 0.32
	# Four vertical wall volumes. The inside is hollow; collision fills the footprint
	# so you cannot drive through a closed block.
	_box(Vector3((minx + maxx) * 0.5, height * 0.5, minz + t * 0.5), Vector3(maxx - minx, height, t), color, 0, true)
	_box(Vector3((minx + maxx) * 0.5, height * 0.5, maxz - t * 0.5), Vector3(maxx - minx, height, t), color, 0, true)
	_box(Vector3(minx + t * 0.5, height * 0.5, (minz + maxz) * 0.5), Vector3(t, height, maxz - minz), color, 0, true)
	_box(Vector3(maxx - t * 0.5, height * 0.5, (minz + maxz) * 0.5), Vector3(t, height, maxz - minz), color, 0, true)
	_box(Vector3((minx + maxx) * 0.5, height + 0.12, (minz + maxz) * 0.5), Vector3(maxx - minx + 0.4, 0.24, maxz - minz + 0.4), color.darkened(0.08), 2, true)
	# One solid collider for the whole volume, matching the visual shell.
	_collider_only(Vector3((minx + maxx) * 0.5, height * 0.5, (minz + maxz) * 0.5), Vector3(maxx - minx, height, maxz - minz))
	_facade_windows(minx, minz, maxx, maxz, floors, -1)
	_belt(minx, minz, maxx, maxz, 3.0, color.darkened(0.18))


func _enterable(minx: float, minz: float, maxx: float, maxz: float, floors: int, color: Color, door_face: String) -> void:
	var t := 0.28
	var interior := color.lightened(0.12)
	# Ground floor and the floor above are built story by story so the door and
	# windows are real openings in the wall volume, not a texture.
	_story_walls(minx, minz, maxx, maxz, 0.0, 3.0, color, door_face, true, t)
	_story_walls(minx, minz, maxx, maxz, 3.0, 6.0, color, door_face, false, t)
	_belt(minx, minz, maxx, maxz, 3.0, color.darkened(0.18))

	if floors > 2:
		var y0 := 6.0
		var y1 := float(floors) * 3.0
		var h := y1 - y0
		var midy := (y0 + y1) * 0.5
		_box(Vector3((minx + maxx) * 0.5, midy, minz + t * 0.5), Vector3(maxx - minx, h, t), color, 2, true)
		_box(Vector3((minx + maxx) * 0.5, midy, maxz - t * 0.5), Vector3(maxx - minx, h, t), color, 2, true)
		_box(Vector3(minx + t * 0.5, midy, (minz + maxz) * 0.5), Vector3(t, h, maxz - minz), color, 2, true)
		_box(Vector3(maxx - t * 0.5, midy, (minz + maxz) * 0.5), Vector3(t, h, maxz - minz), color, 2, true)
		_facade_windows(minx, minz, maxx, maxz, floors, 2)

	var top := float(floors) * 3.0
	_box(Vector3((minx + maxx) * 0.5, top + 0.1, (minz + maxz) * 0.5), Vector3(maxx - minx + 0.35, 0.2, maxz - minz + 0.35), color.darkened(0.08), 2, true)

	_floor_slab(minx, minz, maxx, maxz, 0.04, _tile)
	_room(minx, minz, maxx, maxz, 0.0, interior, door_face, true)
	_floor_with_hole(minx, minz, maxx, maxz, 3.0, door_face)
	_room(minx, minz, maxx, maxz, 3.0, interior, door_face, false)
	_box(Vector3((minx + maxx) * 0.5, 5.92, (minz + maxz) * 0.5), Vector3(maxx - minx - 0.7, 0.12, maxz - minz - 0.7), interior.darkened(0.05), 0, false)

	var light_pos := Vector3((minx + maxx) * 0.5, 2.55, (minz + maxz) * 0.5)
	_omni(light_pos, Color(1.0, 0.93, 0.82), 1.1, 14.0)
	_omni(light_pos + Vector3(0, 3.0, 0), Color(1.0, 0.93, 0.82), 0.8, 12.0)
	_emissive_box(light_pos + Vector3(0, 0.35, 0), Vector3(1.2, 0.06, 0.4), Color(1, 0.95, 0.85))


func _story_walls(minx: float, minz: float, maxx: float, maxz: float, y0: float, y1: float, color: Color, door_face: String, with_door: bool, t: float) -> void:
	var midz := (minz + maxz) * 0.5
	var midx := (minx + maxx) * 0.5
	if door_face == "west":
		_wall_along_z(minx + t * 0.5, minz, maxz, y0, y1, t, color, with_door, true)
		_solid_wall_z(maxx - t * 0.5, minz, maxz, y0, y1, t, color)
		_solid_wall_x(midx, minz + t * 0.5, minx, maxx, y0, y1, t, color)
		_solid_wall_x(midx, maxz - t * 0.5, minx, maxx, y0, y1, t, color)
		_window_glass_west(minx, midz, y0)
	else:
		_solid_wall_z(minx + t * 0.5, minz, maxz, y0, y1, t, color)
		_solid_wall_z(maxx - t * 0.5, minz, maxz, y0, y1, t, color)
		_solid_wall_x(midx, minz + t * 0.5, minx, maxx, y0, y1, t, color)
		_wall_along_x(maxz - t * 0.5, minx, maxx, y0, y1, t, color, with_door)
		_window_glass_north(maxz, midx, y0)


func _solid_wall_z(x: float, z0: float, z1: float, y0: float, y1: float, t: float, color: Color) -> void:
	_box(Vector3(x, (y0 + y1) * 0.5, (z0 + z1) * 0.5), Vector3(t, y1 - y0, z1 - z0), color, 2, true)


func _solid_wall_x(z_center_unused: float, z: float, x0: float, x1: float, y0: float, y1: float, t: float, color: Color) -> void:
	_box(Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, z), Vector3(x1 - x0, y1 - y0, t), color, 2, true)


func _wall_along_z(x: float, z0: float, z1: float, y0: float, y1: float, t: float, color: Color, with_door: bool, _west: bool) -> void:
	var door_c := (z0 + z1) * 0.5
	var door0 := door_c - 1.7
	var door1 := door_c + 1.7
	var win0 := door1 + 0.45
	var win1 := minf(win0 + 3.4, z1 - 0.8)
	# Left of the opening, right of the window, pier, sill, headers.
	_box(Vector3(x, (y0 + y1) * 0.5, (z0 + door0) * 0.5), Vector3(t, y1 - y0, door0 - z0), color, 2, true)
	if with_door:
		_box(Vector3(x, y0 + 2.78, (door0 + door1) * 0.5), Vector3(t, (y1 - y0) - 2.55, door1 - door0), color, 2, true)
		_add_door(Vector3(x - 0.04, y0 + 1.25, door0 + 0.08), PI * 0.78)
	else:
		_box(Vector3(x, (y0 + y1) * 0.5, (door0 + door1) * 0.5), Vector3(t, y1 - y0, door1 - door0), color, 2, true)
	if win1 > win0 + 0.8:
		_box(Vector3(x, (y0 + y1) * 0.5, (door1 + win0) * 0.5), Vector3(t, y1 - y0, win0 - door1), color, 2, true)
		_box(Vector3(x, y0 + 0.45, (win0 + win1) * 0.5), Vector3(t, 0.9, win1 - win0), color, 2, true)
		_box(Vector3(x, y0 + 2.65, (win0 + win1) * 0.5), Vector3(t, (y1 - y0) - 2.3, win1 - win0), color, 2, true)
		_box(Vector3(x, (y0 + y1) * 0.5, (win1 + z1) * 0.5), Vector3(t, y1 - y0, z1 - win1), color, 2, true)
		_pane(Vector3(x - 0.02, y0 + 1.55, (win0 + win1) * 0.5), Vector3(0.04, 1.25, win1 - win0 - 0.1))
	else:
		_box(Vector3(x, (y0 + y1) * 0.5, (door1 + z1) * 0.5), Vector3(t, y1 - y0, z1 - door1), color, 2, true)


func _wall_along_x(z: float, x0: float, x1: float, y0: float, y1: float, t: float, color: Color, with_door: bool) -> void:
	var door_c := (x0 + x1) * 0.5
	var door0 := door_c - 1.7
	var door1 := door_c + 1.7
	var win0 := door0 - 3.8
	var win1 := door0 - 0.45
	_box(Vector3((door1 + x1) * 0.5, (y0 + y1) * 0.5, z), Vector3(x1 - door1, y1 - y0, t), color, 2, true)
	if with_door:
		_box(Vector3((door0 + door1) * 0.5, y0 + 2.78, z), Vector3(door1 - door0, (y1 - y0) - 2.55, t), color, 2, true)
		_add_door(Vector3(door1 - 0.08, y0 + 1.25, z + 0.04), -0.55)
	else:
		_box(Vector3((door0 + door1) * 0.5, (y0 + y1) * 0.5, z), Vector3(door1 - door0, y1 - y0, t), color, 2, true)
	if win0 > x0 + 0.6:
		_box(Vector3((x0 + win0) * 0.5, (y0 + y1) * 0.5, z), Vector3(win0 - x0, y1 - y0, t), color, 2, true)
		_box(Vector3((win1 + door0) * 0.5, (y0 + y1) * 0.5, z), Vector3(door0 - win1, y1 - y0, t), color, 2, true)
		_box(Vector3((win0 + win1) * 0.5, y0 + 0.45, z), Vector3(win1 - win0, 0.9, t), color, 2, true)
		_box(Vector3((win0 + win1) * 0.5, y0 + 2.65, z), Vector3(win1 - win0, (y1 - y0) - 2.3, t), color, 2, true)
		_pane(Vector3((win0 + win1) * 0.5, y0 + 1.55, z + 0.02), Vector3(win1 - win0 - 0.1, 1.25, 0.04))
	else:
		_box(Vector3((x0 + door0) * 0.5, (y0 + y1) * 0.5, z), Vector3(door0 - x0, y1 - y0, t), color, 2, true)


func _window_glass_west(_x: float, _midz: float, _y0: float) -> void:
	pass


func _window_glass_north(_z: float, _midx: float, _y0: float) -> void:
	pass


func _pane(center: Vector3, size: Vector3) -> void:
	var mi := _box(center, size, Color.WHITE, 0, false, _glass)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _add_door(hinge: Vector3, yaw: float) -> void:
	var pivot := Node3D.new()
	pivot.position = hinge
	pivot.rotation.y = yaw
	add_child(pivot)
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(1.2, 2.45, 0.06)
	mi.mesh = mesh
	mi.position = Vector3(0.6, 0.0, 0.0)
	mi.material_override = _matte(Color(0.27, 0.29, 0.32))
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pivot.add_child(mi)


func _room(minx: float, minz: float, maxx: float, maxz: float, y0: float, color: Color, door_face: String, lobby: bool) -> void:
	var cx := (minx + maxx) * 0.5
	var cz := (minz + maxz) * 0.5
	if lobby:
		_box(Vector3(minx + 4.2, y0 + 0.45, cz - 0.4), Vector3(1.8, 0.9, 0.7), color.darkened(0.2), 2, true)
		_cylinder(Vector3(cx, y0 + 1.4, cz - 2.2), 0.28, 2.8, color.darkened(0.15), 2)
		_stairs(maxx - 4.6, cz + 0.2, y0, 1)
	else:
		_box(Vector3(minx + 3.5, y0 + 1.35, minz + 3.2), Vector3(0.16, 2.5, 5.5), color.darkened(0.1), 2, true)
		_box(Vector3(cx + 1.0, y0 + 0.42, cz), Vector3(1.4, 0.45, 0.55), color.darkened(0.22), 2, true)


func _stairs(x: float, z: float, y0: float, dir: float) -> void:
	for i in 12:
		var rise := 0.25
		var run := 0.32
		var c := Vector3(x, y0 + rise * 0.5 + float(i) * rise, z + dir * (float(i) * run))
		_box(c, Vector3(1.35, rise, run), Color(0.55, 0.53, 0.50), 2, true)
	_box(Vector3(x - 0.75, y0 + 1.5, z + dir * 1.8), Vector3(0.08, 1.0, 3.4), Color(0.35, 0.36, 0.38), 0, false)


func _floor_slab(minx: float, minz: float, maxx: float, maxz: float, y: float, mat: Material) -> void:
	_box(Vector3((minx + maxx) * 0.5, y, (minz + maxz) * 0.5), Vector3(maxx - minx - 0.8, 0.06, maxz - minz - 0.8), Color.WHITE, 0, false, mat)


func _floor_with_hole(minx: float, minz: float, maxx: float, maxz: float, y: float, _door_face: String) -> void:
	# Slab in four pieces so the stairwell stays open.
	var hx0 := maxx - 6.2
	var hx1 := maxx - 3.2
	var hz0 := (minz + maxz) * 0.5 - 0.4
	var hz1 := hz0 + 4.2
	_slab_except(minx + 0.5, minz + 0.5, maxx - 0.5, maxz - 0.5, hx0, hz0, hx1, hz1, y)


func _slab_except(x0: float, z0: float, x1: float, z1: float, hx0: float, hz0: float, hx1: float, hz1: float, y: float) -> void:
	var mat := _matte(Color(0.52, 0.50, 0.46))
	_box(Vector3((x0 + x1) * 0.5, y, (z0 + hz0) * 0.5), Vector3(x1 - x0, 0.16, hz0 - z0), Color.WHITE, 2, true, mat)
	_box(Vector3((x0 + x1) * 0.5, y, (hz1 + z1) * 0.5), Vector3(x1 - x0, 0.16, z1 - hz1), Color.WHITE, 2, true, mat)
	_box(Vector3((x0 + hx0) * 0.5, y, (hz0 + hz1) * 0.5), Vector3(hx0 - x0, 0.16, hz1 - hz0), Color.WHITE, 2, true, mat)
	_box(Vector3((hx1 + x1) * 0.5, y, (hz0 + hz1) * 0.5), Vector3(x1 - hx1, 0.16, hz1 - hz0), Color.WHITE, 2, true, mat)


func _facade_windows(minx: float, minz: float, maxx: float, maxz: float, floors: int, start_floor: int) -> void:
	var first := 0 if start_floor < 0 else start_floor
	for f in range(first, floors):
		var y := float(f) * 3.0 + 1.55
		_window_row(minx - 0.06, minz + 1.2, maxz - 1.2, y, Vector3(-1, 0, 0))
		_window_row_x(maxx + 0.06, minz + 1.2, maxz - 1.2, y, true)
		_window_row_z(minz - 0.06, minx + 1.2, maxx - 1.2, y, false)
		_window_row_z(maxz + 0.06, minx + 1.2, maxx - 1.2, y, true)


func _window_row(x: float, z0: float, z1: float, y: float, _out: Vector3) -> void:
	var span := z1 - z0
	var count := int(max(2, span / 3.4))
	for i in count:
		var z := z0 + span * (float(i) + 0.5) / float(count)
		_window_box(Vector3(x, y, z), Vector3(0.08, 1.35, 1.15))


func _window_row_x(x: float, z0: float, z1: float, y: float, _positive: bool) -> void:
	_window_row(x, z0, z1, y, Vector3.RIGHT)


func _window_row_z(z: float, x0: float, x1: float, y: float, _positive: bool) -> void:
	var span := x1 - x0
	var count := int(max(2, span / 3.4))
	for i in count:
		var x := x0 + span * (float(i) + 0.5) / float(count)
		_window_box(Vector3(x, y, z), Vector3(1.15, 1.35, 0.08))


func _window_box(center: Vector3, size: Vector3) -> void:
	var mi := _box(center, size, WINDOW_C, 0, false)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _belt(minx: float, minz: float, maxx: float, maxz: float, y: float, color: Color) -> void:
	_box(Vector3((minx + maxx) * 0.5, y, (minz + maxz) * 0.5), Vector3(maxx - minx + 0.12, 0.18, maxz - minz + 0.12), color, 0, false)


func _omni(at: Vector3, color: Color, energy: float, rng: float) -> void:
	var light := OmniLight3D.new()
	light.position = at
	light.light_color = color
	light.light_energy = energy
	light.omni_range = rng
	light.shadow_enabled = false
	add_child(light)


func _emissive_box(center: Vector3, size: Vector3, color: Color) -> void:
	var mi := _box(center, size, color, 0, false)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.emission_enabled = true
	mat.emission = color
	mat.emission_energy_multiplier = 2.0
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _collider_only(center: Vector3, size: Vector3) -> void:
	var body := StaticBody3D.new()
	body.position = center
	body.collision_layer = 2
	body.collision_mask = 0
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	shape.shape = box
	body.add_child(shape)
	add_child(body)
	_aabbs.append(AABB(center - size * 0.5, size))


func _box(center: Vector3, size: Vector3, color: Color, layer: int, shadow: bool, mat: Material = null) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.position = center
	mi.material_override = mat if mat != null else _matte(color)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	if layer > 0:
		var body := StaticBody3D.new()
		body.position = center
		body.collision_layer = layer
		body.collision_mask = 0
		var shape := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = size
		shape.shape = box
		body.add_child(shape)
		add_child(body)
		if layer == 2:
			_aabbs.append(AABB(center - size * 0.5, size))
	return mi


func _cylinder(center: Vector3, radius: float, height: float, color: Color, layer: int, axle_x: bool = false) -> void:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mi.mesh = mesh
	mi.position = center
	if axle_x:
		mi.rotation.z = PI * 0.5
	mi.material_override = _matte(color)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	if layer > 0:
		var body := StaticBody3D.new()
		body.position = center
		body.collision_layer = layer
		body.collision_mask = 0
		var shape := CollisionShape3D.new()
		var cyl := CylinderShape3D.new()
		cyl.radius = radius
		cyl.height = height
		shape.shape = cyl
		if axle_x:
			shape.rotation.z = PI * 0.5
		body.add_child(shape)
		add_child(body)
		if layer == 2:
			var reach := Vector3(height * 0.5 if axle_x else radius, height * 0.5, radius if axle_x else height * 0.5)
			_aabbs.append(AABB(center - reach, reach * 2.0))


func _matte(color: Color, transparent: bool = false) -> StandardMaterial3D:
	var key := "%s:%s" % [color, transparent]
	if _mats.has(key):
		return _mats[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = 0.9
	mat.metallic = 0.0
	if transparent:
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_mats[key] = mat
	return mat


func _shader_mat(path: String) -> Material:
	var shader := load(path) as Shader
	if shader == null:
		return _matte(Color(0.8, 0.4, 0.1))
	var mat := ShaderMaterial.new()
	mat.shader = shader
	return mat
