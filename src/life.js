import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_SIZE, WATER_LEVEL, seabedHeight } from './reef.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const color = (value) => new THREE.Color(value);
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = point(0, 1, 0);
const GROUPER = 5;
const SILVERSIDE = 6;

export const fishSpecies = [
  { name: 'Blue tang', note: 'Cobalt body · yellow tail', swatch: 'linear-gradient(100deg,#f5d957 25%,#304c9f 26%,#57b4fb)', body: '#4b91ed', accent: '#202451', fin: '#243b81', tail: '#f2c83a', length: 1.35, profile: .258, width: .108, speed: 1.84, fork: .09 },
  { name: 'Lyretail anthias', note: 'Coral-orange body · forked tail', swatch: 'linear-gradient(110deg,#e26da6,#f7a350 80%)', body: '#fb9a5d', accent: '#d74c82', fin: '#ec805b', tail: '#ed6d8d', length: 1.0, profile: .174, width: .087, speed: 2.16, fork: .16 },
  { name: 'Clownfish', note: 'Orange body · white bands', swatch: 'repeating-linear-gradient(95deg,#f58c45 0 6px,#fff0dd 6px 10px)', body: '#fa812c', accent: '#282230', fin: '#d95c27', tail: '#ef863d', length: .93, profile: .211, width: .127, speed: 1.46, fork: -.04 },
  { name: 'Yellow tang', note: 'Golden body · tall dorsal fin', swatch: '#f5dc60', body: '#f4d343', accent: '#dca63b', fin: '#f8db51', tail: '#f3d341', length: 1.24, profile: .28, width: .101, speed: 1.79, fork: .045 },
  { name: 'Sergeant major', note: 'Silver body · dark vertical bars', swatch: 'repeating-linear-gradient(95deg,#a9d2ce 0 5px,#284b64 5px 7px)', body: '#aecbcc', accent: '#273a54', fin: '#799faa', tail: '#9dc5c3', length: 1.13, profile: .227, width: .114, speed: 2.0, fork: .115 },
  {
    name: 'Nassau grouper', note: 'Brown bars · swims alone', swatch: 'repeating-linear-gradient(105deg,#b6a17a 0 6px,#594534 6px 10px)',
    body: '#b6a17a', accent: '#594534', fin: '#897851', tail: '#857752', length: 1.86, speed: .76,
    swim: {
      routeRise: .34, flutter: 0, minimumSpeed: .34, velocityResponse: 1.18, turnResponse: 2.2, turnLimit: .52,
      pitchScale: .52, bodySway: 0, tailFrequency: 2.82, tailSwing: .34, tailGlide: .76,
    },
  },
  { name: 'Silverside', note: 'Bright silver flanks · fast schools', swatch: 'linear-gradient(180deg,#507783,#e5fcfe 51%,#a9d2db)', body: '#b4d4db', accent: '#385b6c', fin: '#8fafbb', tail: '#b9d5dd', length: .59, profile: .114, width: .062, speed: 3.65, fork: .17, formation: .46, separationRadius: .75 },
];

export const bottomSpecies = [
  { name: 'Red reef crab', note: 'Rust-red shell · sandy ledges', swatch: '#d97756' },
  { name: 'Cushion starfish', note: 'Five rounded arms · seafloor', swatch: '#ed9968' },
];

const bodyMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 34, specular: 0x52626a });
const silverMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 85, specular: 0x96b7c5 });
const shellMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 31, specular: 0x604540 });

function shadeFishMouth(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 fishMouth;\nvarying vec3 mouthPosition;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nmouthPosition = fishMouth;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 mouthPosition;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      float across = abs(mouthPosition.z);
      float seamDistance = abs(mouthPosition.y + 1.6 * across * across);
      float softness = max(.3, fwidth(seamDistance) * .45);
      float seam = 1. - smoothstep(.55, .55 + softness, seamDistance);
      float tips = smoothstep(0., 1., mouthPosition.x) * (1. - smoothstep(.70, 1., across));
      diffuseColor.rgb *= 1. - seam * tips * .77;
    `);
}

bodyMaterial.onBeforeCompile = shadeFishMouth;
silverMaterial.onBeforeCompile = shadeFishMouth;

function colored(geometry, tint) {
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    const chosen = typeof tint === 'function' ? tint(positions.getX(i), positions.getY(i), positions.getZ(i), i) : tint;
    chosen.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function join(parts) {
  const surfaces = parts.map((part) => {
    part.deleteAttribute('uv');
    return part.index ? part.toNonIndexed() : part;
  });
  return mergeGeometries(surfaces);
}

function ellipsoid(x, y, z, rx, ry, rz, tint, detail = 1) {
  return colored(new THREE.IcosahedronGeometry(1, detail).scale(rx, ry, rz).translate(x, y, z), tint);
}

function solidSurface(vertices, faces, tint) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return colored(geometry, tint);
}

function fin(outline, ribs, base, highlight, { triangulateInXY = false } = {}) {
  let indices = [];
  if (triangulateInXY) {
    const contour = outline.map(([x, y]) => new THREE.Vector2(x, y));
    indices = THREE.ShapeUtils.triangulateShape(contour, []).flat();
  } else {
    for (let i = 1; i < outline.length - 1; i++) indices.push(0, i, i + 1);
  }
  return solidSurface(outline.flat(), indices, (x, y, z, i) => {
    const tint = base.clone().lerp(highlight, i === 0 ? .48 : (ribs[i - 1] ?? .28));
    return tint;
  });
}

function fishBody(rings, sides, sectionAt, tint) {
  const vertices = [];
  const faces = [];
  for (let i = 0; i <= rings; i++) {
    const [x, middle, top, bottom, width] = sectionAt(i / rings);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * Math.PI * 2;
      const up = Math.cos(a);
      vertices.push(x, middle + up * (up > 0 ? top - middle : middle - bottom), Math.sin(a) * width);
      if (i < rings) {
        const ring = i * sides;
        const next = (j + 1) % sides;
        faces.push(ring + j, ring + next, ring + j + sides, ring + next, ring + next + sides, ring + j + sides);
      }
    }
  }
  for (let j = 1; j < sides - 1; j++) {
    faces.push(0, j + 1, j, rings * sides, rings * sides + j, rings * sides + j + 1);
  }
  return solidSurface(vertices, faces, tint);
}

function fishModel(skin, finsAndEyes, tail, { rear, height, width, thickness }) {
  // The seam is painted on the skin in local coordinates. Fins and eyes get a zero mask.
  for (const geometry of [skin, ...finsAndEyes, ...tail]) {
    const positions = geometry.attributes.position;
    const mouth = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
    if (geometry === skin) {
      for (let i = 0; i < positions.count; i++) {
        mouth.setXYZ(i, (positions.getX(i) - rear) / .065, (positions.getY(i) - height) / thickness, positions.getZ(i) / width);
      }
    }
    geometry.setAttribute('fishMouth', mouth);
  }
  return { body: join([skin, ...finsAndEyes]), tail: join(tail) };
}

function fishGeometry(species, index) {
  if (index === GROUPER) return grouperGeometry(species);
  const silverside = index === SILVERSIDE;
  const tint = color(species.body);
  const dark = color(species.accent);
  const white = color(silverside ? '#effdff' : '#fff1d4');
  const top = color(species.fin);
  const tailTint = color(species.tail);
  const h = species.profile;

  const body = fishBody(silverside ? 24 : 48, silverside ? 12 : 20, (t) => {
    const taper = t === 1 ? .035 : .106 + .89 * Math.pow(Math.sin(Math.PI * t), .83) * (.66 + .55 * t);
    return [-.59 + t * 1.14, 0, h * taper, -h * .86 * taper, species.width * taper];
  }, (x, y, z) => {
    const normalized = y / species.profile;
    let mix = tint.clone().lerp(white, Math.max(0, -normalized) * (index === 3 ? .19 : .35));
    if (index === 0) {
      const band = Math.abs(normalized - (.45 + .24 * Math.sin(x * 7.8)));
      mix.lerp(dark, (1 - clamp((band - .19) * 5.6, 0, 1)) * (x < .38 ? 1 : .38));
      if (x < -.45) mix.lerp(tailTint, (x + .45) * -4);
    } else if (index === 1) {
      mix.lerp(dark, Math.max(0, normalized + .22) * .58);
      if (x > .17) mix.lerp(dark, Math.max(0, 1 - Math.abs(normalized + .12) * 9) * .56);
    } else if (index === 2 || index === 4) {
      const bands = index === 2 ? [[-.46,.047],[-.07,.076],[.29,.063]] : [[-.43,.036],[-.24,.045],[-.06,.053],[.13,.047],[.31,.039]];
      for (const [center, band] of bands) {
        const edge = Math.abs(x - center + .052 * Math.cos(normalized * 2.5 + center));
        if (index === 2) {
          mix.lerp(dark, 1 - clamp((edge - band - .009) * 90, 0, 1));
          mix.lerp(white, 1 - clamp((edge - band + .013) * 94, 0, 1));
        } else {
          mix.lerp(dark, 1 - clamp((edge - band) * 54, 0, 1));
        }
      }
      if (index === 4) mix.lerp(color('#ebc45b'), Math.max(0, normalized) * .49);
    } else if (silverside) {
      const flash = 1 - smoothstep(Math.abs(normalized + .11), .04, .30);
      mix.lerp(dark, smoothstep(normalized, .12, .77) * .90);
      mix.lerp(white, flash * .82);
    } else {
      mix.lerp(dark, Math.max(0, normalized) * .41);
    }
    const pattern = Math.sin(x * 122 + Math.cos(normalized * 63) * 1.6) * Math.sin(normalized * 58) * .035;
    return mix.multiplyScalar(.97 + pattern + Math.min(.05, Math.abs(z) * .50));
  });
  const largeDorsal = index === 3 || index === 0 ? 1.57 : 1.27;
  const back = fin([[-.045,h*.70,0],[.38,h*.68,0],[.19,h*largeDorsal,0],[.07,h*(largeDorsal-.10),0],[-.10,h*1.16,0],[-.32,h*.78,0],[-.49,h*.34,0]], [.43,.18,.48,.24,.26,.02], top, tint);
  const vent = fin([[-.12,-h*.60,0],[.14,-h*.61,0],[-.03,-h*1.16,0],[-.23,-h*1.04,0],[-.43,-h*.34,0]], [.40,.15,.38,.04], top, tint);
  const details = [back, vent];
  for (const sign of [-1, 1]) {
    const w = species.width;
    details.push(
      fin([[.16,-.027,sign*w*.78],[.20,-.025,sign*w*.81],[-.035,-h*.66,sign*w*1.66],[-.22,-h*.23,sign*w*1.63],[-.10,-.014,sign*w*1.31]], [.5,.10,.22,.58], top, tint),
      ellipsoid(.367, h*.25, sign*w*.64, .058, .059, .026, silverside ? white : color(index === 2 ? '#f4c18e' : '#d7cf85'), silverside ? 0 : 1),
      ellipsoid(.379, h*.254, sign*w*.79, .039, .045, .021, color('#08171b'), silverside ? 0 : 1),
      ellipsoid(.389, h*.288, sign*w*.955, .013, .013, .008, color('#e5f4e8'), 0),
    );
  }

  const fork = species.fork;
  const tail = [fin([[.015,0,0],[.045,h*.17,0],[-.24,h*.92,0],[-.37,h*(index === 1 ? 1.28 : .96),0],[-.35+fork,h*.38,.012],[-.38+fork,0,.015],[-.36+fork,-h*.40,.012],[-.37,-h*(index === 1 ? 1.11 : .84),0],[-.22,-h*.75,0],[.025,-h*.16,0]],
    [.60,.48,.09,.55,.16,.58,.09,.39,.55], tailTint, white)];
  if (index === 2) {
    tail.unshift(fin([[-.27,0,.003],[-.34,h*.87,.004],[-.37,h*.96,.004],[-.42,0,.021],[-.37,-h*.84,.004],[-.32,-h*.69,.005]], [.20,.07,.04,.09,.10], dark, tailTint));
  }
  return fishModel(body, details, tail, { rear: silverside ? .37 : .35, height: -h * .075, width: species.width * .92, thickness: h * .024 });
}

function grouperGeometry(species) {
  const skin = color(species.body);
  const bars = color(species.accent);
  const belly = color('#d5c6a4');
  const dark = color('#352d28');
  const finBase = color(species.fin);
  const finEdge = color('#c2aa76');

  // Cross sections run from the caudal peduncle to the rounded lower jaw.
  // Each station defines x, the dorsal and ventral heights, and the half width.
  const stations = [
    [-.59, .042, -.043, .039], [-.52, .064, -.055, .052], [-.43, .107, -.075, .080],
    [-.31, .166, -.115, .115], [-.16, .217, -.153, .145], [-.01, .241, -.179, .165],
    [.13, .238, -.177, .169], [.26, .204, -.159, .157], [.37, .159, -.140, .138],
    [.46, .106, -.123, .115], [.525, .050, -.108, .090], [.563, -.004, -.090, .065],
    [.586, -.037, -.073, .035], [.595, -.053, -.058, .003],
  ];
  const profile = new THREE.CatmullRomCurve3(stations.map(([, top, bottom, width]) => point(top, bottom, width)));
  const section = point(0, 0, 0);
  const body = fishBody(78, 32, (t) => {
    const along = t * (stations.length - 1);
    const i = Math.min(Math.floor(along), stations.length - 2);
    const x = lerp(stations[i][0], stations[i + 1][0], along - i);
    profile.getPoint(t, section);
    return [x, (section.x + section.y) * .5, section.x, section.y, section.z];
  }, (x, y, z) => {
    const tone = skin.clone().lerp(belly, smoothstep(-y, .015, .19) * .68);
    const waviness = Math.sin(y * 22 + x * 11) * .015 + Math.sin(y * 65 - x * 16) * .007;
    const barsAt = [-.46, -.30, -.14, .015, .17];
    for (const [i, center] of barsAt.entries()) {
      const bend = y * (.19 - i * .043) + Math.abs(y - .045) * (i === 2 ? .29 : -.09);
      const distance = Math.abs(x - center - bend + waviness);
      tone.lerp(bars, (1 - smoothstep(distance, .027, .059)) * (.57 + i * .032));
    }
    const saddle = 1 - smoothstep(Math.hypot((x + .52) / .081, (y - .05) / .052), .52, 1.0);
    tone.lerp(dark, saddle * .88);
    if (x > .21) {
      const eyeStripe = Math.abs(y - (.075 + (.36 - x) * .37));
      tone.lerp(bars, (1 - smoothstep(eyeStripe, .012, .043)) * .61);
      const gill = Math.abs(x - (.238 + (y - .033) ** 2 * 2.35));
      tone.lerp(dark, (1 - smoothstep(gill, .001, .017)) * (1 - smoothstep(Math.abs(y + .009), .082, .15)) * .36);
    }
    const grains = .035 * Math.sin(x * 121 + z * 47) * Math.cos(y * 90 - x * 29);
    return tone.multiplyScalar(.94 + grains + Math.abs(z) * .32);
  });

  const dorsal = fin([
    [-.10, .136, 0], [.289, .180, 0], [.233, .257, 0], [.204, .236, 0], [.181, .293, 0],
    [.152, .260, 0], [.124, .304, 0], [.095, .267, 0], [.070, .302, 0], [.040, .264, 0],
    [.014, .289, 0], [-.014, .249, 0], [-.042, .273, 0], [-.072, .226, 0], [-.105, .245, 0],
    [-.151, .196, 0], [-.205, .230, 0], [-.269, .215, 0], [-.333, .178, 0], [-.381, .114, 0],
  ], [.28,.63,.24,.72,.24,.73,.25,.72,.24,.65,.23,.51,.23,.39,.24,.48,.45,.30,.12], finBase, finEdge, { triangulateInXY: true });
  const anal = fin([[-.205,-.104,0], [.022,-.173,0], [-.071,-.226,0], [-.162,-.221,0], [-.225,-.199,0], [-.306,-.125,0], [-.351,-.081,0]], [.31,.61,.42,.26,.19,.12], finBase, finEdge);
  const details = [dorsal, anal];
  for (const side of [-1, 1]) {
    details.push(
      fin([[.193,-.047,side*.142],[.158,-.008,side*.151],[.081,-.022,side*.192],[-.019,-.059,side*.211],[-.046,-.095,side*.213],[-.021,-.131,side*.197],[.043,-.152,side*.169],[.104,-.129,side*.151]], [.34,.55,.48,.40,.46,.33,.15], finBase, finEdge),
      fin([[.145,-.145,side*.062],[.182,-.142,side*.060],[.073,-.240,side*.090],[.018,-.225,side*.092],[-.007,-.192,side*.079]], [.35,.37,.19,.18], finBase, finEdge),
      ellipsoid(.361,.084,side*.113,.050,.046,.020,dark,2),
      ellipsoid(.367,.084,side*.126,.039,.037,.013,color('#a57d4d'),2),
      ellipsoid(.371,.086,side*.137,.026,.026,.010,color('#111a18'),2),
      ellipsoid(.382,.095,side*.146,.008,.007,.004,color('#e5eee6'),1),
    );
  }

  const tail = fin([
    [.027,0,0],[.015,.043,0],[-.145,.103,0],[-.228,.130,0],[-.304,.144,0],[-.350,.127,0],
    [-.380,.083,0],[-.392,.024,0],[-.388,-.046,0],[-.360,-.103,0],[-.303,-.127,0],
    [-.233,-.113,0],[-.149,-.081,0],[.015,-.037,0],
  ], [.16,.40,.60,.70,.57,.65,.49,.59,.50,.61,.44,.30,.14], color(species.tail), finEdge);
  return fishModel(body, details, [tail], { rear: .31, height: -.052, width: .145, thickness: .010 });
}

const swimPlans = [
  // Species, population, starting point, bearing, route size along and across the bearing, optional school spacing multiplier.
  [1, 26, [-2.0, 8.9, 3.2], -.09, 13, 8, 1.22],
  [0, 8, [7.2, 7.45, 9.3], .30, 12, 7.7, 1.04],
  [3, 8, [-6.4, 6.4, 11.6], -.62, 9, 5.7, 1.26],
  [2, 6, [2.8, 4.75, 10.2], .63, 7, 4.5, 1.08],
  [4, 24, [3.7, 11.55, -3.8], .20, 17, 7, 1.09],
  [4, 16, [-15, 9.5, -15], -.65, 14, 7, 1.26],
  [0, 17, [-24, 8.4, 18], 1.88, 14, 7, 1.22],
  [3, 15, [22, 8.1, -18], .85, 11, 8, 1.08],
  [1, 14, [25, 12.9, 22], 2.63, 13, 6, 1.06],
  [2, 12, [-16, 5.6, 32], -.60, 11, 7.5, 1.27],
  [3, 11, [-12, 9.2, -32], -1.52, 13, 5, 1.18],
  [4, 9, [26, 11.6, 29], -2.01, 13, 8, 1.17],
  [2, 9, [22, 5.5, -31], 1.5, 9, 7, 1.17],
  [GROUPER, 1, [-2.6, 5.9, 12.7], -.62, 7.8, 4.2],
  [GROUPER, 1, [9.5, 5.8, -2.7], 1.04, 9.6, 5.7],
  [GROUPER, 1, [-16.4, 5.9, -17.1], 2.55, 7.8, 4.4],
  [GROUPER, 1, [26.8, 6.1, -22], -.78, 9.8, 7.1],
  [GROUPER, 1, [-28, 6.1, 24.5], -1.25, 8.7, 4.6],
  [GROUPER, 1, [13.6, 6.3, 33], .22, 8.9, 5.1],
  [SILVERSIDE, 16, [-6.5, 11.0, 9.8], .32, 13.8, 8.6, 1.19],
  [SILVERSIDE, 34, [15, 11.1, -19.6], 2.78, 17.1, 8.9, .88],
  [SILVERSIDE, 26, [-20.3, 12.2, 29.7], -1.38, 15.5, 7.8, 1.04],
];

const schoolSwim = {
  routeRise: .77, flutter: 1, minimumSpeed: .6, velocityResponse: 2.6, turnResponse: 7, turnLimit: Infinity,
  pitchScale: 1, bodySway: .080, tailSwing: .48, tailGlide: 0,
};

function routeTarget(group, time) {
  const phase = group.startPhase + time * group.rate;
  const a = Math.sin(phase);
  const b = Math.cos(phase);
  group.target.copy(group.start)
    .addScaledVector(group.forward, a * group.along)
    .addScaledVector(group.cross, (b - 1) * group.across);
  const margin = HALF_SIZE - 5;
  group.target.x = clamp(group.target.x, -margin, margin);
  group.target.z = clamp(group.target.z, -margin, margin);
  group.target.y += Math.sin(phase * 2) * group.swim.routeRise;
  group.heading.copy(group.forward).multiplyScalar(b * group.along)
    .addScaledVector(group.cross, -a * group.across).normalize();
}

function closestApproach(offset, relativeVelocity, horizon) {
  const time = clamp(-offset.dot(relativeVelocity) / Math.max(.001, relativeVelocity.lengthSq()), 0, horizon);
  return offset.addScaledVector(relativeVelocity, time);
}

const encounterHorizon = .78;

function steerGroupsApart(groups, offset, relativeVelocity) {
  for (const group of groups) {
    group.center.set(0, 0, 0);
    group.velocity.set(0, 0, 0);
    group.avoidance.set(0, 0, 0);
    group.nearby.length = 0;
    for (const fish of group.fish) {
      group.center.add(fish.position);
      group.velocity.add(fish.velocity);
    }
    group.center.divideScalar(group.fish.length);
    group.velocity.divideScalar(group.fish.length);
    group.radius = 0;
    for (const fish of group.fish) {
      group.radius = Math.max(group.radius, group.center.distanceToSquared(fish.position));
    }
    group.radius = Math.sqrt(group.radius);
  }

  for (let i = 0; i < groups.length; i++) {
    const first = groups[i];
    for (let j = i + 1; j < groups.length; j++) {
      const second = groups[j];
      offset.subVectors(first.center, second.center);
      const neighborRange = first.radius + second.radius + 1.7 + (first.maxSpeed + second.maxSpeed) * encounterHorizon;
      if (offset.lengthSq() < neighborRange ** 2) {
        first.nearby.push(second);
        second.nearby.push(first);
      }

      // Fish can pass above one another with less room than they need side by side.
      offset.y *= 1.65;
      relativeVelocity.subVectors(first.velocity, second.velocity);
      relativeVelocity.y *= 1.65;
      closestApproach(offset, relativeVelocity, 2.4);
      const clearance = first.clearance + second.clearance;
      const distance = offset.length();
      if (distance >= clearance) continue;

      offset.y *= .72;
      if (offset.lengthSq() < .015) offset.copy(first.cross);
      offset.setLength((1 - distance / clearance) * 4.4);
      first.avoidance.add(offset);
      second.avoidance.sub(offset);
    }
  }
}

function createFish(scene, obstacles, random) {
  const batches = fishSpecies.map((species, index) => {
    const model = fishGeometry(species, index);
    const material = index === SILVERSIDE ? silverMaterial : bodyMaterial;
    const schoolConfigs = swimPlans.filter(([kind]) => kind === index)
      .map(([, count, , , , , spacing = 1]) => ({ count, spacing }));
    const total = schoolConfigs.reduce((sum, { count }) => sum + count, 0);
    const body = new THREE.InstancedMesh(model.body, material, total);
    const tail = new THREE.InstancedMesh(model.tail, material, total);
    for (const mesh of [body, tail]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    return { body, tail, schoolConfigs, next: 0 };
  });

  const groups = swimPlans.map(([kind, , start, bearing, along, across]) => {
    const species = fishSpecies[kind];
    const batch = batches[kind];
    const [{ count, spacing }] = batch.schoolConfigs.splice(Math.floor(random() * batch.schoolConfigs.length), 1);
    const formation = count > 1 ? (species.formation ?? 1) * spacing : 0;
    const swim = species.swim ?? schoolSwim;
    const group = {
      start: point(...start), forward: point(Math.cos(bearing), 0, Math.sin(bearing)),
      cross: point(-Math.sin(bearing), 0, Math.cos(bearing)),
      target: point(0, 0, 0), heading: point(0, 0, 0),
      center: point(0, 0, 0), velocity: point(0, 0, 0), avoidance: point(0, 0, 0),
      radius: 0, nearby: [],
      clearance: count > 1 ? (1.7 + count * .062) * formation : species.length * .62,
      separationRadiusSquared: (species.separationRadius === undefined ? 1.18 : species.separationRadius ** 2) * spacing ** 2,
      maxSpeed: species.speed * 1.62,
      swim, tailFrequency: swim.tailFrequency ?? (5.1 + species.speed * 2),
      startPhase: lerp(-.55, .55, random()),
      rate: species.speed * .82 / along, along, across, batch, species, fish: [],
    };
    routeTarget(group, 0);
    const cross = point(-group.heading.z, 0, group.heading.x);
    const yaw = Math.atan2(-group.heading.z, group.heading.x);
    for (let i = 0; i < count; i++) {
      const offset = point((random() - .5) * (2.6 + count * .15), (random() - .5) * (1.2 + count * .051), (random() - .5) * (1.7 + count * .074)).multiplyScalar(formation);
      const position = group.target.clone().addScaledVector(group.heading, offset.x).addScaledVector(cross, offset.z);
      position.y += offset.y;
      group.fish.push({
        index: batch.next++, offset, position,
        velocity: group.heading.clone().multiplyScalar(species.speed * (.84 + random() * .24)),
        nextVelocity: point(0, 0, 0),
        yaw,
        pitch: 0,
        size: species.length * (.79 + random() * .45),
        phase: random() * Math.PI * 2,
      });
    }
    return group;
  });

  const center = point(0, 0, 0);
  const alignment = point(0, 0, 0);
  const separation = point(0, 0, 0);
  const move = point(0, 0, 0);
  const localRight = point(0, 0, 0);
  const delta = point(0, 0, 0);
  const relativeVelocity = point(0, 0, 0);
  const neighborAvoidance = point(0, 0, 0);
  const target = point(0, 0, 0);
  const bodyTransform = new THREE.Object3D();
  const tailTransform = new THREE.Object3D();
  const tailOffset = point(-.575, 0, 0);
  const steering = new THREE.Quaternion();

  return (dt, time) => {
    steerGroupsApart(groups, delta, relativeVelocity);
    for (const group of groups) {
      const { swim } = group;
      const velocityBlend = 1 - Math.exp(-dt * swim.velocityResponse);
      routeTarget(group, time);
      localRight.crossVectors(group.heading, Y);
      group.avoidance.clampLength(0, 4.6);
      for (const fish of group.fish) {
        center.set(0, 0, 0);
        alignment.set(0, 0, 0);
        separation.set(0, 0, 0);
        let neighbors = 0;
        for (const other of group.fish) {
          if (fish === other) continue;
          delta.subVectors(other.position, fish.position);
          const distanceSquared = delta.lengthSq();
          if (distanceSquared > 17) continue;
          center.add(other.position);
          alignment.add(other.velocity);
          neighbors++;
          if (distanceSquared < group.separationRadiusSquared) {
            separation.addScaledVector(delta, -1 / Math.max(.13, distanceSquared));
          }
        }

        const flutter = time * 1.6 + fish.phase;
        target.copy(group.target).addScaledVector(group.heading, fish.offset.x)
          .addScaledVector(localRight, fish.offset.z + Math.sin(flutter) * .15 * swim.flutter);
        target.y += fish.offset.y + Math.cos(flutter * .89) * .22 * swim.flutter;
        move.subVectors(target, fish.position).multiplyScalar(.87).addScaledVector(group.heading, group.species.speed * .91);
        move.add(group.avoidance);
        if (neighbors) {
          center.multiplyScalar(1 / neighbors).sub(fish.position);
          alignment.multiplyScalar(1 / neighbors);
          move.addScaledVector(center, .085).addScaledVector(alignment, .13).addScaledVector(separation, .75);
        }

        // Nearby fish also steer away from one another's paths.
        neighborAvoidance.set(0, 0, 0);
        for (const nearby of group.nearby) {
          for (const other of nearby.fish) {
            delta.subVectors(fish.position, other.position);
            relativeVelocity.subVectors(fish.velocity, other.velocity);
            const clearance = .64 + (fish.size + other.size) * .26;
            if (delta.lengthSq() > (clearance + relativeVelocity.length() * encounterHorizon) ** 2) continue;
            closestApproach(delta, relativeVelocity, encounterHorizon);
            const distance = delta.length();
            if (distance >= clearance) continue;

            if (distance < .025) delta.subVectors(fish.position, other.position);
            if (delta.lengthSq() > .0001) {
              neighborAvoidance.add(delta.setLength((1 - distance / clearance) * 5.2));
            }
          }
        }
        move.add(neighborAvoidance.clampLength(0, 4.2));

        const position = fish.position;
        const low = seabedHeight(position.x, position.z) + 1.20;
        if (position.y < low + 1.1) move.y += (low + 1.1 - position.y) * 2.3;
        for (const rock of obstacles) {
          if (position.y > rock.y + rock.height + .8) continue;
          const dx = position.x - rock.x;
          const dz = position.z - rock.z;
          const range = rock.radius + 1.1;
          const distance = Math.hypot(dx, dz);
          if (distance < range) {
            const push = (1 - distance / range) * 3.4;
            move.x += dx / Math.max(.1, distance) * push;
            move.z += dz / Math.max(.1, distance) * push;
            move.y += push * .83;
          }
        }

        move.y = clamp(move.y, -1.65, 1.65);
        move.clampLength(swim.minimumSpeed, group.maxSpeed);
        fish.nextVelocity.copy(fish.velocity).lerp(move, velocityBlend);
      }
    }

    // Finish all steering before any group commits its new positions.
    for (const group of groups) {
      const { swim } = group;
      const turnBlend = 1 - Math.exp(-dt * swim.turnResponse);
      const maxTurn = dt ? dt * swim.turnLimit : 0;
      for (const fish of group.fish) {
        fish.velocity.copy(fish.nextVelocity);
        fish.position.addScaledVector(fish.velocity, dt);
        fish.position.x = clamp(fish.position.x, -HALF_SIZE + 1, HALF_SIZE - 1);
        fish.position.z = clamp(fish.position.z, -HALF_SIZE + 1, HALF_SIZE - 1);
        fish.position.y = clamp(fish.position.y, seabedHeight(fish.position.x, fish.position.z) + .77, WATER_LEVEL - 1);
        const { x, y, z } = fish.velocity;
        const horizontalSpeed = Math.hypot(x, z);
        if (horizontalSpeed > .002) {
          const headingChange = Math.atan2(-z, x) - fish.yaw;
          const turn = Math.atan2(Math.sin(headingChange), Math.cos(headingChange)) * turnBlend;
          fish.yaw += clamp(turn, -maxTurn, maxTurn);
        }
        fish.pitch = lerp(fish.pitch, Math.atan2(y, horizontalSpeed) * swim.pitchScale, turnBlend);

        const beat = time * group.tailFrequency + fish.phase;
        bodyTransform.position.copy(fish.position);
        // The model faces local +X. World yaw and local pitch keep its dorsal side up.
        bodyTransform.rotation.set(0, fish.yaw + Math.sin(beat) * swim.bodySway, fish.pitch, 'YXZ');
        bodyTransform.scale.setScalar(fish.size);
        bodyTransform.updateMatrix();
        group.batch.body.setMatrixAt(fish.index, bodyTransform.matrix);

        tailTransform.position.copy(tailOffset).multiplyScalar(fish.size).applyQuaternion(bodyTransform.quaternion).add(fish.position);
        const tailEffort = swim.tailGlide ? 1 - swim.tailGlide * (.5 + .5 * Math.cos(time * .85 + fish.phase)) : 1;
        steering.setFromAxisAngle(Y, Math.sin(beat - .65) * swim.tailSwing * tailEffort);
        tailTransform.quaternion.copy(bodyTransform.quaternion).multiply(steering);
        tailTransform.scale.setScalar(fish.size);
        tailTransform.updateMatrix();
        group.batch.tail.setMatrixAt(fish.index, tailTransform.matrix);
      }
    }
    for (const { body, tail } of batches) {
      body.instanceMatrix.needsUpdate = true;
      tail.instanceMatrix.needsUpdate = true;
    }
  };
}

function starGeometry() {
  const vertices = [0, .23, 0, 0, .008, 0];
  const faces = [];
  const count = 70;
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    const tip = Math.pow((1 + Math.cos(a * 5)) * .5, 1.06);
    const radius = .255 + tip * .444;
    for (const [scale, height] of [[.49,.135],[.96,.039],[1,.012]]) {
      vertices.push(Math.cos(a) * radius * scale, height, Math.sin(a) * radius * scale);
    }
    const a0 = 2 + i * 3;
    const a1 = 2 + ((i + 1) % count) * 3;
    faces.push(0, a1, a0, 1, a0 + 2, a1 + 2);
    for (let j = 0; j < 2; j++) faces.push(a0+j, a1+j, a0+j+1, a0+j+1, a1+j, a1+j+1);
  }
  const salmon = color('#da6447');
  const gold = color('#ffad76');
  const parts = [solidSurface(vertices, faces, (x, y, z) => salmon.clone().lerp(gold, clamp(y * 3.2 + Math.sin(x * 63 + z * 29) * .11, 0, 1)))];
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * .4;
    for (let j = 0; j < 5; j++) {
      const reach = .065 + j * .116;
      const y = .205 - reach * .26;
      const size = .033 - j * .0031;
      parts.push(ellipsoid(Math.cos(angle) * reach, y, Math.sin(angle) * reach, size, size * .74, size, gold, 0));
    }
  }
  parts.push(ellipsoid(0, .232, 0, .049, .028, .049, gold));
  return join(parts);
}

function makeCrabModel() {
  const shell = color('#bf4d37');
  const ruddy = color('#e87d54');
  const pale = color('#f0aa77');
  const dark = color('#86342a');
  const crabParts = [
    ellipsoid(0,.19,0,.39,.161,.29,(x,y,z) => shell.clone().lerp(ruddy, (y + Math.sin(x * 37 + z * 22) * .035) * 1.7), 2),
    ellipsoid(0,.12,.077,.31,.099,.24,dark),
  ];
  for (const sign of [-1,1]) {
    crabParts.push(
      ellipsoid(sign*.17,.305,.177,.036,.093,.044,ruddy),
      ellipsoid(sign*.17,.383,.192,.05,.05,.038,color('#161e20')),
      ellipsoid(sign*.18,.397,.224,.013,.014,.01,pale,0),
    );
  }
  for (let i = 0; i < 8; i++) {
    const x = i * .079 - .281;
    crabParts.push(ellipsoid(x, .31 - Math.abs(x) * .14, Math.sin(i * 2.3) * .072, .026, .016, .026, ruddy, 0));
  }
  const leg = colored(new THREE.CylinderGeometry(.75, 1, 1, 6), (x,y) => dark.clone().lerp(ruddy, .45 + y * .37));
  const claw = join([
    ellipsoid(0,.04,.075,.135,.107,.15,ruddy),
    ellipsoid(-.073,.059,.191,.060,.058,.095,shell),
    ellipsoid(.069,.036,.175,.055,.045,.070,pale),
  ]);
  return { shell: join(crabParts), leg, claw };
}

function createBottomLife(scene, random) {
  const starMesh = starGeometry();
  const starSites = [[3.3,13.7,1.18],[-4.8,11.8,1.05],[6.4,9,.86],[1.1,4.0,.88],[-10,-3,.83],[13.9,-9,.94],[-23,21,.98],[18,35,1.1],[29,-9,1.02],[3,-19,.92],[-19,-27,.78],[32,29,.85],[6,33,.91]];
  for (const [x, z, size] of starSites) {
    const star = new THREE.Mesh(starMesh, shellMaterial);
    const h = seabedHeight(x, z);
    const normal = point(seabedHeight(x - .14, z) - seabedHeight(x + .14, z), .28, seabedHeight(x, z - .14) - seabedHeight(x, z + .14)).normalize();
    star.position.set(x, h + .03, z);
    star.scale.setScalar(size);
    star.quaternion.setFromUnitVectors(Y, normal).multiply(new THREE.Quaternion().setFromAxisAngle(Y, random() * Math.PI * 2));
    scene.add(star);
  }

  const model = makeCrabModel();
  const crabSites = [[-.9,13.9,1.15],[4.5,11.5,1.25],[-6,8.4,.90],[10.1,-.5,1.1],[-11.4,-1.7,1.14],[19.8,15,.88],[-24.4,17,1.0],[23.1,-28,.93],[2.3,-23,.83],[-10,31,1.08]];
  const crabs = crabSites.map(([x, z, size], index) => {
    const root = new THREE.Group();
    root.scale.setScalar(size);
    root.add(new THREE.Mesh(model.shell, shellMaterial));
    scene.add(root);
    const legs = [];
    const claws = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const upper = new THREE.Mesh(model.leg, shellMaterial);
        const lower = new THREE.Mesh(model.leg, shellMaterial);
        root.add(upper, lower);
        legs.push({ side, i, upper, lower });
      }
      const arm = new THREE.Mesh(model.leg, shellMaterial);
      const claw = new THREE.Mesh(model.claw, shellMaterial);
      root.add(arm, claw);
      claws.push({ side, arm, claw });
    }
    return { root, legs, claws, x, z, phase: index * 1.78 };
  });

  const from = point(0, 0, 0);
  const foot = point(0, 0, 0);
  const joint = point(0, 0, 0);
  const direction = point(0, 0, 0);
  function pose(mesh, a, b, width) {
    direction.subVectors(b, a);
    mesh.position.copy(a).lerp(b, .5);
    mesh.scale.set(width, direction.length(), width);
    mesh.quaternion.setFromUnitVectors(Y, direction.normalize());
  }

  return (time) => {
    for (const crab of crabs) {
      const cycle = time * .22 + crab.phase;
      const x = crab.x + Math.sin(cycle) * .95;
      const z = crab.z + Math.cos(cycle) * .43;
      crab.root.position.set(x, seabedHeight(x, z) + .025, z);
      crab.root.rotation.y = .5 * Math.sin(cycle + .22);
      const gait = time * 7 + crab.phase;
      for (const { side, i, upper, lower } of crab.legs) {
        const step = Math.sin(gait + i * 2.1 + side);
        from.set(side * .29, .16, .118 - i * .082);
        joint.set(side * (.48 - i * .013), .165 + Math.max(0, step) * .048, .17 - i * .115 + step * .046);
        foot.set(side * (.63 - i * .025), .017 + Math.max(0, step) * .10, .18 - i * .14 + step * .090);
        pose(upper, from, joint, .034);
        pose(lower, joint, foot, .024);
      }
      for (const { side, arm, claw } of crab.claws) {
        from.set(side * .21, .145, .195);
        joint.set(side * (.37 + Math.sin(gait * .48 + side) * .045), .16 + Math.cos(gait * .35 + side) * .046, .355);
        pose(arm, from, joint, .048);
        claw.position.copy(joint);
        claw.rotation.y = -side * (.36 + Math.sin(gait * .52) * .13);
        claw.scale.set(side < 0 ? -1.02 : 1, 1, side < 0 ? 1.09 : .89);
      }
    }
  };
}

export function createLife(scene, obstacles) {
  const random = Math.random;
  const updateFish = createFish(scene, obstacles, random);
  const updateBottom = createBottomLife(scene, random);
  return (dt, time) => {
    updateFish(dt, time);
    updateBottom(time);
  };
}
