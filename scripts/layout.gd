extends RefCounted

# Fictional block grid. Not a real city and not a real street.
# The center road runs along x = 0. A right-lane closure sits on that road
# so the crash demo has a wall to scrape and a wall to hit.

const PLAY_SPAWN := Vector3(-1.15, 0.0, -18.0)
const PLAY_YAW := 0.0

const DEMO_SPAWN := Vector3(0.20, 0.0, -1.5)
const DEMO_YAW := 0.055
const DEMO_SPEED := 13.0

# Long barrier the car scrapes with its right flank.
const SIDE_CENTER := Vector3(2.14, 0.52, 11.2)
const SIDE_SIZE := Vector3(0.48, 1.04, 10.4)

# End of the closure. Blocks the right lane only; the left lane stays open.
const END_CENTER := Vector3(2.35, 0.92, 17.15)
const END_SIZE := Vector3(4.7, 1.84, 0.7)
