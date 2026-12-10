# ZeroCX

```bash
./run.sh
```

That is the run command. It needs Godot 4 on `PATH` as `godot` or `godot4` (tested on 4.7) and starts the project with the OpenGL 3 driver.

## Controls

- W or Up, S or Down: throttle and brake. From a stop, S reverses.
- A or Left, D or Right: steer.
- C: crash demo. Launches the 2024X into the construction closure.
- R: reset the truck.

The camera follows in third person.

## What a crash does

The 2024X is one node-and-beam body. Each node has mass. Each beam has stiffness, damping, a yield strain, and a break strain. On a hard hit the beams that touch the wall take a permanent set, so the panel stays bent instead of springing back. Sliding contact paints dark scrape marks on the metal and on the barrier. The nose, the glass, and some mounts can tear, so a bumper or a window can come off. The frame itself stays elastic, and the truck still reads as the 2024X afterward.

Limits:

- One car is simulated. Parked vehicles are static props.
- Wheels are a raycast suspension, not soft nodes.
- A torn panel does not collide with the rest of the body.
- Dents follow the panel grid, so the creases are faceted.
- Two buildings have a lobby and one floor above it, with stairs and a door. Floors above that are hollow shells: walls and a roof, no rooms.
- The car's physics step is about 14 ms, so it stays playable at 60 Hz. There is no audio.

The city is fictional. The only badge text on the truck is 2024X.
