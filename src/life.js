import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_SIZE, WATER_LEVEL, randomSource, seabedHeight } from './reef.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const color = (value) => new THREE.Color(value);
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = point(0, 1, 0);
const SLAGJAW = 0;
const BLISTERBACK = 1;
const RIBWORM = 2;

export const fishSpecies = [
  {
    name: 'Slagjaw', note: 'Crooked underbite · hunts alone', swatch: 'linear-gradient(150deg,#444529,#909253 55%,#a09870)',
    body: '#88894d', accent: '#463345', belly: '#b4a378', fin: '#4e4c30', length: 3.3, speed: .81,
    swim: {
      routeRise: .47, flutter: .5, minimumSpeed: .34, velocityResponse: 1.18, turnResponse: 2.2, turnLimit: .52,
      pitchScale: .57, bodySway: .045, roll: .13, tailFrequency: 3.1, tailSwing: .35, tailGlide: .61,
    },
  },
  {
    name: 'Blisterback', note: 'Cloudy eye clusters · ragged dorsal spines', swatch: 'linear-gradient(150deg,#462a43,#765470 55%,#ab867a)',
    body: '#89617d', accent: '#4a293b', belly: '#a98672', fin: '#58374f', length: 2.09, speed: 1.28,
  },
  {
    name: 'Ribworm', note: 'Exposed ribs · schools in fits and starts', swatch: 'repeating-linear-gradient(105deg,#8f654c 0 5px,#44342b 5px 8px)',
    body: '#8c644a', accent: '#4b352a', belly: '#ac9978', fin: '#5f4740', length: 1.56, speed: 1.85,
    formation: .88, separationRadius: .87,
  },
];

export const bottomSpecies = [
  { name: 'Red reef crab', note: 'Mottled shell · sandy ledges', swatch: '#9b604c' },
  { name: 'Cushion starfish', note: 'Five rounded arms · seafloor', swatch: '#9e7f7d' },
];

const bodyMaterial = new THREE.MeshPhongMaterial({
  vertexColors: true, side: THREE.DoubleSide, shininess: 18, specular: 0x514233,
});
const shellMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 19, specular: 0x514033 });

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

function fin(outline, base, edge, triangulate = false) {
  const indices = [];
  if (triangulate) {
    const contour = outline.map(([x, y]) => new THREE.Vector2(x, y));
    indices.push(...THREE.ShapeUtils.triangulateShape(contour, []).flat());
  } else {
    for (let i = 1; i < outline.length - 1; i++) indices.push(0, i, i + 1);
  }
  return solidSurface(outline.flat(), indices, (x, y, z) => {
    const striation = .5 + .5 * Math.sin(x * 93 + y * 40 - z * 23);
    return base.clone().lerp(edge, smoothstep(striation, .36, 1) * .56);
  });
}

function fishBody(stations, distort, tint) {
  const rings = 54;
  const sides = 28;
  const vertices = [];
  const faces = [];
  const profile = new THREE.CatmullRomCurve3(stations.map(([, top, bottom, width]) => point(top, bottom, width)));
  const section = point(0, 0, 0);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const along = t * (stations.length - 1);
    const station = Math.min(Math.floor(along), stations.length - 2);
    const x = lerp(stations[station][0], stations[station + 1][0], along - station);
    profile.getPoint(t, section);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * Math.PI * 2;
      const up = Math.cos(a);
      const middle = (section.x + section.y) * .5;
      const lobe = 1 + distort * Math.sin(a * 3 + x * 11) * Math.sin(t * Math.PI);
      const y = middle + up * (section.x - middle) * lobe;
      const z = Math.sin(a) * section.z * lobe + distort * .35 * Math.sin(t * Math.PI * 2);
      vertices.push(x, y, z);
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

const shapes = [
  {
    stations: [[-.59,.048,-.047,.048],[-.43,.10,-.10,.088],[-.19,.26,-.205,.165],
      [.05,.32,-.26,.225],[.25,.284,-.222,.239],[.41,.195,-.183,.196],[.51,.087,-.128,.096],[.52,.019,-.064,.012]],
    distort: .14,
    dorsal: [[-.44,.07,0],[-.30,.29,0],[-.26,.23,0],[-.19,.42,0],[-.11,.36,0],[-.04,.51,0],
      [.01,.39,0],[.062,.43,0],[.12,.29,0]],
    tail: [[.03,.04,0],[-.17,.15,.018],[-.31,.27,.043],[-.34,.115,.060],[-.30,.065,.052],
      [-.39,-.02,.057],[-.24,-.09,.016],[-.19,-.18,-.021],[-.05,-.067,0]],
  },
  {
    stations: [[-.59,.036,-.043,.031],[-.43,.12,-.09,.065],[-.29,.26,-.20,.118],[-.12,.36,-.279,.153],
      [.06,.32,-.30,.189],[.22,.22,-.287,.170],[.36,.12,-.20,.12],[.47,.024,-.123,.053],[.48,-.028,-.059,.009]],
    distort: .23,
    dorsal: [[-.50,.05,0],[-.45,.24,0],[-.37,.22,.014],[-.39,.45,.034],[-.28,.36,0],[-.27,.60,.037],
      [-.16,.41,.05],[-.135,.66,.07],[-.059,.46,.07],[-.015,.52,.08],[.056,.29,0],[.14,.24,0]],
    tail: [[.031,.034,0],[-.16,.13,.019],[-.37,.33,.035],[-.29,.14,.018],[-.38,.106,.019],
      [-.18,.010,0],[-.38,-.25,-.035],[-.30,-.12,-.013],[-.17,-.17,-.011],[.035,-.038,0]],
  },
  {
    stations: [[-.59,.027,-.026,.025],[-.44,.049,-.031,.040],[-.25,.049,-.092,.064],[-.04,.097,-.085,.081],
      [.17,.12,-.107,.094],[.32,.105,-.097,.071],[.46,.055,-.067,.051],[.54,.006,-.046,.041],[.58,-.008,-.026,.008]],
    distort: .115,
    dorsal: [[-.52,.032,0],[-.42,.126,.01],[-.38,.080,.018],[-.25,.176,.04],[-.20,.106,.029],[-.11,.145,.015],
      [-.09,.090,0],[.04,.14,0],[.10,.092,0]],
    tail: [[.032,.03,0],[-.24,.11,.03],[-.41,.095,.038],[-.49,.031,.065],[-.36,.003,.028],
      [-.42,-.081,.027],[-.19,-.047,.004],[.03,-.028,0]],
  },
];

function fishGeometry(species, index) {
  const shape = shapes[index];
  const skin = color(species.body);
  const accent = color(species.accent);
  const belly = color(species.belly);
  const membrane = color(species.fin);
  const bone = color('#ccc5a1');
  const pupil = color('#231915');
  const wound = color('#391f2c');
  const details = [];

  const body = fishBody(shape.stations, shape.distort, (x, y, z) => {
    const cell = Math.sin(x * 33 + z * 17) * Math.cos(y * 43 - x * 10)
      + .45 * Math.sin(x * 71 - y * 81 + z * 42);
    const discoloration = smoothstep(cell, -.33, .82) * .58;
    const tint = skin.clone().lerp(belly, smoothstep(-y, 0, .24) * .72).lerp(accent, discoloration);
    for (let i = 0; i < 3; i++) {
      const gill = Math.abs(x - (.17 - i * .041 + (y + .03) ** 2 * 1.4 + z * .08));
      tint.lerp(wound, (1 - smoothstep(gill, .002, .016)) * (1 - smoothstep(Math.abs(y + .04), .045, .15)) * .68);
    }
    if (index === RIBWORM) {
      const rib = smoothstep(Math.cos(x * 72 + y * 34 + Math.abs(z) * 18), .2, .96);
      tint.lerp(bone, rib * (1 - smoothstep(x, .16, .32)) * .57);
    }
    return tint.multiplyScalar(.94 + .16 * Math.sin(x * 97 - z * 28) * Math.cos(y * 69));
  });

  const eye = (x, y, z, size, cloudiness) => {
    const side = Math.sign(z);
    details.push(
      ellipsoid(x, y, z, size * 1.19, size * 1.16, size * .70, wound, 2),
      ellipsoid(x, y, z + side * size * .24, size, size, size * .73, bone.clone().lerp(belly, .28), 2),
      ellipsoid(x + size * .24, y - size * .18, z + side * size * .90,
        size * .47, size * .50, size * .16, pupil.clone().lerp(bone, cloudiness)),
    );
  };
  details.push(fin(shape.dorsal, membrane, skin, true));

  if (index === SLAGJAW) {
    eye(.30, .095, -.211, .102, .19);
    eye(.29, .138, .198, .062, .05);
    eye(.41, .086, .153, .037, .52);
    const jawShade = (x, y, z) => belly.clone().lerp(wound, .18 + .34 * Math.abs(Math.sin(z * 48 + x * 21)));
    details.push(
      ellipsoid(.478, -.07, -.02, .100, .091, .158, pupil, 2),
      ellipsoid(.464, -.162, -.017, .155, .061, .173, jawShade, 2),
      ellipsoid(.486, .024, -.014, .091, .054, .132, jawShade, 2),
      fin([[.014,-.123,-.19],[-.24,-.28,-.46],[-.18,-.206,-.37],[-.31,-.23,-.38],[-.21,-.13,-.27]], membrane, belly),
      fin([[-.012,-.091,.20],[-.25,-.14,.34],[-.22,-.08,.30],[-.05,-.015,.169]], membrane, skin),
    );
    for (const [x, y, z, radius] of [[-.12,.163,-.207,.040],[-.17,.11,-.192,.032],[-.08,.13,-.224,.021],
      [.035,-.132,-.211,.037],[-.06,.196,.18,.034],[.16,-.073,.210,.025]]) {
      details.push(ellipsoid(x, y, z, radius, radius * .85, radius * .41,
        (bx, by, bz) => wound.clone().lerp(belly, .22 + .23 * Math.sin(bx * 43 + by * 30 - bz * 40))));
    }
    for (let i = 0; i < 9; i++) {
      const z = -.149 + i * .035;
      const upper = i % 3 === 1;
      const length = .033 + .046 * (.5 + .5 * Math.sin(i * 6.4));
      details.push(colored(new THREE.ConeGeometry(.011 + i % 3 * .003, length, 7)
        .rotateX(upper ? Math.PI + z : z * 2).rotateZ(-.24 + i * .032)
        .translate(.595 - Math.abs(z) * .39, upper ? -.012 : -.107, z), bone));
    }
  } else if (index === BLISTERBACK) {
    eye(.27, .068, -.154, .107, .83);
    eye(.29, .052, .117, .071, .52);
    eye(.12, .156, .162, .054, .29);
    eye(.182, .13, .166, .033, .08);
    details.push(
      ellipsoid(.415, -.102, .004, .11, .065, .073, wound, 2),
      ellipsoid(.427, -.15, -.008, .088, .034, .083, belly),
      fin([[.018,-.10,-.15],[-.22,-.34,-.32],[-.23,-.21,-.285],[-.38,-.269,-.29],[-.25,-.11,-.235]], membrane, skin),
      fin([[-.035,-.113,.17],[-.24,-.34,.34],[-.19,-.20,.28],[-.32,-.21,.255]], membrane, bone),
    );
    for (const [x, y, z, radius] of [[-.19,.20,-.13,.091],[-.05,.269,-.091,.062],[-.28,.152,-.117,.037],
      [-.14,.116,.18,.070],[-.21,.060,.183,.046],[-.04,.074,.180,.051],[.075,-.19,-.128,.074]]) {
      details.push(ellipsoid(x, y, z, radius * 1.1, radius, radius * .76,
        (bx, by, bz) => wound.clone().lerp(belly, .38 + .23 * Math.sin(bx * 42 + by * 27 - bz * 36))));
    }
  } else {
    eye(.39, .028, -.058, .051, .37);
    eye(.307, .058, .068, .040, .75);
    details.push(
      ellipsoid(.479, -.039, .001, .112, .036, .049, wound),
      fin([[.221,-.069,0],[.48,-.13,.01],[.58,-.067,.012],[.45,-.098,0],[.30,-.053,0]], membrane, bone, true),
      fin([[.095,-.039,-.065],[-.12,-.18,-.23],[-.10,-.115,-.17],[-.30,-.17,-.15],[-.09,-.047,-.081]], membrane, bone),
      fin([[.014,-.038,.077],[-.26,-.19,.181],[-.14,-.103,.121],[-.20,-.11,.110]], membrane, belly),
    );
  }

  return { body: join([body, ...details]), tail: join([fin(shape.tail, membrane, belly, true)]) };
}

const swimPlans = [
  // Species, population, origin, bearing, route length and width, then optional shoal spacing and starting phase.
  [SLAGJAW, 1, [.04, 8.4, 13.0], -.41, 8.6, 5.4, 1, 0],
  [BLISTERBACK, 4, [4.5, 7.03, 10.1], 2.62, 9, 5.1, .83, 0],
  [RIBWORM, 12, [-4.9, 11.25, 7.8], .11, 13.8, 7.3, 1.02, 0],
  [BLISTERBACK, 8, [-11.9, 6.6, -1.9], -.53, 9, 5.7, 1.11],
  [RIBWORM, 16, [7.3, 10, -7.8], .31, 13, 8, 1.16],
  [SLAGJAW, 1, [8.5, 5.8, -5.1], 1.04, 9.6, 5.7],
  [SLAGJAW, 1, [-16.4, 5.9, -17.1], 2.55, 7.8, 4.4],
  [RIBWORM, 14, [-15, 9.5, -15], -.65, 14, 7, 1.26],
  [BLISTERBACK, 11, [-24, 8.4, 18], 1.88, 14, 7, 1.22],
  [BLISTERBACK, 8, [22, 8.1, -18], .85, 11, 8, 1.08],
  [RIBWORM, 16, [25, 12.9, 22], 2.63, 13, 6, 1.06],
  [BLISTERBACK, 9, [-16, 5.6, 32], -.60, 11, 7.5, 1.27],
  [RIBWORM, 12, [-12, 9.2, -32], -1.52, 13, 5, 1.18],
  [SLAGJAW, 1, [26.8, 6.1, -22], -.78, 9.8, 7.1],
  [SLAGJAW, 1, [-28, 6.1, 24.5], -1.25, 8.7, 4.6],
  [SLAGJAW, 1, [13.6, 6.3, 33], .22, 8.9, 5.1],
];

const schoolSwim = {
  routeRise: .88, flutter: 1.65, minimumSpeed: .43, velocityResponse: 2.4, turnResponse: 5, turnLimit: 2.8,
  pitchScale: .88, bodySway: .105, roll: .24, tailSwing: .59, tailGlide: .37,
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
    const total = swimPlans.filter(([kind]) => kind === index).reduce((sum, [, count]) => sum + count, 0);
    const body = new THREE.InstancedMesh(model.body, bodyMaterial, total);
    const tail = new THREE.InstancedMesh(model.tail, bodyMaterial, total);
    for (const mesh of [body, tail]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    return { body, tail, next: 0 };
  });

  const groups = swimPlans.map(([kind, count, start, bearing, along, across, spacing = 1, phase]) => {
    const species = fishSpecies[kind];
    const batch = batches[kind];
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
      startPhase: phase ?? lerp(-.55, .55, random()),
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
        for (const obstacle of obstacles) {
          if (position.y > obstacle.y + obstacle.height + .8) continue;
          const dx = position.x - obstacle.x;
          const dz = position.z - obstacle.z;
          const range = obstacle.radius + 1.1;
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

        const spasm = Math.sin(time * 1.7 + fish.phase);
        const beat = time * group.tailFrequency + fish.phase + spasm * .72;
        bodyTransform.position.copy(fish.position);
        // The model faces local +X, so roll tips the fish around that axis.
        bodyTransform.rotation.set(spasm * swim.roll, fish.yaw + Math.sin(beat) * swim.bodySway, fish.pitch, 'YXZ');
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
  const salmon = color('#8f595c');
  const gold = color('#ba9783');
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
  const shell = color('#75443a');
  const ruddy = color('#a5664e');
  const pale = color('#b59a70');
  const dark = color('#4a3230');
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
  const random = randomSource(9137);
  const updateFish = createFish(scene, obstacles, random);
  const updateBottom = createBottomLife(scene, random);
  return (dt, time) => {
    updateFish(dt, time);
    updateBottom(time);
  };
}
