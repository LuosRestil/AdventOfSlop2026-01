import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_SIZE, WATER_LEVEL, randomSource, seabedHeight } from './reef.js';

const { clamp, lerp } = THREE.MathUtils;
const color = (value) => new THREE.Color(value);
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = point(0, 1, 0);

export const fishSpecies = [
  { name: 'Blue tang', note: 'Cobalt body · yellow tail', swatch: 'linear-gradient(100deg,#f5d957 25%,#304c9f 26%,#57b4fb)', body: '#4b91ed', accent: '#202451', fin: '#243b81', tail: '#f2c83a', length: 1.35, profile: .258, width: .108, speed: 1.84, fork: .09 },
  { name: 'Lyretail anthias', note: 'Coral-orange body · forked tail', swatch: 'linear-gradient(110deg,#e26da6,#f7a350 80%)', body: '#fb9a5d', accent: '#d74c82', fin: '#ec805b', tail: '#ed6d8d', length: 1.0, profile: .174, width: .087, speed: 2.16, fork: .16 },
  { name: 'Clownfish', note: 'Orange body · white bands', swatch: 'repeating-linear-gradient(95deg,#f58c45 0 6px,#fff0dd 6px 10px)', body: '#fa812c', accent: '#282230', fin: '#d95c27', tail: '#ef863d', length: .93, profile: .211, width: .127, speed: 1.46, fork: -.04 },
  { name: 'Yellow tang', note: 'Golden body · tall dorsal fin', swatch: '#f5dc60', body: '#f4d343', accent: '#dca63b', fin: '#f8db51', tail: '#f3d341', length: 1.24, profile: .28, width: .101, speed: 1.79, fork: .045 },
  { name: 'Sergeant major', note: 'Silver body · dark vertical bars', swatch: 'repeating-linear-gradient(95deg,#a9d2ce 0 5px,#284b64 5px 7px)', body: '#aecbcc', accent: '#273a54', fin: '#799faa', tail: '#9dc5c3', length: 1.13, profile: .227, width: .114, speed: 2.0, fork: .115 },
];

export const bottomSpecies = [
  { name: 'Red reef crab', note: 'Rust-red shell · sandy ledges', swatch: '#d97756' },
  { name: 'Cushion starfish', note: 'Five rounded arms · seafloor', swatch: '#ed9968' },
];

const bodyMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 34, specular: 0x52626a });
const shellMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 31, specular: 0x604540 });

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

function fin(outline, ribs, base, highlight) {
  const [root, ...edge] = outline;
  const vertices = [...root, ...edge.flat()];
  const indices = [];
  for (let i = 1; i < edge.length; i++) indices.push(0, i, i + 1);
  return solidSurface(vertices, indices, (x, y, z, i) => {
    const tint = base.clone().lerp(highlight, i === 0 ? .48 : (ribs[i - 1] ?? .28));
    return tint;
  });
}

function fishGeometry(species, index) {
  const vertices = [];
  const faces = [];
  const rings = 48;
  const sides = 20;
  const tint = color(species.body);
  const dark = color(species.accent);
  const white = color('#fff1d4');
  const top = color(species.fin);
  const tailTint = color(species.tail);

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const x = - .59 + t * 1.14;
    const mantle = .106 + .89 * Math.pow(Math.sin(Math.PI * t), .83) * (.66 + .55 * t);
    const taper = i === rings ? .035 : mantle;
    for (let j = 0; j < sides; j++) {
      const a = j / sides * Math.PI * 2;
      const y = Math.cos(a) * species.profile * taper * (Math.cos(a) > 0 ? 1 : .86);
      const z = Math.sin(a) * species.width * taper;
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

  const body = solidSurface(vertices, faces, (x, y, z) => {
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
    } else {
      mix.lerp(dark, Math.max(0, normalized) * .41);
    }
    const pattern = Math.sin(x * 122 + Math.cos(normalized * 63) * 1.6) * Math.sin(normalized * 58) * .035;
    return mix.multiplyScalar(.97 + pattern + Math.min(.05, Math.abs(z) * .50));
  });
  const h = species.profile;
  const largeDorsal = index === 3 || index === 0 ? 1.57 : 1.27;
  const back = fin([[-.045,h*.70,0],[.38,h*.68,0],[.19,h*largeDorsal,0],[.07,h*(largeDorsal-.10),0],[-.10,h*1.16,0],[-.32,h*.78,0],[-.49,h*.34,0]], [.43,.18,.48,.24,.26,.02], top, tint);
  const vent = fin([[-.12,-h*.60,0],[.14,-h*.61,0],[-.03,-h*1.16,0],[-.23,-h*1.04,0],[-.43,-h*.34,0]], [.40,.15,.38,.04], top, tint);
  const parts = [body, back, vent];
  for (const sign of [-1, 1]) {
    const w = species.width;
    parts.push(
      fin([[.16,-.027,sign*w*.78],[.20,-.025,sign*w*.81],[-.035,-h*.66,sign*w*1.66],[-.22,-h*.23,sign*w*1.63],[-.10,-.014,sign*w*1.31]], [.5,.10,.22,.58], top, tint),
      ellipsoid(.367, h*.25, sign*w*.64, .058, .059, .026, index === 2 ? color('#f4c18e') : color('#d7cf85')),
      ellipsoid(.379, h*.254, sign*w*.79, .039, .045, .021, color('#08171b')),
      ellipsoid(.389, h*.288, sign*w*.955, .013, .013, .008, color('#e5f4e8'), 0),
      ellipsoid(.515, -.013, sign*.035, .035, .009, .006, dark.clone().multiplyScalar(.49), 0),
    );
  }

  const fork = species.fork;
  const tail = fin([[.015,0,0],[.045,h*.17,0],[-.24,h*.92,0],[-.37,h*(index === 1 ? 1.28 : .96),0],[-.35+fork,h*.38,.012],[-.38+fork,0,.015],[-.36+fork,-h*.40,.012],[-.37,-h*(index === 1 ? 1.11 : .84),0],[-.22,-h*.75,0],[.025,-h*.16,0]],
    [.60,.48,.09,.55,.16,.58,.09,.39,.55], tailTint, white);
  if (index === 2) {
    const edge = fin([[-.27,0,.003],[-.34,h*.87,.004],[-.37,h*.96,.004],[-.42,0,.021],[-.37,-h*.84,.004],[-.32,-h*.69,.005]], [.20,.07,.04,.09,.10], dark, tailTint);
    return { body: join(parts), tail: join([edge, tail]) };
  }
  return { body: join(parts), tail: join([tail]) };
}

const schoolPlans = [
  // Species, size, starting point, bearing, route size along and across the bearing.
  [1, 21, [-2.0, 8.9, 3.2], -.09, 13, 8],
  [0, 13, [7.2, 7.45, 9.3], .30, 12, 7.7],
  [3, 11, [-6.4, 6.4, 11.6], -.62, 9, 5.7],
  [2, 9, [2.8, 4.75, 10.2], .63, 7, 4.5],
  [4, 19, [3.7, 11.55, -3.8], .20, 17, 7],
  [4, 17, [-15, 9.5, -15], -.65, 14, 7],
  [0, 12, [-24, 8.4, 18], 1.88, 14, 7],
  [3, 11, [22, 8.1, -18], .85, 11, 8],
  [1, 19, [25, 12.9, 22], 2.63, 13, 6],
  [2, 10, [-16, 5.6, 32], -.60, 11, 7.5],
  [3, 12, [-12, 9.2, -32], -1.52, 13, 5],
  [4, 13, [26, 11.6, 29], -2.01, 13, 8],
  [2, 8, [22, 5.5, -31], 1.5, 9, 7],
];

function schoolTarget(school, time) {
  const phase = time * school.rate;
  const a = Math.sin(phase);
  const b = Math.cos(phase);
  school.target.copy(school.start)
    .addScaledVector(school.forward, a * school.along)
    .addScaledVector(school.cross, (b - 1) * school.across);
  const margin = HALF_SIZE - 5;
  school.target.x = clamp(school.target.x, -margin, margin);
  school.target.z = clamp(school.target.z, -margin, margin);
  school.target.y += Math.sin(phase * 2) * .77;
  school.heading.copy(school.forward).multiplyScalar(b * school.along)
    .addScaledVector(school.cross, -a * school.across).normalize();
}

function closestApproach(offset, relativeVelocity, horizon) {
  const time = clamp(-offset.dot(relativeVelocity) / Math.max(.001, relativeVelocity.lengthSq()), 0, horizon);
  return offset.addScaledVector(relativeVelocity, time);
}

function steerSchoolsApart(schools, offset, relativeVelocity) {
  for (const school of schools) {
    school.center.set(0, 0, 0);
    school.velocity.set(0, 0, 0);
    school.avoidance.set(0, 0, 0);
    school.nearby.length = 0;
    for (const fish of school.fish) {
      school.center.add(fish.position);
      school.velocity.add(fish.velocity);
    }
    school.center.divideScalar(school.fish.length);
    school.velocity.divideScalar(school.fish.length);
    school.radius = 0;
    for (const fish of school.fish) {
      school.radius = Math.max(school.radius, school.center.distanceToSquared(fish.position));
    }
    school.radius = Math.sqrt(school.radius);
  }

  for (let i = 0; i < schools.length; i++) {
    const first = schools[i];
    for (let j = i + 1; j < schools.length; j++) {
      const second = schools[j];
      offset.subVectors(first.center, second.center);
      if (offset.lengthSq() < (first.radius + second.radius + 4) ** 2) {
        first.nearby.push(second);
        second.nearby.push(first);
      }

      // Schools can pass above one another with less room than they need side by side.
      offset.y *= 1.65;
      relativeVelocity.subVectors(first.velocity, second.velocity);
      relativeVelocity.y *= 1.65;
      closestApproach(offset, relativeVelocity, 2.4);
      const clearance = 3.4 + (first.fish.length + second.fish.length) * .062;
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

function createSchools(scene, obstacles, random) {
  const batches = fishSpecies.map((species, index) => {
    const model = fishGeometry(species, index);
    const total = schoolPlans.filter(([kind]) => kind === index).reduce((sum, plan) => sum + plan[1], 0);
    const body = new THREE.InstancedMesh(model.body, bodyMaterial, total);
    const tail = new THREE.InstancedMesh(model.tail, bodyMaterial, total);
    for (const mesh of [body, tail]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    return { body, tail, next: 0 };
  });

  const schools = schoolPlans.map(([kind, count, start, bearing, along, across]) => {
    const species = fishSpecies[kind];
    const batch = batches[kind];
    const school = {
      start: point(...start), forward: point(Math.cos(bearing), 0, Math.sin(bearing)),
      cross: point(-Math.sin(bearing), 0, Math.cos(bearing)),
      target: point(0, 0, 0), heading: point(0, 0, 0),
      center: point(0, 0, 0), velocity: point(0, 0, 0), avoidance: point(0, 0, 0),
      radius: 0, nearby: [],
      rate: species.speed * .82 / along, along, across, batch, species, fish: [],
    };
    for (let i = 0; i < count; i++) {
      const offset = point((random() - .5) * (2.6 + count * .15), (random() - .5) * (1.2 + count * .051), (random() - .5) * (1.7 + count * .074));
      const position = school.start.clone().addScaledVector(school.forward, offset.x).addScaledVector(school.cross, offset.z);
      position.y += offset.y;
      school.fish.push({
        index: batch.next++, offset, position,
        velocity: school.forward.clone().multiplyScalar(species.speed * (.84 + random() * .24)),
        nextVelocity: point(0, 0, 0),
        yaw: -bearing,
        pitch: 0,
        size: species.length * (.79 + random() * .45),
        phase: random() * Math.PI * 2,
      });
    }
    return school;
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
    const turnBlend = 1 - Math.exp(-dt * 7);
    steerSchoolsApart(schools, delta, relativeVelocity);
    for (const school of schools) {
      schoolTarget(school, time);
      localRight.crossVectors(school.heading, Y);
      school.avoidance.clampLength(0, 4.6);
      for (const fish of school.fish) {
        center.set(0, 0, 0);
        alignment.set(0, 0, 0);
        separation.set(0, 0, 0);
        let neighbors = 0;
        for (const other of school.fish) {
          if (fish === other) continue;
          delta.subVectors(other.position, fish.position);
          const distanceSquared = delta.lengthSq();
          if (distanceSquared > 17) continue;
          center.add(other.position);
          alignment.add(other.velocity);
          neighbors++;
          if (distanceSquared < 1.18) separation.addScaledVector(delta, -1 / Math.max(.13, distanceSquared));
        }

        const flutter = time * 1.6 + fish.phase;
        target.copy(school.target).addScaledVector(school.heading, fish.offset.x)
          .addScaledVector(localRight, fish.offset.z + Math.sin(flutter) * .15);
        target.y += fish.offset.y + Math.cos(flutter * .89) * .22;
        move.subVectors(target, fish.position).multiplyScalar(.87).addScaledVector(school.heading, school.species.speed * .91);
        move.add(school.avoidance);
        if (neighbors) {
          center.multiplyScalar(1 / neighbors).sub(fish.position);
          alignment.multiplyScalar(1 / neighbors);
          move.addScaledVector(center, .085).addScaledVector(alignment, .13).addScaledVector(separation, .75);
        }

        // Fish on the edges of two schools react to their nearest paths as well.
        neighborAvoidance.set(0, 0, 0);
        for (const nearby of school.nearby) {
          for (const other of nearby.fish) {
            delta.subVectors(fish.position, other.position);
            if (delta.lengthSq() > 16) continue;
            relativeVelocity.subVectors(fish.velocity, other.velocity);
            closestApproach(delta, relativeVelocity, .78);
            const clearance = .64 + (fish.size + other.size) * .26;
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
        move.clampLength(.6, school.species.speed * 1.62);
        fish.nextVelocity.copy(fish.velocity).lerp(move, 1 - Math.exp(-dt * 2.6));
      }
    }

    // Finish all steering before any school commits its new positions.
    for (const school of schools) {
      for (const fish of school.fish) {
        fish.velocity.copy(fish.nextVelocity);
        fish.position.addScaledVector(fish.velocity, dt);
        fish.position.x = clamp(fish.position.x, -HALF_SIZE + 1, HALF_SIZE - 1);
        fish.position.z = clamp(fish.position.z, -HALF_SIZE + 1, HALF_SIZE - 1);
        fish.position.y = clamp(fish.position.y, seabedHeight(fish.position.x, fish.position.z) + .77, WATER_LEVEL - 1);
        const { x, y, z } = fish.velocity;
        const horizontalSpeed = Math.hypot(x, z);
        if (horizontalSpeed > .002) {
          const headingChange = Math.atan2(-z, x) - fish.yaw;
          fish.yaw += Math.atan2(Math.sin(headingChange), Math.cos(headingChange)) * turnBlend;
        }
        fish.pitch = lerp(fish.pitch, Math.atan2(y, horizontalSpeed), turnBlend);

        const beat = time * (6.9 + school.species.speed) + fish.phase;
        bodyTransform.position.copy(fish.position);
        // The model faces local +X. World yaw and local pitch keep its dorsal side up.
        bodyTransform.rotation.set(0, fish.yaw + Math.sin(beat) * .080, fish.pitch, 'YXZ');
        bodyTransform.scale.setScalar(fish.size);
        bodyTransform.updateMatrix();
        school.batch.body.setMatrixAt(fish.index, bodyTransform.matrix);

        tailTransform.position.copy(tailOffset).multiplyScalar(fish.size).applyQuaternion(bodyTransform.quaternion).add(fish.position);
        steering.setFromAxisAngle(Y, Math.sin(beat - .65) * .48);
        tailTransform.quaternion.copy(bodyTransform.quaternion).multiply(steering);
        tailTransform.scale.setScalar(fish.size);
        tailTransform.updateMatrix();
        school.batch.tail.setMatrixAt(fish.index, tailTransform.matrix);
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
  const random = randomSource(59062);
  const updateSchools = createSchools(scene, obstacles, random);
  const updateBottom = createBottomLife(scene, random);
  return (dt, time) => {
    updateSchools(dt, time);
    updateBottom(time);
  };
}
