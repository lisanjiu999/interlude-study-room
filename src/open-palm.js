function wristDistance(points, landmark, aspect, includeDepth) {
  const wrist = points[0];
  const point = points[landmark];
  const dx = (point.x - wrist.x) * aspect;
  const dy = point.y - wrist.y;
  const dz = includeDepth ? point.z - wrist.z : 0;
  return Math.hypot(dx, dy, dz);
}

function extendedFingerCount(points, aspect, includeDepth) {
  if (!points || points.length < 21) return 0;
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
  return fingers.filter(([tip, joint]) =>
    wristDistance(points, tip, aspect, includeDepth) >
    wristDistance(points, joint, aspect, includeDepth) * 1.12
  ).length;
}

export function openPalmConfidence(classifierScore, landmarks, worldLandmarks, aspect) {
  const score = Number.isFinite(classifierScore) ? classifierScore : 0;
  if (score >= .75) return score;

  const extended = Math.max(
    extendedFingerCount(landmarks, aspect, false),
    extendedFingerCount(worldLandmarks, 1, true)
  );
  return extended >= 3 ? Math.max(score, .8) : score;
}
