const confidenceThreshold = .75;
const headZone = .39;
const minHandSpan = .26;
const maxHandSpan = .92;
const maxHeightDifference = .16;
const dwellDuration = 700;
const frameGap = 280;
const cooldownDuration = 12000;

// A conservative stretch invitation signal: two open palms held high and apart.
// This is a camera-frame heuristic, not a full-body posture or fatigue classifier.
export function stretchGesture() {
  let started = null;
  let lastSeen = -Infinity;
  let previousPair = null;
  let cooldown = -Infinity;

  function detect(hands, time) {
    if (time < cooldown) return {triggered:false, tracking:false};
    const raised = (Array.isArray(hands) ? hands : [])
      .filter(hand => hand?.score >= confidenceThreshold && hand.y <= headZone)
      .sort((a,b) => a.x - b.x);
    let pair = null;
    for (let left = 0; left < raised.length && !pair; left++) {
      for (let right = left + 1; right < raised.length; right++) {
        const span = raised[right].x - raised[left].x;
        if (span >= minHandSpan && span <= maxHandSpan &&
            Math.abs(raised[right].y - raised[left].y) <= maxHeightDifference) {
          pair = [raised[left],raised[right]];
          break;
        }
      }
    }

    if (!pair) {
      if (time - lastSeen > frameGap) {started = null;previousPair = null;}
      return {triggered:false, tracking:false};
    }
    const position = pair.map(hand => ({x:hand.x,y:hand.y}));
    const moved = previousPair && position.some((hand,index) =>
      Math.hypot(hand.x-previousPair[index].x,hand.y-previousPair[index].y) > .09);
    if (time - lastSeen > frameGap || started === null || moved) started = time;
    previousPair = position;
    lastSeen = time;
    if (time - started < dwellDuration) return {triggered:false, tracking:true};
    cooldown = time + cooldownDuration;
    started = null;
    lastSeen = -Infinity;
    previousPair = null;
    return {triggered:true, tracking:false};
  }

  return detect;
}
