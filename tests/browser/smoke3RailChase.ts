type Point = readonly [number, number];

type CrossingVehicle = {
  center: Point;
  velocity: Point;
  halfAxes: readonly Point[];
};

export type RailChaseSample = {
  position: Point;
  forward: Point;
  speed: number;
  yawRate: number;
  trainSpeed: number;
  roof: readonly Point[];
  trainRear: Point;
  traffic: readonly CrossingVehicle[];
  leavingTracks?: boolean;
};

// Round the Unity platform, ride inside the bridge supports, and cross to the west shoulder behind the train.
const railApproach: readonly Point[] = [
  [1778.6, -1939.9], [1781, -1944], [1792, -1945], [1799, -1953], [1810, -1958.5],
  [2158, -1958.5], [2169, -1957.8], [2174, -1954], [2176, -1948], [2181, -1941],
  [2187, -1937], [2191, -1930], [2197, -1921], [2200, -1914], [2202, -1907],
  [2202.8, -1860], [2202.8, -1756], [2205.5, -1741], [2205.6, -1723], [2205, -1698], [2210, -1674],
  [2215, -1658], [2218, -1642], [2220, -1634], [2225.1, -1618], [2228, -1609],
  // The east fence and drop leave little room for steering corrections beside the ravine.
  [2231.6, -1600], [2235.5, -1590], [2247.3, -1560], [2260.8, -1530], [2274.3, -1496],
  [2279.9, -1475], [2282.5, -1460], [2277.4, -1447], [2279.5, -1428], [2277.8, -1408],
  [2277.5, -1397], [2277.8, -1392], [2281.8, -1385], [2283.6, -1380], [2283.2, -1333], [2277.8, -1320],
  [2277.8, -1298], [2278.3, -1242], [2278.0, -1190], [2278.0, -1162],
  [2280.2, -1157], [2285.5, -1150], [2288.5, -1141], [2288.5, -900],
  // Follow the second track out of the tunnel and around the climb.
  [2288.0, -878], [2286.6, -852], [2283.6, -830], [2278.8, -807], [2273.5, -792],
  [2266.3, -773], [2256.4, -756], [2248.3, -746], [2238.0, -734], [2219.0, -716],
  // The second train uses the outside track here. The shoulder stays clear alongside it.
  [2207.0, -703.5], [2198.9, -697.6], [2186.4, -688.3], [2172.0, -677.3],
  // Pass outside the barrier the mission places across this track.
  [2165.6, -668.6], [2156.2, -662.1], [2150.9, -658.1], [2140.3, -653.3], [2126.4, -642.5], [2112.9, -631.9],
  [2100.1, -621.5], [2090.0, -613.1], [2073.8, -599.6], [2057.1, -584.8],
  [2044.3, -573.5], [2035.0, -564.6], [2023.2, -550.7], [2017.4, -542.0],
  // Stay on the shoulder as the track turns east and descends toward the crossing.
  [2011.1, -531.1], [2008.4, -526.1], [2004.7, -515.2], [2001.9, -505.0], [2000.6, -494.7],
  [1999.9, -489.0], [2000.1, -478.2], [2002.1, -463.2], [2004.5, -452.0], [2008.3, -438.7],
  [2013.9, -425.8], [2019.0, -416.5], [2021.4, -412.2], [2027.0, -403.6], [2035.8, -395.2], [2045.1, -387.1],
  [2055.0, -380.6], [2065.7, -375.3], [2077.3, -371.0], [2088.5, -367.9], [2096.0, -365.8],
  [2109.4, -364.2], [2124.6, -363.4], [2141.8, -363.3], [2165.1, -364.1], [2181.7, -364.5],
  [2197.7, -364.4], [2214.6, -363.1], [2226.7, -360.9], [2237.3, -358.4], [2250.3, -354.3],
  [2261.8, -349.7], [2275.0, -343.3], [2286.2, -336.8], [2298.5, -328.9], [2309.7, -321.5],
  [2321.7, -313.2], [2333.0, -305.5], [2344.6, -298.3], [2356.0, -292.1], [2368.6, -286.8],
  [2380.7, -282.3], [2394.5, -279.6], [2407.0, -278.6], [2422.3, -278.7], [2436.2, -279.4],
  [2452.4, -280.6], [2467.0, -281.6], [2488.5, -284.0],
  // Keep off the rails across the narrow embankment and follow the outside track into the merge.
  [2510.4, -286.2], [2532.1, -289.0], [2557.5, -292.7], [2582.8, -297.0], [2612.0, -300.1],
  [2636.8, -301.5], [2649.1, -301.9], [2673.1, -300.2], [2696.7, -296.6], [2722.4, -289.9],
];
const smoke3RailRoute: readonly Point[] = [
  ...railApproach,
  [2742.3, -283.3], [2755.1, -274.3], [2764.8, -261.0], [2775.3, -241.2], [2791.5, -211.5],
  [2795.6, -195.6], [2809.4, -167.8], [2820.4, -142.2], [2827.8, -120.9], [2830.8, -92.7],
  [2830.4, -40], [2830.3, 36.4], [2828.6, 64.4], [2826.1, 85.6], [2823.4, 105.7],
  [2819.5, 128.8], [2813.1, 154.5], [2804.1, 181.8], [2795.6, 209.4],
];
export const smoke3RailEndY = smoke3RailRoute[smoke3RailRoute.length - 1][1];
export const smoke3RoadHandoff: Point = [2792, -258];
const railExit: readonly Point[] = [
  ...railApproach,
  // Leave the embankment on the south side and descend to the coastal road.
  [2733, -286.8], [2740, -284.4], [2743.5, -285.0], [2745, -288], [2750, -290], [2755, -290],
  [2760, -288], [2765, -285], [2767, -280], [2769, -275], [2773, -270], [2778, -265],
  [2783, -260], [2788, -259], smoke3RoadHandoff,
];

function project(route: readonly Point[], [x, y]: Point) {
  let segment = 0, progress = 0, closest = Infinity, at = 0, distanceAlong = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const [ax, ay] = route[i], [bx, by] = route[i + 1], dx = bx - ax, dy = by - ay;
    const length = Math.hypot(dx, dy), fraction = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (length * length)));
    const distance = Math.hypot(x - ax - dx * fraction, y - ay - dy * fraction);
    if (distance < closest) {
      segment = i; progress = fraction; closest = distance; distanceAlong = at + length * fraction;
    }
    at += length;
  }
  return {segment, progress, distanceAlong};
}

function contactInterval(separation: number, speed: number, radius: number): Point {
  if (Math.abs(speed) < .01) return Math.abs(separation) <= radius ? [0, Infinity] : [Infinity, -Infinity];
  const first = (-radius - separation) / speed, last = (radius - separation) / speed;
  return [Math.min(first, last), Math.max(first, last)];
}

/** Yield to cars whose live motion would put them into the bike's path before it can stop. */
export function railTrafficInPath(sample: RailChaseSample, pace: number): boolean {
  const [x, y] = sample.position;
  const headingLength = Math.hypot(...sample.forward);
  if (headingLength < .01) return false;
  const [fx, fy] = [sample.forward[0] / headingLength, sample.forward[1] / headingLength];
  const speed = Math.max(sample.speed, Math.min(pace, 6));
  const horizon = .4 + speed / 9;
  for (const car of sample.traffic) {
    const dx = car.center[0] - x, dy = car.center[1] - y, [vx, vy] = car.velocity;
    // Keep the projected footprint of a tipped wreck small along axes that now point upwards.
    let length = 1.5, width = .65;
    for (const [ax, ay] of car.halfAxes) {
      length += Math.abs(fx * ax + fy * ay);
      width += Math.abs(fx * ay - fy * ax);
    }
    const [arrival, departure] = contactInterval(dx * fx + dy * fy, vx * fx + vy * fy - speed,
      length);
    const [enter, leave] = contactInterval(fx * dy - fy * dx, fx * vy - fy * vx, width);
    if (Math.max(arrival, enter, 0) <= Math.min(departure, leave, horizon)) return true;
  }
  return false;
}

export function smoke3RailKeys(sample: RailChaseSample): string[] {
  const route = sample.leavingTracks ? railExit : smoke3RailRoute;
  const [x, y] = sample.position;
  const [fx, fy] = sample.forward;
  const bridge = y >= -1880 && y < -1820;
  const ravine = y >= -1630 && y < -1535;
  const poles = y >= -1410 && y < -1376;
  const narrow = ravine || y >= -1565 && y < -1515 || y >= -1402 && y < -1340;
  const portal = y >= -1178 && y < -1137;
  const hillside = y >= -708;
  const narrowShoulder = y < -646 || y >= -550 && y < -463;
  const lateRail = x >= 2510 && x < 2740 || y >= -90 && y < 90;
  const hillsideLimit = narrowShoulder ? 22 : lateRail ? sample.leavingTracks ? 22 : 28 : 30;
  const exitTurn = sample.leavingTracks && x >= 2685;
  const {segment, progress, distanceAlong} = project(route, sample.position);
  let lookahead = Math.max(3, sample.speed * .65);
  if (hillside) lookahead = Math.min(8, lookahead);
  if (ravine) lookahead = Math.min(7, lookahead);
  if (poles) lookahead = Math.min(5, lookahead);
  if (exitTurn) lookahead = Math.max(2.3, Math.min(x < 2765 ? 4.2 : 7, sample.speed * .65));
  let [tx, ty] = route[segment];
  for (let i = segment; i < route.length - 1; i++) {
    const [ax, ay] = route[i], [bx, by] = route[i + 1], dx = bx - ax, dy = by - ay;
    const length = Math.hypot(dx, dy), fraction = i === segment ? progress : 0;
    const left = length * (1 - fraction);
    if (lookahead <= left) {
      tx = ax + dx * (fraction + lookahead / length);
      ty = ay + dy * (fraction + lookahead / length);
      break;
    }
    [tx, ty] = [bx, by];
    lookahead -= left;
  }
  const dx = tx - x, dy = ty - y;
  const error = Math.atan2(fx * dy - fy * dx, fx * dx + fy * dy);
  const steer = error - sample.yawRate * .10;
  const bend = x >= 2150 && y < -1907;
  const limit = segment < 4 ? 8 : bend ? 10 : portal || poles ? 12 : narrow ? 15 : bridge ? 21 : hillside ? hillsideLimit : y >= -1428 ? 28 : y >= -1680 ? 18 : 30;
  let pace = exitTurn ? (x < 2765 ? 8 : 14) : limit;
  if (!sample.leavingTracks) {
    const gap = Math.min(...sample.roof.map(point => project(route, point).distanceAlong)) - distanceAlong;
    // The route switches sides at the initial bend and the tunnel portal. Cross behind the last carriage.
    const rearGap = project(route, sample.trainRear).distanceAlong - distanceAlong;
    pace = (bend || portal) && rearGap < 7 ? Math.max(0, rearGap - 2)
      : Math.min(limit, Math.max(5, sample.trainSpeed + (gap - 6) * .75));
  }
  const keys: string[] = [];
  const deadZone = exitTurn ? .085 : bridge || narrow || portal || poles || hillside ? .06 : .11;
  if (steer > deadZone) keys.push('ArrowLeft');
  else if (steer < -deadZone) keys.push('ArrowRight');
  if (railTrafficInPath(sample, pace) || sample.speed > pace + (exitTurn ? 1.5 : 2.5)) keys.push('Space');
  else if (sample.speed < pace) keys.push('KeyW');
  return keys;
}
