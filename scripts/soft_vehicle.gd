extends Node3D

# Node-and-beam soft body for one pickup.
# Nodes carry mass. Beams are XPBD distance constraints with stiffness,
# damping, plastic yield (rest length changes and stays changed), and break.
# Panel vertices are the nodes, so a hit bends, scrapes, and can tear a panel off.

const DISPLAY_NAME := "2024X"
const SUBSTEPS := 4
const ITERATIONS := 3
const GRAVITY := Vector3(0, -9.81, 0)
const WHEEL_R := 0.36
const SUSP_REST := 0.44
const SUSP_TRAVEL := 0.16
const MAX_STEER := 0.52
const MAX_SPEED := 24.0
const DRIVE_FORCE := 2000.0
const BRAKE_FORCE := 4600.0
const REV_FORCE := 1500.0
const MASS_PANEL := 2.6
const MASS_NOSE := 2.1
const MASS_GLASS := 1.2
const MASS_RAIL := 76.0
const MASS_HP := 62.0

const BODY := Color(0.67, 0.65, 0.61)
const CLAD := Color(0.15, 0.16, 0.17)
const BED := Color(0.25, 0.26, 0.27)
const GLASS_C := Color(0.58, 0.75, 0.82, 0.40)
const SCRAPE_C := Color(0.23, 0.19, 0.16)
const GLASS_SCRAPE := Color(0.86, 0.89, 0.90, 0.72)

const BEAM := {
	# stiffness, damping, yield, break, plastic rate
	"chassis": [1400000.0, 0.65, 0.10, 0.50, 0.3],
	"panel": [220000.0, 0.22, 0.02, 0.90, 0.8],
	"nose": [140000.0, 0.16, 0.012, 0.14, 0.9],
	"weld": [260000.0, 0.28, 0.04, 0.12, 0.7],
	"glass": [90000.0, 0.1, 0.01, 0.04, 0.4],
}

var play_origin := Vector3.ZERO
var play_yaw := 0.0
var demo_origin := Vector3.ZERO
var demo_yaw := 0.0
var demo_speed := 15.0

var pos := PackedVector3Array()
var prev := PackedVector3Array()
var vel := PackedVector3Array()
var inv_mass := PackedFloat32Array()
var scrape := PackedFloat32Array()
var is_chassis := PackedByteArray()
var contact_flag := PackedByteArray()
var ground_flag := PackedByteArray()
var contact_n := PackedVector3Array()
var last_scrape := PackedVector3Array()
var local_pos := PackedVector3Array()
var initial_local := PackedVector3Array()

var ba := PackedInt32Array()
var bb := PackedInt32Array()
var brest := PackedFloat32Array()
var borig := PackedFloat32Array()
var bstiff := PackedFloat32Array()
var bdamp := PackedFloat32Array()
var byield := PackedFloat32Array()
var bbreak := PackedFloat32Array()
var bplastic := PackedFloat32Array()
var bbroken := PackedByteArray()
var bkind := PackedByteArray()
var blambda := PackedFloat32Array()
var beam_of := {}

var panels: Array = []
var wheels: Array = []
var lamps: Array = []
var brake_lamps: Array = []
var badges: Array = []
var chassis_ids := PackedInt32Array()
var chassis_mass := 0.0
var total_mass := 0.0
var spring_k := 80000.0
var spring_d := 6000.0
var hp_fl := 0
var hp_fr := 0
var hp_rl := 0
var hp_rr := 0

var throttle := 0.0
var brake := 0.0
var steer_target := 0.0
var steer_angle := 0.0
var demo := false
var demo_time := 0.0
var sim_ms := 0.0
var obstacle_aabbs: Array = []
var _active: Array = []

var _ray: PhysicsRayQueryParameters3D
var _shape_q: PhysicsShapeQueryParameters3D
var _scrape_mi: MeshInstance3D
var _scrape_pts := PackedVector3Array()
var _scrape_tan := PackedVector3Array()
var _scrape_nrm := PackedVector3Array()
var _scrape_dirty := false
var _cabin: Node3D
var _body_mat: StandardMaterial3D
var _clad_mat: StandardMaterial3D
var _bed_mat: StandardMaterial3D
var _glass_mat: StandardMaterial3D
var _recovering := false
var _wall_normal := Vector3.ZERO
var _wall_hits := 0


func setup(aabbs: Array) -> void:
	obstacle_aabbs = aabbs
	_ray = PhysicsRayQueryParameters3D.new()
	_ray.collide_with_areas = false
	_ray.collision_mask = 1
	var sphere := SphereShape3D.new()
	sphere.radius = 0.08
	_shape_q = PhysicsShapeQueryParameters3D.new()
	_shape_q.shape = sphere
	_shape_q.collision_mask = 2
	_shape_q.collide_with_areas = false
	_shape_q.margin = 0.0
	_make_materials()
	_build_chassis()
	_build_body()
	_build_glass()
	_build_wheels()
	_build_lamps()
	_build_badges()
	_build_cabin()
	_finish_mass()
	local_pos = pos.duplicate()
	_capture_locals()
	print("ZeroCX 2024X nodes=%d beams=%d mass=%.0f" % [pos.size(), ba.size(), total_mass])


func reset_to(origin: Vector3, yaw: float) -> void:
	_apply_pose(origin, yaw)
	demo = false
	demo_time = 0.0


func launch_demo(origin: Vector3, yaw: float, speed: float) -> void:
	_apply_pose(origin, yaw)
	demo = true
	demo_time = 0.0
	var v := Basis(Vector3.UP, yaw) * Vector3(0, 0, speed)
	for i in vel.size():
		vel[i] = v


func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	if event.keycode == KEY_R:
		reset_to(play_origin, play_yaw)
	elif event.keycode == KEY_C:
		launch_demo(demo_origin, demo_yaw, demo_speed)


func _physics_process(delta: float) -> void:
	simulate(clampf(delta, 0.001, 0.033), true)


func simulate(dt: float, visuals: bool = true) -> void:
	if _recovering or pos.is_empty():
		return
	var t0 := Time.get_ticks_usec()
	dt = clampf(dt, 0.001, 0.05)
	if demo:
		demo_time += dt
	_read_controls(dt)
	var space := get_world_3d().direct_space_state if get_world_3d() else null
	if space != null:
		_suspension(space, dt)
	_refresh_active()
	var h := dt / float(SUBSTEPS)
	for _s in SUBSTEPS:
		_substep(space, h)
	if not _finite():
		_recovering = true
		push_warning("2024X soft body became non-finite; resetting")
		reset_to(play_origin, play_yaw)
		_recovering = false
		return
	if visuals:
		_update_visuals()
	sim_ms = float(Time.get_ticks_usec() - t0) / 1000.0


func speed_mps() -> float:
	var v := _chassis_vel()
	v.y = 0.0
	return v.length()


func chassis_position() -> Vector3:
	return (pos[hp_fl] + pos[hp_fr] + pos[hp_rl] + pos[hp_rr]) * 0.25


func flat_forward() -> Vector3:
	var f := chassis_basis().z
	f.y = 0.0
	return f.normalized() if f.length_squared() > 1e-6 else Vector3.FORWARD


func flat_right() -> Vector3:
	var r := chassis_basis().x
	r.y = 0.0
	return r.normalized() if r.length_squared() > 1e-6 else Vector3.RIGHT


func max_dent() -> float:
	return _max_dent()


func damage_report() -> Dictionary:
	var broken := 0
	var bent := 0
	var max_p := 0.0
	for i in borig.size():
		if bbroken[i] != 0:
			broken += 1
		var pstrain := absf(brest[i] - borig[i]) / maxf(borig[i], 0.001)
		if pstrain > 0.01:
			bent += 1
		if pstrain > max_p:
			max_p = pstrain
	var sc := 0.0
	for s in scrape:
		sc += s
	return {
		"broken": broken,
		"bent": bent,
		"max_plastic": max_p,
		"max_dent_m": _max_dent(),
		"scrape_sum": sc,
		"world_scrapes": _scrape_pts.size(),
		"speed": speed_mps(),
		"pos": chassis_position(),
		"nodes": pos.size(),
		"beams": ba.size(),
	}


func chassis_basis() -> Basis:
	var f := (pos[hp_fl] + pos[hp_fr]) * 0.5 - (pos[hp_rl] + pos[hp_rr]) * 0.5
	f.y = 0.0
	f = f.normalized() if f.length_squared() > 1e-6 else Vector3.FORWARD
	var r := (pos[hp_fr] + pos[hp_rr]) * 0.5 - (pos[hp_fl] + pos[hp_rl]) * 0.5
	r.y = 0.0
	r = r - f * r.dot(f)
	r = r.normalized() if r.length_squared() > 1e-6 else Vector3.RIGHT
	var u := f.cross(r)
	u = u.normalized() if u.length_squared() > 1e-6 else Vector3.UP
	var b := Basis()
	b.x = r
	b.y = u
	b.z = f
	return b


func _read_controls(dt: float) -> void:
	if demo:
		# Keep driving into the closure, then coast. Brake-at-rest is reverse.
		if demo_time < 1.7:
			throttle = 1.0
			brake = 0.0
		else:
			throttle = 0.0
			brake = 0.0
		steer_target = 0.0
	else:
		throttle = 0.0
		brake = 0.0
		var s := 0.0
		if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
			throttle = 1.0
		if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
			brake = 1.0
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
			s -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
			s += 1.0
		steer_target = -s * MAX_STEER
	steer_angle = lerpf(steer_angle, steer_target, clampf(9.0 * dt, 0.0, 1.0))


func _suspension(space: PhysicsDirectSpaceState3D, dt: float) -> void:
	var basis := chassis_basis()
	var fwd := basis.z
	fwd.y = 0.0
	fwd = fwd.normalized() if fwd.length_squared() > 1e-6 else Vector3.FORWARD
	var right := basis.x
	right.y = 0.0
	right = right.normalized() if right.length_squared() > 1e-6 else Vector3.RIGHT
	var steer_now := steer_angle * clampf(1.0 - speed_mps() / 34.0, 0.32, 1.0)
	for w in wheels:
		var hp: int = w.hp
		var origin: Vector3 = pos[hp]
		_ray.from = origin
		_ray.to = origin + Vector3.DOWN * (SUSP_REST + SUSP_TRAVEL + WHEEL_R)
		_ray.collision_mask = 1
		var hit := space.intersect_ray(_ray)
		var sa: float = steer_now if w.steer else 0.0
		var wheel_fwd := fwd.rotated(Vector3.UP, sa)
		var wheel_right := right.rotated(Vector3.UP, sa)
		w.steer_visual = sa
		if hit.is_empty():
			w.grounded = false
			w.center = origin + Vector3.DOWN * SUSP_REST
			w.long_speed = _chassis_vel().dot(wheel_fwd)
			continue
		w.grounded = true
		var n: Vector3 = hit.normal
		var dist := origin.distance_to(hit.position)
		var comp := clampf(SUSP_REST - (dist - WHEEL_R), -0.02, SUSP_TRAVEL)
		var rate := (comp - float(w.prev_comp)) / dt
		w.prev_comp = comp
		var force := 0.0
		if comp > 0.0:
			force = maxf(comp * spring_k + rate * spring_d, 0.0)
		w.center = hit.position + n * WHEEL_R
		var cv := _chassis_vel()
		var vlong := cv.dot(wheel_fwd)
		var vlat := cv.dot(wheel_right)
		w.long_speed = vlong
		var max_f := 1.2 * maxf(force, 400.0)
		var drive := 0.0
		if throttle > 0.0 and vlong < MAX_SPEED:
			drive += throttle * DRIVE_FORCE
		if brake > 0.0 and throttle <= 0.0 and vlong < 0.8:
			drive -= REV_FORCE * brake
		elif brake > 0.0:
			drive -= signf(vlong) * BRAKE_FORCE * brake
		drive -= signf(vlong) * minf(absf(vlong) * 70.0, 480.0)
		drive = clampf(drive, -max_f, max_f)
		var lat := clampf(-vlat * (chassis_mass * 0.25) / 0.2, -max_f, max_f)
		_apply_chassis_force(n * force + wheel_fwd * drive + wheel_right * lat, origin, dt)


func _apply_chassis_force(f: Vector3, at: Vector3, dt: float) -> void:
	if chassis_mass <= 1.0:
		return
	var c := chassis_position()
	var rel := at - c
	var torque := rel.cross(f)
	var b := chassis_basis()
	var tlocal := b.inverse() * torque
	var inertia := Vector3(chassis_mass * 1.25, chassis_mass * 2.05, chassis_mass * 0.7)
	var om := b * Vector3(tlocal.x / inertia.x, tlocal.y / inertia.y, tlocal.z / inertia.z) * dt
	var lin := f * dt / chassis_mass
	for id in chassis_ids:
		vel[id] += lin + om.cross(pos[id] - c)


func _substep(space, h: float) -> void:
	contact_flag.fill(0)
	ground_flag.fill(0)
	_wall_normal = Vector3.ZERO
	_wall_hits = 0
	var ncount := pos.size()
	for i in ncount:
		vel[i] += GRAVITY * h
		if vel[i].length() > 40.0:
			vel[i] = vel[i].normalized() * 40.0
		prev[i] = pos[i]
		pos[i] += vel[i] * h
		if pos[i].y < 0.08:
			pos[i].y = 0.08
			ground_flag[i] = 1
	if space != null and not _active.is_empty():
		_collide(space, false)
	# Yield updates the rest length before the elastic solve, so a crush stays bent
	# instead of springing back. Gravity sag in one substep stays under the yield.
	_plasticize()
	blambda.fill(0.0)
	for _it in 4:
		_solve_chassis(h)
	for _it in ITERATIONS:
		_solve_beams(h)
	if space != null and not _active.is_empty():
		_collide(space, true)
	for i in ncount:
		vel[i] = (pos[i] - prev[i]) / h
		if ground_flag[i] != 0:
			if vel[i].y < 0.0:
				vel[i].y = 0.0
			vel[i].x *= 0.9
			vel[i].z *= 0.9
		if contact_flag[i] != 0:
			var nrm: Vector3 = contact_n[i]
			var vn := vel[i].dot(nrm)
			if vn < 0.0:
				vel[i] -= nrm * vn
			var vt := vel[i] - nrm * vel[i].dot(nrm)
			vel[i] -= vt * 0.22
	# The skin hits first. Cancel the frame's speed into the wall so it
	# crushes the panels instead of driving through them.
	if _wall_hits > 0:
		var wn := _wall_normal / float(_wall_hits)
		if wn.length_squared() > 1e-8:
			wn = wn.normalized()
			var approach := 0.0
			for id in chassis_ids:
				approach += vel[id].dot(wn)
			approach /= float(maxi(chassis_ids.size(), 1))
			if approach < 0.0:
				for id in chassis_ids:
					vel[id] -= wn * approach * 0.92
	_damp_beams()


func _refresh_active() -> void:
	_active.clear()
	var c := chassis_position()
	for a in obstacle_aabbs:
		var ap: Vector3 = a.position
		var ae: Vector3 = a.position + a.size
		if ae.x < c.x - 4.5 or ap.x > c.x + 4.5:
			continue
		if ae.y < c.y - 2.0 or ap.y > c.y + 3.2:
			continue
		if ae.z < c.z - 5.5 or ap.z > c.z + 5.5:
			continue
		_active.append(a)


func _solve_chassis(h: float) -> void:
	var h2 := h * h
	for i in ba.size():
		if bkind[i] != 0 or bbroken[i] != 0:
			continue
		_solve_one(i, h2)


func _solve_beams(h: float) -> void:
	var h2 := h * h
	for i in ba.size():
		if bbroken[i] != 0:
			continue
		_solve_one(i, h2)


func _solve_one(i: int, h2: float) -> void:
	var ia := ba[i]
	var ib := bb[i]
	var pa := pos[ia]
	var pb := pos[ib]
	var delta := pb - pa
	var dist := delta.length()
	if dist < 1e-5:
		return
	var n := delta / dist
	var c := dist - brest[i]
	var inv := inv_mass[ia] + inv_mass[ib]
	var alpha := (1.0 / bstiff[i]) / h2
	var dl := (-c - alpha * blambda[i]) / (inv + alpha)
	blambda[i] += dl
	pos[ia] = pa - n * (inv_mass[ia] * dl)
	pos[ib] = pb + n * (inv_mass[ib] * dl)


func _plasticize() -> void:
	for i in ba.size():
		if bbroken[i] != 0:
			continue
		var dist := pos[ba[i]].distance_to(pos[bb[i]])
		var rest := brest[i]
		var orig := borig[i]
		if rest < 1e-4 or orig < 1e-4:
			continue
		var strain := (dist - rest) / rest
		var yld := byield[i]
		# Chassis stays elastic. Skin yields only where a node is against a wall,
		# so gravity cannot creep the body apart while it sits or drives.
		var kind := bkind[i]
		if kind == 0:
			continue
		var hit := contact_flag[ba[i]] != 0 or contact_flag[bb[i]] != 0
		if not hit:
			continue
		if absf(strain) > yld:
			var s := signf(strain)
			var target := dist / (1.0 + s * yld)
			var stepped := lerpf(rest, target, bplastic[i])
			var cap := orig * 0.08
			stepped = clampf(stepped, rest - cap, rest + cap)
			var keep := 0.18
			if kind == 2:
				keep = 0.24
			elif kind == 3:
				keep = 0.16
			elif kind == 4:
				keep = 0.07
			brest[i] = clampf(stepped, orig * (1.0 - keep), orig * (1.0 + keep))
		var permanent := absf(brest[i] - orig) / orig
		var can_tear := kind == 2 or kind == 3 or kind == 4
		if can_tear and permanent > bbreak[i]:
			bbroken[i] = 1


func _damp_beams() -> void:
	for i in ba.size():
		if bbroken[i] != 0:
			continue
		var ia := ba[i]
		var ib := bb[i]
		var delta := pos[ib] - pos[ia]
		var dist := delta.length()
		if dist < 1e-5:
			continue
		var n := delta / dist
		var rel := (vel[ib] - vel[ia]).dot(n)
		var w := inv_mass[ia] + inv_mass[ib]
		if w <= 0.0:
			continue
		var corr := rel * bdamp[i]
		vel[ia] += n * (corr * inv_mass[ia] / w)
		vel[ib] -= n * (corr * inv_mass[ib] / w)


func _collide(space: PhysicsDirectSpaceState3D, do_scrape: bool) -> void:
	for i in pos.size():
		var p := pos[i]
		if not _near(p) and not _near(prev[i]):
			continue
		var motion := p - prev[i]
		var mlen := motion.length()
		if mlen > 0.02:
			var dir := motion / mlen
			_ray.from = prev[i]
			_ray.to = p + dir * 0.08
			_ray.collision_mask = 2
			var hit := space.intersect_ray(_ray)
			if not hit.is_empty():
				var n: Vector3 = hit.normal
				pos[i] = hit.position + n * 0.08
				_note_hit(i, n, hit.position, do_scrape)
		_shape_q.transform = Transform3D(Basis(), pos[i])
		var info := space.get_rest_info(_shape_q)
		if info.is_empty():
			continue
		var n2: Vector3 = info.normal
		var point: Vector3 = info.point
		var pen := 0.08 - (pos[i] - point).dot(n2)
		if pen < 0.0:
			n2 = -n2
			pen = 0.08 - (pos[i] - point).dot(n2)
		if pen > 0.0:
			pos[i] += n2 * clampf(pen, 0.0, 0.05)
			_note_hit(i, n2, point, do_scrape)


func _note_hit(i: int, n: Vector3, point: Vector3, do_scrape: bool) -> void:
	contact_flag[i] = 1
	contact_n[i] = n
	_wall_normal += n
	_wall_hits += 1
	if not do_scrape:
		return
	var vt := vel[i] - n * vel[i].dot(n)
	var spd := vt.length()
	if spd < 2.4:
		return
	scrape[i] = minf(1.0, scrape[i] + spd * 0.02)
	if _scrape_pts.size() >= 240:
		return
	if last_scrape[i].y > -10.0 and last_scrape[i].distance_to(point) < 0.08:
		return
	last_scrape[i] = point
	var t := vt - n * vt.dot(n)
	if t.length_squared() < 1e-6:
		return
	_scrape_pts.append(point + n * 0.02)
	_scrape_tan.append(t.normalized())
	_scrape_nrm.append(n)
	_scrape_dirty = true


func _near(p: Vector3) -> bool:
	var pad := 0.45
	for a in _active:
		var ap: Vector3 = a.position
		var ae: Vector3 = a.position + a.size
		if p.x < ap.x - pad or p.x > ae.x + pad:
			continue
		if p.y < ap.y - pad or p.y > ae.y + pad:
			continue
		if p.z < ap.z - pad or p.z > ae.z + pad:
			continue
		return true
	return false


func _update_visuals() -> void:
	var basis := chassis_basis()
	for panel in panels:
		_update_panel(panel, basis)
	for w in wheels:
		_update_wheel(w)
	for lamp in lamps:
		var mi: MeshInstance3D = lamp.mi
		mi.global_position = pos[lamp.id] + basis * lamp.extra
		mi.global_basis = basis
	var glow := 6.5 if brake > 0.4 else 2.0
	for lamp in brake_lamps:
		var mat: StandardMaterial3D = lamp.mat
		mat.emission_energy_multiplier = glow
		var mi: MeshInstance3D = lamp.mi
		mi.global_position = pos[lamp.id] + basis * lamp.extra
		mi.global_basis = basis
	for badge in badges:
		_update_badge(badge, basis)
	if _cabin:
		_cabin.global_transform = Transform3D(basis, chassis_position())
	if _scrape_dirty:
		_rebuild_scrapes()
		_scrape_dirty = false


func _update_panel(panel: Dictionary, basis: Basis) -> void:
	var ids: PackedInt32Array = panel.ids
	var nu: int = panel.nu
	var nv: int = panel.nv
	var glass: bool = panel.glass
	var base: Color = panel.base
	var expected: Vector3 = basis * panel.ref
	var verts := PackedVector3Array()
	var norms := PackedVector3Array()
	var cols := PackedColorArray()
	var indices := PackedInt32Array()
	for j in nv:
		for i in nu:
			var a := ids[j * (nu + 1) + i]
			var b := ids[j * (nu + 1) + i + 1]
			var c := ids[(j + 1) * (nu + 1) + i]
			var d := ids[(j + 1) * (nu + 1) + i + 1]
			var broken_edges := 0
			if _edge_broken(a, b):
				broken_edges += 1
			if _edge_broken(a, c):
				broken_edges += 1
			if _edge_broken(b, d):
				broken_edges += 1
			if _edge_broken(c, d):
				broken_edges += 1
			if glass and broken_edges >= 1:
				continue
			if (not glass) and broken_edges >= 2:
				continue
			var pa := pos[a]
			var pb := pos[b]
			var pc := pos[c]
			var pd := pos[d]
			var n1 := (pb - pa).cross(pc - pa)
			if n1.dot(expected) < 0.0:
				n1 = -n1
			n1 = n1.normalized() if n1.length_squared() > 1e-10 else expected
			var n2 := (pc - pb).cross(pd - pb)
			if n2.dot(expected) < 0.0:
				n2 = -n2
			n2 = n2.normalized() if n2.length_squared() > 1e-10 else n1
			var tint: Color = GLASS_SCRAPE if glass else SCRAPE_C
			var ca := base.lerp(tint, scrape[a])
			var cb := base.lerp(tint, scrape[b])
			var cc := base.lerp(tint, scrape[c])
			var cd := base.lerp(tint, scrape[d])
			var base_i := verts.size()
			verts.append_array([pa, pb, pc, pb, pd, pc])
			norms.append_array([n1, n1, n1, n2, n2, n2])
			cols.append_array([ca, cb, cc, cb, cd, cc])
			for k in 6:
				indices.append(base_i + k)
	var mesh := panel.mi.mesh as ArrayMesh
	mesh.clear_surfaces()
	if verts.is_empty():
		return
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_COLOR] = cols
	arrays[Mesh.ARRAY_INDEX] = indices
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)


func _update_wheel(w: Dictionary) -> void:
	w.spin = float(w.spin) - float(w.long_speed) / WHEEL_R * 0.016
	var axle: Vector3 = flat_right().rotated(Vector3.UP, w.steer_visual)
	if axle.length_squared() < 1e-6:
		axle = Vector3.RIGHT
	axle = axle.normalized()
	var up := Vector3.UP
	var fwd := up.cross(axle).normalized()
	up = axle.cross(fwd).normalized()
	var align := Basis()
	align.x = fwd
	align.y = axle
	align.z = up
	var mi: MeshInstance3D = w.mi
	mi.global_transform = Transform3D(align * Basis(Vector3.UP, w.spin), w.center)


func _update_badge(badge: Dictionary, basis: Basis) -> void:
	var ids: Array = badge.ids
	var c := Vector3.ZERO
	for id in ids:
		c += pos[id]
	c /= float(ids.size())
	var n: Vector3 = (pos[ids[1]] - pos[ids[0]]).cross(pos[ids[2]] - pos[ids[0]])
	var expect: Vector3 = basis * badge.fallback
	if n.length_squared() < 1e-8 or n.dot(expect) < 0.0:
		n = expect
	else:
		n = n.normalized()
	var label: Label3D = badge.label
	label.global_position = c + n * 0.035
	if n.cross(Vector3.UP).length_squared() > 1e-5:
		label.look_at(label.global_position + n, Vector3.UP)
	var plate: MeshInstance3D = badge.plate
	plate.global_position = c + n * 0.012
	if n.cross(Vector3.UP).length_squared() > 1e-5:
		plate.look_at(plate.global_position + n, Vector3.UP)


func _rebuild_scrapes() -> void:
	var mesh := _scrape_mi.mesh as ArrayMesh
	mesh.clear_surfaces()
	if _scrape_pts.is_empty():
		return
	var verts := PackedVector3Array()
	var norms := PackedVector3Array()
	var indices := PackedInt32Array()
	for i in _scrape_pts.size():
		var p := _scrape_pts[i]
		var t := _scrape_tan[i]
		var n := _scrape_nrm[i]
		var side := n.cross(t)
		if side.length_squared() < 1e-8:
			continue
		side = side.normalized()
		var a := p - t * 0.12 + side * 0.035
		var b := p + t * 0.12 + side * 0.035
		var c := p + t * 0.12 - side * 0.035
		var d := p - t * 0.12 - side * 0.035
		var base := verts.size()
		verts.append_array([a, b, c, a, c, d])
		for _k in 6:
			norms.append(n)
		for k in 6:
			indices.append(base + k)
	if verts.is_empty():
		return
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_INDEX] = indices
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)


func _build_chassis() -> void:
	var zs := [-2.0, -1.4, -0.7, 0.05, 0.8, 1.4, 1.82]
	var left: Array[int] = []
	var right: Array[int] = []
	for z in zs:
		left.append(_add_point(Vector3(-0.55, 0.40, z), MASS_RAIL, true))
		right.append(_add_point(Vector3(0.55, 0.40, z), MASS_RAIL, true))
	for i in zs.size() - 1:
		_add_beam(left[i], left[i + 1], "chassis")
		_add_beam(right[i], right[i + 1], "chassis")
		_add_beam(left[i], right[i], "chassis")
		_add_beam(left[i], right[i + 1], "chassis")
		_add_beam(right[i], left[i + 1], "chassis")
	_add_beam(left[left.size() - 1], right[right.size() - 1], "chassis")
	hp_fl = _add_hardpoint(Vector3(-0.78, 0.80, 1.50), true)
	hp_fr = _add_hardpoint(Vector3(0.78, 0.80, 1.50), true)
	hp_rl = _add_hardpoint(Vector3(-0.78, 0.80, -1.50), false)
	hp_rr = _add_hardpoint(Vector3(0.78, 0.80, -1.50), false)
	_add_beam(hp_fl, hp_fr, "chassis")
	_add_beam(hp_rl, hp_rr, "chassis")


func _add_hardpoint(p: Vector3, steer: bool) -> int:
	var id := _add_point(p, MASS_HP, true)
	_link_nearest(id, 1.2, "chassis", true, 2)
	wheels.append({
		"hp": id,
		"steer": steer,
		"spin": 0.0,
		"center": p + Vector3.DOWN * SUSP_REST,
		"prev_comp": 0.0,
		"steer_visual": 0.0,
		"long_speed": 0.0,
		"grounded": false,
		"mi": null,
	})
	return id


func _build_body() -> void:
	_panel("bumper_f", 4, 1, Callable(self, "_bumper_f"), "nose", false, MASS_NOSE, CLAD)
	var fascia: Dictionary = _panel("fascia", 4, 2, Callable(self, "_fascia"), "nose", false, MASS_NOSE, BODY)
	_panel("hood", 4, 3, Callable(self, "_hood"), "panel", false, MASS_PANEL, BODY)
	_panel("cowl", 3, 1, Callable(self, "_cowl"), "panel", false, MASS_PANEL, BODY)
	_panel("fender_l", 4, 2, Callable(self, "_fender_l"), "panel", false, MASS_PANEL, BODY)
	_panel("fender_r", 4, 2, Callable(self, "_fender_r"), "panel", false, MASS_PANEL, BODY)
	_panel("door_l", 3, 2, Callable(self, "_door_l"), "panel", false, MASS_PANEL, BODY)
	_panel("door_r", 3, 2, Callable(self, "_door_r"), "panel", false, MASS_PANEL, BODY)
	_panel("roof", 3, 2, Callable(self, "_roof"), "panel", false, MASS_PANEL, BODY)
	_panel("cab_rear", 3, 2, Callable(self, "_cab_rear"), "panel", false, MASS_PANEL, BODY)
	_panel("bed_l", 4, 2, Callable(self, "_bed_l"), "panel", false, MASS_PANEL, BODY)
	_panel("bed_r", 4, 2, Callable(self, "_bed_r"), "panel", false, MASS_PANEL, BODY)
	_panel("bed_floor", 3, 2, Callable(self, "_bed_floor"), "panel", false, MASS_PANEL, BED)
	var tail: Dictionary = _panel("tailgate", 3, 2, Callable(self, "_tailgate"), "panel", false, MASS_PANEL, BODY)
	_panel("bumper_r", 3, 1, Callable(self, "_bumper_r"), "nose", false, MASS_NOSE, CLAD)
	_panel("clad_l", 4, 1, Callable(self, "_clad_l"), "panel", false, MASS_PANEL, CLAD)
	_panel("clad_r", 4, 1, Callable(self, "_clad_r"), "panel", false, MASS_PANEL, CLAD)
	_panel("clad_lf", 2, 1, Callable(self, "_clad_lf"), "nose", false, MASS_NOSE, CLAD)
	_panel("clad_rf", 2, 1, Callable(self, "_clad_rf"), "nose", false, MASS_NOSE, CLAD)
	_panel("clad_lr", 2, 1, Callable(self, "_clad_lr"), "panel", false, MASS_PANEL, CLAD)
	_panel("clad_rr", 2, 1, Callable(self, "_clad_rr"), "panel", false, MASS_PANEL, CLAD)
	panels[0]["badge_ids"] = fascia.ids
	panels[0]["tail_ids"] = tail.ids
	# Keep references on the node via meta so badges can find corners.
	set_meta("fascia_ids", fascia.ids)
	set_meta("tail_ids", tail.ids)


func _build_glass() -> void:
	_panel("windshield", 3, 2, Callable(self, "_windshield"), "glass", true, MASS_GLASS, GLASS_C)
	_panel("backlight", 3, 1, Callable(self, "_backlight"), "glass", true, MASS_GLASS, GLASS_C)
	_panel("glass_l", 3, 1, Callable(self, "_glass_l"), "glass", true, MASS_GLASS, GLASS_C)
	_panel("glass_r", 3, 1, Callable(self, "_glass_r"), "glass", true, MASS_GLASS, GLASS_C)


func _build_wheels() -> void:
	var tire := CylinderMesh.new()
	tire.top_radius = WHEEL_R
	tire.bottom_radius = WHEEL_R
	tire.height = 0.24
	var rim := CylinderMesh.new()
	rim.top_radius = 0.22
	rim.bottom_radius = 0.22
	rim.height = 0.26
	var tire_mat := StandardMaterial3D.new()
	tire_mat.albedo_color = Color(0.07, 0.07, 0.08)
	tire_mat.roughness = 0.85
	var rim_mat := StandardMaterial3D.new()
	rim_mat.albedo_color = Color(0.55, 0.56, 0.58)
	rim_mat.metallic = 0.7
	rim_mat.roughness = 0.35
	for w in wheels:
		var mi := MeshInstance3D.new()
		mi.mesh = tire
		mi.material_override = tire_mat
		var cap := MeshInstance3D.new()
		cap.mesh = rim
		cap.material_override = rim_mat
		mi.add_child(cap)
		add_child(mi)
		w.mi = mi


func _build_lamps() -> void:
	_lamp(Vector3(0.76, 0.84, 2.52), Vector3(0.16, 0.12, 0.05), Color(1.0, 0.52, 0.12), 3.2, false)
	_lamp(Vector3(0.52, 0.86, 2.52), Vector3(0.22, 0.08, 0.05), Color(0.85, 0.92, 1.0), 3.6, false)
	_lamp(Vector3(0.58, 0.70, 2.54), Vector3(0.20, 0.07, 0.04), Color(0.85, 0.92, 1.0), 2.4, false)
	_lamp(Vector3(-0.76, 0.84, 2.52), Vector3(0.16, 0.12, 0.05), Color(1.0, 0.52, 0.12), 3.2, false)
	_lamp(Vector3(-0.52, 0.86, 2.52), Vector3(0.22, 0.08, 0.05), Color(0.85, 0.92, 1.0), 3.6, false)
	_lamp(Vector3(-0.58, 0.70, 2.54), Vector3(0.20, 0.07, 0.04), Color(0.85, 0.92, 1.0), 2.4, false)
	_lamp(Vector3(0.72, 0.98, -2.34), Vector3(0.12, 0.22, 0.04), Color(0.9, 0.08, 0.05), 2.0, true)
	_lamp(Vector3(0.72, 0.74, -2.34), Vector3(0.12, 0.18, 0.04), Color(0.75, 0.05, 0.04), 1.6, true)
	_lamp(Vector3(-0.72, 0.98, -2.34), Vector3(0.12, 0.22, 0.04), Color(0.9, 0.08, 0.05), 2.0, true)
	_lamp(Vector3(-0.72, 0.74, -2.34), Vector3(0.12, 0.18, 0.04), Color(0.75, 0.05, 0.04), 1.6, true)


func _lamp(at: Vector3, size: Vector3, color: Color, energy: float, is_brake: bool) -> void:
	var id := _closest(at, false)
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.emission_enabled = true
	mat.emission = color
	mat.emission_energy_multiplier = energy
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	var rec := {"mi": mi, "id": id, "extra": at - pos[id], "mat": mat}
	if is_brake:
		brake_lamps.append(rec)
	else:
		lamps.append(rec)


func _build_badges() -> void:
	_badge(get_meta("fascia_ids"), Vector3(0, 0, 1), 48)
	_badge(get_meta("tail_ids"), Vector3(0, 0, -1), 64)


func _badge(ids: PackedInt32Array, fallback: Vector3, font_size: int) -> void:
	var corners: Array = [ids[0], ids[ids.size() - 1], ids[int(ids.size() / 2)]]
	var label := Label3D.new()
	label.text = DISPLAY_NAME
	label.font_size = font_size
	label.pixel_size = 0.0034
	label.modulate = Color(0.95, 0.93, 0.88)
	label.billboard = BaseMaterial3D.BILLBOARD_DISABLED
	label.double_sided = false
	label.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(label)
	var plate := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(0.72, 0.22, 0.015)
	plate.mesh = mesh
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.10, 0.10, 0.11)
	mat.roughness = 0.55
	plate.material_override = mat
	plate.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(plate)
	badges.append({"label": label, "plate": plate, "ids": corners, "fallback": fallback})


func _build_cabin() -> void:
	_cabin = Node3D.new()
	_cabin.top_level = true
	add_child(_cabin)
	_cabin_box(Vector3(0, 0.28, 0.62), Vector3(1.25, 0.14, 0.32), Color(0.12, 0.12, 0.13))
	_cabin_box(Vector3(-0.36, 0.08, -0.15), Vector3(0.42, 0.22, 0.46), Color(0.16, 0.16, 0.17))
	_cabin_box(Vector3(0.36, 0.08, -0.15), Vector3(0.42, 0.22, 0.46), Color(0.16, 0.16, 0.17))
	_cabin_box(Vector3(-0.36, 0.32, -0.32), Vector3(0.42, 0.36, 0.1), Color(0.14, 0.14, 0.15))
	_cabin_box(Vector3(0.36, 0.32, -0.32), Vector3(0.42, 0.36, 0.1), Color(0.14, 0.14, 0.15))


func _cabin_box(at: Vector3, size: Vector3, color: Color) -> void:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.position = at
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = 0.8
	mi.material_override = mat
	_cabin.add_child(mi)


func _finish_mass() -> void:
	total_mass = 0.0
	for im in inv_mass:
		total_mass += 1.0 / im
	var per := total_mass * 9.81 / 4.0
	spring_k = per / 0.055
	spring_d = 2.0 * sqrt(spring_k * (total_mass / 4.0)) * 0.6
	_scrape_mi = MeshInstance3D.new()
	_scrape_mi.mesh = ArrayMesh.new()
	var sm := StandardMaterial3D.new()
	sm.albedo_color = Color(0.12, 0.10, 0.09)
	sm.roughness = 1.0
	sm.cull_mode = BaseMaterial3D.CULL_DISABLED
	_scrape_mi.material_override = sm
	_scrape_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_scrape_mi)


func _panel(name: String, nu: int, nv: int, surface: Callable, kind: String, glass: bool, mass: float, base: Color) -> Dictionary:
	var count := (nu + 1) * (nv + 1)
	var ids := PackedInt32Array()
	ids.resize(count)
	var idx := 0
	for j in nv + 1:
		for i in nu + 1:
			var u := float(i) / float(nu)
			var v := float(j) / float(nv)
			ids[idx] = _add_point(surface.call(u, v), mass, false)
			idx += 1
	for j in nv + 1:
		for i in nu:
			_add_beam(ids[j * (nu + 1) + i], ids[j * (nu + 1) + i + 1], kind)
	for j in nv:
		for i in nu + 1:
			_add_beam(ids[j * (nu + 1) + i], ids[(j + 1) * (nu + 1) + i], kind)
	for j in nv:
		for i in nu:
			_add_beam(ids[j * (nu + 1) + i], ids[(j + 1) * (nu + 1) + i + 1], kind)
	var ref := Vector3.UP
	var n: Vector3 = (pos[ids[nu + 1]] - pos[ids[0]]).cross(pos[ids[1]] - pos[ids[0]])
	if n.length_squared() > 1e-8:
		ref = n.normalized()
	var mi := MeshInstance3D.new()
	mi.mesh = ArrayMesh.new()
	mi.material_override = _glass_mat if glass else (_clad_mat if base == CLAD else (_bed_mat if base == BED else _body_mat))
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF if glass else GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(mi)
	var panel := {"name": name, "ids": ids, "nu": nu, "nv": nv, "mi": mi, "ref": ref, "glass": glass, "base": base}
	panels.append(panel)
	# Every skin node, not just the outline, is welded to the frame. A sheet of
	# distance constraints can fold flat under gravity without stretching an edge.
	for id in ids:
		_link_nearest(int(id), 2.8, "weld", true, 2)
		if glass:
			_link_nearest(int(id), 0.75, "glass", false, 2)
		else:
			_link_nearest(int(id), 0.6, "weld", false, 2)
	return panel


func _add_point(p: Vector3, mass: float, chassis: bool) -> int:
	var i := pos.size()
	pos.append(p)
	prev.append(p)
	vel.append(Vector3.ZERO)
	inv_mass.append(1.0 / mass)
	scrape.append(0.0)
	is_chassis.append(1 if chassis else 0)
	contact_n.append(Vector3.UP)
	contact_flag.append(0)
	ground_flag.append(0)
	last_scrape.append(Vector3(0, -50, 0))
	if chassis:
		chassis_ids.append(i)
		chassis_mass += mass
	return i


func _add_beam(i: int, j: int, kind: String) -> void:
	if i == j:
		return
	if i > j:
		var swap := i
		i = j
		j = swap
	var key := i * 65536 + j
	if beam_of.has(key):
		return
	var dist := pos[i].distance_to(pos[j])
	if dist < 0.02:
		return
	var spec: Array = BEAM[kind]
	beam_of[key] = ba.size()
	ba.append(i)
	bb.append(j)
	brest.append(dist)
	borig.append(dist)
	bstiff.append(spec[0])
	bdamp.append(spec[1])
	byield.append(spec[2])
	bbreak.append(spec[3])
	bplastic.append(spec[4])
	bbroken.append(0)
	bkind.append(_kind_id(kind))
	blambda.append(0.0)


func _kind_id(kind: String) -> int:
	match kind:
		"chassis":
			return 0
		"panel":
			return 1
		"nose":
			return 2
		"weld":
			return 3
		"glass":
			return 4
		_:
			return 1


func _link_nearest(id: int, max_dist: float, kind: String, chassis_only: bool, count: int) -> void:
	var used := {}
	for _n in count:
		var best := -1
		var best_d := max_dist
		for j in pos.size():
			if j == id or used.has(j):
				continue
			var chassis := is_chassis[j] != 0
			if chassis_only and not chassis:
				continue
			if (not chassis_only) and chassis:
				continue
			var d := pos[id].distance_to(pos[j])
			if d < best_d and d > 0.02:
				best_d = d
				best = j
		if best < 0:
			return
		used[best] = true
		_add_beam(id, best, kind)


func _closest(p: Vector3, chassis_only: bool) -> int:
	var best := 0
	var best_d := 1e12
	for i in pos.size():
		if chassis_only and is_chassis[i] == 0:
			continue
		var d := pos[i].distance_squared_to(p)
		if d < best_d:
			best_d = d
			best = i
	return best


func _edge_broken(a: int, b: int) -> bool:
	if a > b:
		var s := a
		a = b
		b = s
	var key := a * 65536 + b
	if not beam_of.has(key):
		return false
	return bbroken[int(beam_of[key])] != 0


func _capture_locals() -> void:
	var inv := Transform3D(chassis_basis(), chassis_position()).affine_inverse()
	initial_local.resize(pos.size())
	for i in pos.size():
		initial_local[i] = inv * pos[i]


func _apply_pose(origin: Vector3, yaw: float) -> void:
	var b := Basis(Vector3.UP, yaw)
	for i in pos.size():
		var p := origin + b * local_pos[i]
		pos[i] = p
		prev[i] = p
		vel[i] = Vector3.ZERO
	for i in brest.size():
		brest[i] = borig[i]
		bbroken[i] = 0
		blambda[i] = 0.0
	for i in scrape.size():
		scrape[i] = 0.0
		last_scrape[i] = Vector3(0, -50, 0)
	_scrape_pts = PackedVector3Array()
	_scrape_tan = PackedVector3Array()
	_scrape_nrm = PackedVector3Array()
	_scrape_dirty = true
	for w in wheels:
		w.spin = 0.0
		w.prev_comp = 0.0
		w.center = pos[w.hp] + Vector3.DOWN * SUSP_REST
		w.long_speed = 0.0
	_update_visuals()


func _max_dent() -> float:
	if initial_local.is_empty():
		return 0.0
	var inv := Transform3D(chassis_basis(), chassis_position()).affine_inverse()
	var m := 0.0
	for i in pos.size():
		if is_chassis[i] != 0:
			continue
		var d := (inv * pos[i]).distance_to(initial_local[i])
		if d > m:
			m = d
	return m


func _chassis_vel() -> Vector3:
	var v := Vector3.ZERO
	for id in chassis_ids:
		v += vel[id]
	return v / float(maxi(chassis_ids.size(), 1))


func _finite() -> bool:
	return pos[hp_fl].is_finite() and pos[hp_fr].is_finite() and vel[hp_fl].is_finite()


func _make_materials() -> void:
	_body_mat = _metal(0.62, 0.46)
	_clad_mat = _metal(0.08, 0.78)
	_bed_mat = _metal(0.15, 0.7)
	_glass_mat = StandardMaterial3D.new()
	_glass_mat.vertex_color_use_as_albedo = true
	_glass_mat.albedo_color = Color.WHITE
	_glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_glass_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_glass_mat.roughness = 0.06
	_glass_mat.metallic = 0.05


func _metal(metallic: float, roughness: float) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color.WHITE
	mat.metallic = metallic
	mat.roughness = roughness
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	return mat


func _hood(u: float, v: float) -> Vector3:
	var z := lerpf(1.06, 2.36, v)
	var y := lerpf(1.07, 0.90, v)
	var half := lerpf(0.86, 0.78, v)
	var x := lerpf(-half, half, u)
	var ridge := (1.0 - absf(u - 0.5) * 2.0) * 0.045 * (1.0 - v * 0.25)
	return Vector3(x, y + ridge, z)


func _fascia(u: float, v: float) -> Vector3:
	var y := lerpf(0.62, 1.02, v)
	var z := lerpf(2.50, 2.40, v)
	var x := lerpf(-0.90, 0.90, u)
	z -= (1.0 - absf(u - 0.5) * 2.0) * 0.06 * sin(v * PI)
	return Vector3(x, y, z)


func _bumper_f(u: float, v: float) -> Vector3:
	var y := lerpf(0.26, 0.60, v)
	var z := 2.56 + (1.0 - v) * 0.05 + absf(u - 0.5) * 0.04
	return Vector3(lerpf(-0.98, 0.98, u), y, z)


func _cowl(u: float, v: float) -> Vector3:
	return Vector3(lerpf(-0.82, 0.82, u), lerpf(1.08, 1.04, v), lerpf(1.00, 1.10, v))


func _fender(side: float, u: float, v: float) -> Vector3:
	var z := lerpf(1.08, 2.30, u)
	var y := lerpf(0.52, 0.98, v)
	var arch := exp(-((z - 1.50) * (z - 1.50)) / 0.22)
	return Vector3(side * (0.96 + arch * 0.03 - v * 0.02), y, z)


func _fender_l(u: float, v: float) -> Vector3:
	return _fender(-1.0, u, v)


func _fender_r(u: float, v: float) -> Vector3:
	return _fender(1.0, u, v)


func _door(side: float, u: float, v: float) -> Vector3:
	var z := lerpf(-0.22, 0.98, u)
	var y := lerpf(0.48, 0.98, v)
	var x := side * (0.975 - v * 0.015)
	return Vector3(x, y, z)


func _door_l(u: float, v: float) -> Vector3:
	return _door(-1.0, u, v)


func _door_r(u: float, v: float) -> Vector3:
	return _door(1.0, u, v)


func _roof(u: float, v: float) -> Vector3:
	var z := lerpf(-0.32, 0.70, v)
	var half := lerpf(0.78, 0.72, v)
	var crown := (1.0 - absf(u - 0.5) * 2.0) * 0.03
	return Vector3(lerpf(-half, half, u), 1.58 + crown, z)


func _cab_rear(u: float, v: float) -> Vector3:
	return Vector3(lerpf(-0.90, 0.90, u), lerpf(0.55, 1.08, v), -0.46)


func _bed(side: float, u: float, v: float) -> Vector3:
	var z := lerpf(-2.22, -0.58, u)
	var y := lerpf(0.70, 1.16, v)
	var x := side * (0.92 + (0.03 if v > 0.75 else 0.0))
	return Vector3(x, y, z)


func _bed_l(u: float, v: float) -> Vector3:
	return _bed(-1.0, u, v)


func _bed_r(u: float, v: float) -> Vector3:
	return _bed(1.0, u, v)


func _bed_floor(u: float, v: float) -> Vector3:
	return Vector3(lerpf(-0.84, 0.84, u), 0.74, lerpf(-2.12, -0.64, v))


func _tailgate(u: float, v: float) -> Vector3:
	var z := -2.32 - (0.025 if v > 0.48 else 0.0)
	return Vector3(lerpf(-0.88, 0.88, u), lerpf(0.50, 1.14, v), z)


func _bumper_r(u: float, v: float) -> Vector3:
	return Vector3(lerpf(-0.96, 0.96, u), lerpf(0.24, 0.48, v), -2.46)


func _clad(side: float, z0: float, z1: float, u: float, v: float) -> Vector3:
	return Vector3(side * 1.01, lerpf(0.24, 0.50, v), lerpf(z0, z1, u))


func _clad_l(u: float, v: float) -> Vector3:
	return _clad(-1.0, -1.05, 1.05, u, v)


func _clad_r(u: float, v: float) -> Vector3:
	return _clad(1.0, -1.05, 1.05, u, v)


func _clad_lf(u: float, v: float) -> Vector3:
	return _clad(-1.0, 1.98, 2.48, u, v)


func _clad_rf(u: float, v: float) -> Vector3:
	return _clad(1.0, 1.98, 2.48, u, v)


func _clad_lr(u: float, v: float) -> Vector3:
	return _clad(-1.0, -2.40, -1.95, u, v)


func _clad_rr(u: float, v: float) -> Vector3:
	return _clad(1.0, -2.40, -1.95, u, v)


func _windshield(u: float, v: float) -> Vector3:
	var y := lerpf(1.08, 1.56, v)
	var z := lerpf(0.98, 0.74, v)
	var half := lerpf(0.80, 0.70, v)
	return Vector3(lerpf(-half, half, u), y, z)


func _backlight(u: float, v: float) -> Vector3:
	var y := lerpf(1.10, 1.54, v)
	var z := lerpf(-0.42, -0.50, v)
	var half := lerpf(0.70, 0.62, v)
	return Vector3(lerpf(-half, half, u), y, z)


func _sideglass(side: float, u: float, v: float) -> Vector3:
	return Vector3(side * lerpf(0.93, 0.90, v), lerpf(1.04, 1.26, v), lerpf(-0.10, 0.88, u))


func _glass_l(u: float, v: float) -> Vector3:
	return _sideglass(-1.0, u, v)


func _glass_r(u: float, v: float) -> Vector3:
	return _sideglass(1.0, u, v)
