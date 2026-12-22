// Distances are measured in palm widths, independently of camera resolution.
const openPalmDwell = 250;
const gestureWindow = 1400;
const frameGap = 250;
const cooldownDuration = 4000;

export function waveGesture() {
  let candidate, armed, last, origin, extreme, direction, reversals, movementStart, previousTime;
  let cooldown = -Infinity;

  function reset() {
    candidate = null;
    armed = false;
    last = origin = extreme = 0;
    direction = reversals = 0;
    movementStart = null;
    previousTime = -Infinity;
  }

  function beginCandidate(palm, time) {
    candidate = {y: palm.y, width: palm.width, time};
    armed = false;
    last = origin = extreme = palm.x;
    direction = reversals = 0;
    movementStart = null;
  }

  reset();

  function detect(palm, time) {
    if (time < cooldown) return false;
    if (!palm || palm.score < .75) {
      if (time - previousTime > frameGap) reset();
      return false;
    }
    if (time - previousTime > frameGap ||
      (movementStart !== null && time - movementStart > gestureWindow)) {
      reset();
    }
    previousTime = time;

    if (!candidate || Math.abs(palm.y - candidate.y) > candidate.width * .85 ||
      palm.width < candidate.width * .6 || palm.width > candidate.width * 1.65) {
      beginCandidate(palm, time);
      return false;
    }

    if (!armed) {
      if (time - candidate.time < openPalmDwell) return false;
      armed = true;
      last = origin = extreme = palm.x;
      return false;
    }

    const movement = palm.x - last;
    const response = Math.abs(movement) > candidate.width * .18 ? .9 : .65;
    const position = last + movement * response;
    last = position;
    const step = .18 * candidate.width;
    if (!direction) {
      if (Math.abs(position - origin) < step) return false;
      direction = Math.sign(position - origin);
      extreme = position;
      movementStart = time;
      return false;
    }

    if ((position - extreme) * direction >= 0) extreme = position;
    if ((extreme - position) * direction >= step) {
      direction *= -1;
      extreme = position;
      reversals++;
    }
    if (reversals < 2) return false;

    cooldown = time + cooldownDuration;
    reset();
    return true;
  }

  Object.defineProperty(detect, 'armed', {get: () => armed});
  return detect;
}
