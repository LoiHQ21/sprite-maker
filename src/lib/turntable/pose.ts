import { radians, type Point, type Volume } from "./volume";

export const motions = ["Still", "Idle", "Walk", "Run", "Stomp", "Wave", "Cheer", "Jump", "Strike", "Hurt"] as const;
export type Motion = typeof motions[number];
export const parts = ["All", "Head", "Torso", "L arm", "R arm", "L leg", "R leg"];
export type Fit = { neck: number; hips: number; shoulders: number };
export const defaultFit: Fit = { neck: 38, hips: 69, shoulders: 65 };

// Look for a neck between the crown and shoulders, and a second narrowing at
// the hips. These are editable proportions, not a learned anatomy classifier.
export function fitSkeleton(model: Volume): Fit {
  const registered = model.views[0]?.fabric?.fit;
  if (registered) return { ...registered };
  const h = Math.max(1, model.bottom - model.top);
  const widthAt = (percent: number) => model.halfWidth[Math.round(model.top + (model.size - 1) / 2 + h * percent / 100)];
  function narrow(center: number, range: number) {
    let best = center, score = Infinity;
    for (let i = center - range; i <= center + range; i++) {
      const w = widthAt(i);
      const cost = w + Math.abs(i - center) * h * .004;
      if (w && cost < score) { best = i; score = cost; }
    }
    return best;
  }
  return { neck: narrow(38, 12), hips: narrow(69, 8), shoulders: defaultFit.shoulders };
}

type Segment = { part: number; origin: Point; end: Point; pitch: number; roll: number; offset: Point };
export type Skeleton = { segments: Segment[]; neck: number; hips: number; arm: number; elbow: number; knee: number };

export function transform(p: Point, bone: Segment): Point {
  const dx = p.x - bone.origin.x, dy = p.y - bone.origin.y, dz = p.z - bone.origin.z;
  const y = dy * Math.cos(bone.pitch) - dz * Math.sin(bone.pitch);
  return {
    x: bone.offset.x + dx * Math.cos(bone.roll) - y * Math.sin(bone.roll),
    y: bone.offset.y + dx * Math.sin(bone.roll) + y * Math.cos(bone.roll),
    z: bone.offset.z + dy * Math.sin(bone.pitch) + dz * Math.cos(bone.pitch),
  };
}

export function pose(model: Volume, fit: Fit, motion: Motion, phase: number): Skeleton {
  const h = Math.max(1, model.bottom - model.top);
  const neck = model.top + h * fit.neck / 100;
  const hips = model.top + h * fit.hips / 100;
  const torsoWidth = Math.max(...model.halfWidth.slice(
    Math.floor(neck + (model.size - 1) / 2 + 1), Math.ceil(hips + (model.size - 1) / 2)
  ), 1);
  const arm = torsoWidth * fit.shoulders / 100;
  const knee = (hips + model.bottom) / 2;
  const elbow = (neck + hips) / 2;
  const time = phase * Math.PI * 2;
  const stride = Math.sin(time), pulse = (1 - Math.cos(time)) / 2;
  const running = motion === "Run", walking = motion === "Walk" || running;
  let lift = 0, lean = 0, nod = 0;
  if (walking) {
    lift = (running ? .044 : .022) * Math.cos(time * 2);
    lean = running ? -12 : -4;
  } else if (motion === "Jump") lift = .115 * Math.max(0, 1 - 5.8 * (phase - .5) ** 2) - .025 * Math.sin(time * 2) ** 2;
  else if (motion === "Idle") { lift = .022 * pulse; nod = 5 * stride; }
  else if (motion === "Cheer") lift = .05 * pulse;
  else if (motion === "Hurt") { lean = 23 * pulse; nod = 15 * pulse; lift = -.045 * pulse; }
  else if (motion === "Strike") lean = -16 * pulse;
  else if (motion === "Stomp") lift = .055 * stride;

  const segments: Segment[] = [];
  const point = (x: number, y: number) => ({ x, y, z: 0 });
  function add(part: number, origin: Point, end: Point, pitch: number, roll: number, parent?: Segment) {
    const offset = parent ? transform(origin, parent) : { ...origin, y: origin.y - lift * h };
    const segment = { part, origin, end, pitch: pitch * radians, roll: roll * radians, offset };
    segments.push(segment);
    return segment;
  }
  const torso = add(2, point(0, hips), point(0, neck), lean, 0);
  add(1, point(0, neck), point(0, model.top + h * .07), lean + nod, 0, torso);
  // Character's left is screen right when facing the viewer.
  for (const side of [1, -1]) {
    const x = side * (arm + torsoWidth) / 2;
    const legX = side * arm * .46;
    let reach = 0, spread = 0, bend = 0, swing = 0, flex = 0;
    if (walking) {
      swing = side * stride * (running ? 43 : 30);
      flex = Math.max(0, side * Math.cos(time)) * (running ? 65 : 32);
      reach = -swing;
      bend = running ? 58 : 10;
    } else if (motion === "Stomp" && side > 0) { swing = 75 * pulse; flex = 85 * pulse; }
    else if (motion === "Wave" && side > 0) { spread = 128 + 15 * stride; bend = 12; }
    else if (motion === "Cheer") spread = 32 + 116 * pulse;
    else if (motion === "Jump") { swing = 32 * pulse; flex = 64 * pulse; spread = 88 * pulse; }
    else if (motion === "Strike" && side < 0) { reach = 100 * pulse; bend = 45 * Math.max(stride, 0); }
    else if (motion === "Hurt") { spread = 33 * pulse; bend = 65 * pulse; }
    const armPart = side > 0 ? 3 : 4;
    const roll = -side * spread;
    const shoulder = add(armPart, point(x, neck), point(x, elbow), reach, roll, torso);
    add(armPart, point(x, elbow), point(x, hips), reach + bend, roll, shoulder);
    const thigh = add(armPart + 2, point(legX, hips), point(legX, knee), swing, 0);
    add(armPart + 2, point(legX, knee), point(legX, model.bottom), swing - flex, 0, thigh);
  }
  return { segments, neck, hips, arm, elbow, knee };
}

export function segmentAt(rig: Skeleton, x: number, y: number) {
  const side = x > 0 ? 2 : 6;
  if (y < rig.neck) return 1;
  if (y >= rig.hips) return side + (y >= rig.knee ? 3 : 2);
  if (Math.abs(x) >= rig.arm) return side + (y >= rig.elbow ? 1 : 0);
  return 0;
}

// The cut plane between adjacent rigid bones would otherwise open whenever
// the joint bends. Share the rotation over a short band around that joint.
export function skin(p: Point, rig: Skeleton, index: number): Point {
  const bone = rig.segments[index];
  const moved = transform(p, bone);
  if (index === 0) return moved;
  const lower = index > 1 && index % 2 === 1;
  const parent = rig.segments[lower ? index - 1 : 0];
  const length = Math.abs(bone.end.y - bone.origin.y);
  const band = Math.max(1, length * (index === 1 ? .28 : .58));
  const distance = Math.abs(p.y - bone.origin.y);
  if (distance >= band) return moved;
  const base = transform(p, parent);
  const t = distance / band;
  const weight = t * t * (3 - 2 * t);
  return {
    x: base.x + (moved.x - base.x) * weight,
    y: base.y + (moved.y - base.y) * weight,
    z: base.z + (moved.z - base.z) * weight,
  };
}
