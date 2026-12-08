import * as THREE from 'three';
import { addDebris } from './debris.js';

export const HALF_SIZE = 50;
export const WATER_LEVEL = 20;

const { clamp, lerp } = THREE.MathUtils;
const Y = new THREE.Vector3(0, 1, 0);

export function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const reefSites = [
  [-9, 11, 4.3], [9, 6, 4.7], [-12, -6, 5.2], [13, -11, 5.0],
  [-5, -19, 4], [4, -28, 5.2], [-24, 22, 5], [20, 21, 4.5],
  [-27, -2, 5], [31, -7, 7], [-28, -25, 6], [25, -30, 5],
  [-33, 38, 6], [18, 39, 5], [38, 20, 6], [40, 38, 4],
  [-5, 33, 4], [-39, -42, 5], [0, -43, 4.8], [36, -43, 4.5],
  [-43, 12, 4], [42, -20, 5],
];

export function seabedHeight(x, z) {
  let height = 1.02 + .48 * Math.sin(x * .204 + z * .06)
    + .35 * Math.cos(z * .32 - x * .055)
    + .22 * Math.sin((x - z) * .48);
  for (const [sx, sz, radius] of reefSites) {
    const distanceSquared = (x - sx) ** 2 + (z - sz) ** 2;
    if (distanceSquared < radius ** 2 * 4) height += 1.24 * Math.exp(-distanceSquared / (radius ** 2 * .72));
  }
  return Math.max(.24, height);
}

function sandMaterial(time) {
  const material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 11, specular: 0x39514c });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.reefTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 reefPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nreefPosition=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float reefTime;
        varying vec3 reefPosition;
        float sandHash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float sandNoise(vec2 p) {
          vec2 i=floor(p), f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(sandHash(i),sandHash(i+vec2(1,0)),f.x),
                     mix(sandHash(i+vec2(0,1)),sandHash(i+vec2(1,1)),f.x),f.y);
        }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=reefPosition.xz;
        float grain = sandNoise(p * 13.);
        float bed = sandNoise(p * .32) * .6 + sandNoise(p * 1.2) * .26 + sandNoise(p * 4.1) * .14;
        float muck = smoothstep(.39, .66, bed);
        float edgeFade = 1. - smoothstep(13., 44., vViewPosition.z);
        diffuseColor.rgb *= .82 + grain * .36 * edgeFade;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.053,.025,.047) * (.74 + grain * .45), muck * .80);
        float oilEdge = (1. - smoothstep(.023,.096,abs(bed - .55))) * sandNoise(p * .7);
        float sheen = .56 + .44 * sin(p.x * .72 + p.y * .53 + reefTime * .48);
        diffuseColor.rgb += vec3(.035,.025,.018) * oilEdge * sheen * edgeFade;
      `);
  };
  return material;
}

function addSand(scene, time) {
  const geometry = new THREE.PlaneGeometry(HALF_SIZE * 2, HALF_SIZE * 2, 180, 180);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const tone = new THREE.Color();
  const silt = new THREE.Color('#77604b');
  const sediment = new THREE.Color('#575137');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    position.setY(i, seabedHeight(x, z));
    const mix = .30 + .19 * Math.sin(x * .28 + z * .2) * Math.cos(z * .25)
      + .14 * Math.sin(x * .7 + Math.cos(z * .44));
    tone.copy(silt).lerp(sediment, mix).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  scene.add(new THREE.Mesh(geometry, sandMaterial(time)));
}

function addWater(scene, time) {
  const mist = new THREE.Color('#4d563a');
  scene.fog = new THREE.FogExp2(mist, .059);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(92, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { reefTime: time, mist: { value: mist } },
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader: `
        uniform float reefTime;
        uniform vec3 mist;
        varying vec3 direction;
        void main() {
          vec3 d=normalize(direction);
          vec3 light=normalize(vec3(.18,.51,-.84));
          float sun=max(0.,dot(d,light));
          float height=smoothstep(-.26,.84,d.y);
          float dark=smoothstep(-.55,-.05,d.y);
          vec3 color=mix(vec3(.028,.016,.027),mist,dark);
          color=mix(color,vec3(.175,.181,.082),height*.70);
          color+=vec3(.126,.112,.036)*pow(sun,9.)*height;
          float bearing=atan(d.x-light.x*.47, -d.z+.06);
          float wave=sin(bearing*37.+d.y*7.+reefTime*.27)+.62*sin(bearing*63.-d.y*6.-reefTime*.22);
          float shafts=pow(clamp(wave*.62,0.,1.),3.);
          float cloud=.5+.5*sin(d.x*22.+d.y*14.+sin(d.z*18.-d.x*12.));
          color=mix(color,vec3(.104,.058,.082),cloud*.22);
          color+=vec3(.078,.074,.028)*shafts*pow(sun,7.)*smoothstep(-.20,.56,d.y);
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: { reefTime: time },
      vertexShader: `
        varying vec3 world;
        void main() {
          world=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }
      `,
      fragmentShader: `
        uniform float reefTime;
        varying vec3 world;
        float water(vec2 p, float t) {
          vec2 q=p+vec2(sin(p.y*.85+t*.5),cos(p.x*1.12-t*.5))*.62;
          return sin(q.x*1.33+q.y*.87+t*.6)+sin(q.y*1.42-q.x*.55-t*.54)*.74
            +sin(q.x*1.7+q.y*1.45-t*.43)*.31;
        }
        void main() {
          vec2 p=world.xz;
          float t=reefTime;
          float waves=water(p,t);
          float dx=water(p+vec2(.07,0),t)-waves;
          float dz=water(p+vec2(0,.07),t)-waves;
          vec3 n=normalize(vec3(dx*5.,-1.,dz*5.));
          vec3 look=normalize(cameraPosition-world);
          float glimmer=pow(max(dot(reflect(normalize(vec3(.23,.88,-.42)),n),look),0.),8.);
          float lines=pow(1.-min(1.,abs(waves)),8.);
          float film=smoothstep(-.65,.9,sin(p.x*.31+p.y*.26+waves*.4)+sin(p.y*.62-p.x*.23)*.6);
          vec3 color=mix(vec3(.119,.132,.062),vec3(.122,.072,.098),film*.65);
          color+=vec3(.18,.145,.058)*(glimmer*.54+lines*.14);
          float range=distance(world,cameraPosition);
          float edge=max(abs(world.x),abs(world.z));
          float alpha=(1.-smoothstep(20.,69.,range))*(1.-smoothstep(43.,50.,edge));
          gl_FragColor=vec4(color,alpha*.75);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    }),
  );
  surface.position.y = WATER_LEVEL;
  scene.add(surface);

  // Weak shafts catch suspended silt as the viewer swims.
  const beams = new THREE.PlaneGeometry(1, 1);
  const beamMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { reefTime: time },
    vertexShader: `
      varying vec2 coords;
      varying vec3 world;
      void main() {
        coords=uv;
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader: `
      uniform float reefTime;
      varying vec2 coords;
      varying vec3 world;
      void main() {
        float axis=coords.x-.5+(1.-coords.y)*.11;
        float taper=mix(.43,.18,coords.y);
        float soft=exp(-pow(axis/taper,2.)*5.);
        soft*=smoothstep(0.,.24,coords.y)*(1.-smoothstep(.86,1.,coords.y));
        soft*=.67+.33*sin(reefTime*.65+world.x*.5+coords.y*18.);
        soft*=1.-smoothstep(18.,60.,distance(world,cameraPosition));
        gl_FragColor=vec4(.60,.56,.28,soft*.066);
      }
    `
  });
  const shafts = [];
  for (const [x, z, width, angle] of [[-15,-6,3,-.48],[-8,-14,5,-.35],[1,-17,5,-.29],[8,-13,4,-.5],[14,-20,6,-.34],[19,-7,4,-.36],[-25,17,5,-.53],[27,22,6,-.36],[5,32,5,-.28]]) {
    const shaft = new THREE.Mesh(beams, beamMaterial);
    shaft.position.set(x, 10, z);
    shaft.scale.set(width, 23, 1);
    scene.add(shaft);
    shafts.push({ shaft, angle });
  }

  return (camera) => {
    sky.position.copy(camera.position);
    for (const { shaft, angle } of shafts) {
      shaft.rotation.set(0, Math.atan2(camera.position.x - shaft.position.x, camera.position.z - shaft.position.z), angle, 'YXZ');
    }
  };
}

function stoneGeometry(seed) {
  const random = randomSource(seed);
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const rock = new THREE.Color('#50434a');
  const lichen = new THREE.Color('#666545');
  const tone = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const stretch = 1 + .21 * Math.sin(x * 8 + seed) * Math.cos(z * 5 - y * 3)
      + .095 * Math.sin(y * 13 + z * 9);
    position.setXYZ(i, x * stretch + y * .16, y * stretch, z * stretch);
    tone.copy(rock).lerp(lichen, clamp(.36 + y * .29 + Math.sin(x * 11 + z * 10) * .18 + random() * .13, 0, 1));
    tone.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function instances(scene, geometry, material, data) {
  if (!data.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, data.length);
  const transform = new THREE.Object3D();
  data.forEach(({ position, scale, rotation, color }, i) => {
    transform.position.copy(position);
    transform.scale.copy(scale);
    transform.quaternion.copy(rotation);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    if (color) mesh.setColorAt(i, color);
  });
  scene.add(mesh);
}

const at = (x, y, z) => new THREE.Vector3(x, y, z);
const angleY = (angle) => new THREE.Quaternion().setFromAxisAngle(Y, angle);

function addFlora(scene, time, shadows) {
  const random = randomSource(20932);
  const stones = [[], [], []];
  const obstacles = [];
  const branches = [];
  const buds = [];
  const spongeTubes = [];
  const leaves = { position: [], color: [], bend: [], index: [] };

  const rocks = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 10, specular: 0x3e3630 });
  const coral = new THREE.MeshPhongMaterial({ shininess: 8, specular: 0x4b4038 });
  const sponges = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, shininess: 9, specular: 0x453139 });
  const stoneColors = ['#b6a28f', '#bdaba3', '#888179', '#a898ab'];
  const coralColors = ['#cfc5a8', '#9e937e', '#b7ada3', '#7e6a77', '#b9ae89', '#cbc2b3', '#9c8590'];
  const kelpColors = ['#494524', '#5d582b', '#454226', '#656138', '#403442'];

  function stone(x, z, width, height, depth, prominent = false) {
    const y = seabedHeight(x, z);
    stones[Math.floor(random() * stones.length)].push({
      position: at(x, y + height * .22, z),
      scale: at(width, height, depth),
      rotation: angleY(random() * Math.PI * 2),
      color: new THREE.Color(stoneColors[Math.floor(random() * stoneColors.length)]),
    });
    if (width > .36) shadows.push({ x, z, width: width * 1.6, depth: depth * 1.6, alpha: prominent ? .57 : .36 });
    if (prominent) obstacles.push({ x, y: y + height * .22, z, radius: Math.max(width, depth) * .83, height: height * 1.13 });
  }

  function branch(from, to, radius, tint, collection = branches) {
    const direction = to.clone().sub(from);
    collection.push({
      position: from.clone().lerp(to, .5),
      scale: at(radius, direction.length(), radius),
      rotation: new THREE.Quaternion().setFromUnitVectors(Y, direction.normalize()),
      color: tint,
    });
  }

  function branchingCoral(x, z, size, palette, fan = false) {
    const base = at(x, seabedHeight(x, z) - .04, z);
    const tint = new THREE.Color(coralColors[palette]);
    const angle = random() * Math.PI * 2;
    const axis = at(Math.cos(angle), 0, Math.sin(angle));
    const side = at(-axis.z, 0, axis.x);
    const bareTip = tint.clone().lerp(new THREE.Color('#e1dbc0'), .61);
    const baseTint = tint.clone().lerp(new THREE.Color('#554b3b'), .57);

    function grow(start, end, depth, radius) {
      const stain = .5 + .5 * Math.sin(end.x * 9 + end.y * 5 + end.z * 12);
      const color = baseTint.clone().lerp(tint, .26 + .17 * (3 - depth) + stain * .3);
      branch(start, end, radius, color);
      const tipSize = radius * .72;
      if (depth > 0) buds.push({ position: end, scale: at(tipSize, tipSize, tipSize), rotation: angleY(0), color });
      else {
        buds.push({ position: end, scale: at(tipSize, tipSize * .46, tipSize), rotation: angleY(0), color: bareTip });
        return;
      }
      const truncated = Math.sin(end.x * 18 + end.z * 11) > .23;
      if (depth <= 2 && truncated) return;
      for (let i = 0; i < (depth === 3 ? 3 : 2); i++) {
        const reach = size * (.11 + depth * .069) * (.7 + random() * .57);
        const slope = fan ? (i % 2 ? -1 : 1) * (.63 + random() * .6) : Math.cos(random() * Math.PI * 2);
        const next = end.clone().addScaledVector(axis, slope * reach).addScaledVector(side, (random() - .5) * reach * (fan ? .15 : 1.85));
        next.y += reach * (.66 + random() * .69);
        grow(end, next, depth - 1, radius * (fan ? .66 : .68));
      }
    }

    const stems = fan ? 4 : 3 + Math.floor(random() * 2);
    for (let i = 0; i < stems; i++) {
      const spread = (i / (stems - 1) - .5) * size;
      const start = base.clone().addScaledVector(axis, spread * .15);
      const end = base.clone().addScaledVector(axis, spread * (fan ? .73 : .53))
        .addScaledVector(side, (random() - .5) * size * (fan ? .1 : .52))
        .addScaledVector(Y, size * (.28 + random() * .25));
      grow(start, end, 3, size * (fan ? .041 : .079));
    }
    shadows.push({ x, z, width: size * .53, depth: size * .48, alpha: .23 });
  }

  function sponge(x, z, size, palette) {
    const baseY = seabedHeight(x, z);
    const color = new THREE.Color(coralColors[palette]);
    const rotation = random() * 7;
    for (let i = 0; i < 6; i++) {
      const angle = rotation + i * 2.4;
      const reach = i ? size * (.12 + random() * .3) : 0;
      const from = at(x + Math.cos(angle) * reach, baseY - .05, z + Math.sin(angle) * reach);
      const end = from.clone().add(at(Math.cos(angle) * reach * .45, size * (.27 + random() * .65), Math.sin(angle) * reach * .45));
      branch(from, end, size * (.092 + random() * .052), color.clone().multiplyScalar(.76 + random() * .37), spongeTubes);
    }
    shadows.push({ x, z, width: size * .68, depth: size * .57, alpha: .28 });
  }

  function seaweed(x, z, size) {
    const y = seabedHeight(x, z) - .045;
    const baseColor = new THREE.Color(kelpColors[Math.floor(random() * kelpColors.length)]);
    const leafTip = new THREE.Color('#796143');
    const blades = 5 + Math.floor(random() * 5);
    for (let j = 0; j < blades; j++) {
      const angle = random() * Math.PI * 2;
      const length = size * (.53 + random() * .76);
      const width = length * (.055 + random() * .083);
      const lean = length * (.12 + random() * .49);
      const twist = random() * 1.4 - .7;
      const start = leaves.position.length / 3;
      const steps = 11;
      const c = new THREE.Color();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const spread = Math.pow(t, 1.46) * lean;
        const fray = 1 - Math.max(0, Math.sin(t * 34 + j * 3)) * t * .57;
        const taper = Math.pow(Math.sin(Math.PI * t), .68) * (1 - t * .37) * fray + .012;
        const phi = angle + twist * t + Math.sin(t * 3) * .27;
        for (let edge = -1; edge <= 1; edge++) {
          const offset = width * taper * edge;
          const rib = (1 - Math.abs(edge)) * taper * width * .24;
          const wave = Math.sin(t * 22 + j * 2) * width * .20 * t * Math.abs(edge);
          leaves.position.push(
            x + Math.cos(angle) * spread - Math.sin(phi) * offset + Math.cos(phi) * (rib + wave),
            y + t * length * (1 - t * .10) + wave * .61,
            z + Math.sin(angle) * spread + Math.cos(phi) * offset + Math.sin(phi) * (rib + wave),
          );
          c.copy(baseColor).lerp(leafTip, .12 + t * .33 + (j % 3) * .11).multiplyScalar((.50 + t * .56) * (edge === 0 ? 1.13 : .77 + random() * .20));
          leaves.color.push(c.r, c.g, c.b);
          leaves.bend.push(t * t * length);
        }
        if (i < steps) {
          const a = start + i * 3;
          leaves.index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
        }
      }
    }
  }

  for (let index = 0; index < reefSites.length; index++) {
    const [x, z, radius] = reefSites[index];
    stone(x, z, radius * .45, radius * .40, radius * .36, true);
    stone(x + radius * .32, z - radius * .28, radius * .39, radius * .55, radius * .31, true);
    stone(x - radius * .39, z + radius * .13, radius * .28, radius * .25, radius * .31, true);

    for (let i = 0; i < 14; i++) {
      const angle = i * 2.39996 + random() * .37;
      const reach = radius * (.67 + random() * .69);
      const px = x + Math.cos(angle) * reach;
      const pz = z + Math.sin(angle) * reach;
      const scale = (i % 4 === 0 ? 1.15 : .65) + random() * .63;
      if (i % 5 === 0) branchingCoral(px, pz, scale * 1.8, (index + i) % coralColors.length);
      else if (i % 5 === 2) branchingCoral(px, pz, scale * 1.63, (index + i + 2) % coralColors.length, true);
      else if (i % 5 === 3) sponge(px, pz, scale, (index + i + 5) % coralColors.length);
      else seaweed(px, pz, scale * 2.4);
      const rubble = .21 + random() * .55;
      stone(px + .63, pz - .38, rubble, rubble * .59, rubble * .88);
    }
  }

  // The entrance looks down an silt channel with reef structure on both sides.
  for (const [x, z, size, palette, fan] of [[-7.4,12.6,2.15,0,false],[-7.3,8.1,2.6,2,true],[6.2,11,2.7,5,false],[9.2,10.7,2.1,0,true],[4.8,3.4,1.8,4,false],[-4.6,4.3,1.55,3,true],[10,-1,2.2,2,true]]) {
    branchingCoral(x, z, size, palette, fan);
  }
  for (const [x, z, size] of [[-10.8,10.9,5.3],[-7,6,3.6],[7.45,9.3,4.75],[9.25,8.85,4.25],[11.5,3,3.9],[5.5,-4,2.8]]) seaweed(x, z, size);
  for (const [x, z, size, palette] of [[5.5,10,1.7,4],[-6,10.4,1.5,1],[6.7,12.6,1.28,3],[11,9.4,1.45,4]]) sponge(x, z, size, palette);

  for (let i = 0; i < 560; i++) {
    const x = (random() - .5) * 97;
    const z = (random() - .5) * 97;
    const size = .07 + Math.pow(random(), 2.8) * .42;
    stone(x, z, size, size * (.3 + random() * .55), size * (.63 + random() * .67));
    if (i < 100 && Math.sin(x * .4 + z * .2) > .17) seaweed(x, z, .44 + random() * .95);
  }

  stones.forEach((data, i) => instances(scene, stoneGeometry(i + 3), rocks, data));
  instances(scene, new THREE.CylinderGeometry(.62, 1, 1, 7), coral, branches);
  instances(scene, new THREE.IcosahedronGeometry(1, 1), coral, buds);

  const spongeProfile = [[.54,-.50],[.84,-.26],[.97,.17],[1,.43],[.91,.50],[.77,.48],[.70,.35],[.57,-.30],[.02,-.36]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  instances(scene, new THREE.LatheGeometry(spongeProfile, 12), sponges, spongeTubes);

  const kelp = new THREE.BufferGeometry();
  kelp.setAttribute('position', new THREE.Float32BufferAttribute(leaves.position, 3));
  kelp.setAttribute('color', new THREE.Float32BufferAttribute(leaves.color, 3));
  kelp.setAttribute('bend', new THREE.Float32BufferAttribute(leaves.bend, 1));
  kelp.setIndex(leaves.index);
  kelp.computeVertexNormals();
  const kelpMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 22, specular: 0x314230 });
  kelpMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.reefTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float bend; uniform float reefTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.x+=sin(position.z*.23+reefTime*1.36+position.y*.38)*bend*.161;
        transformed.z+=cos(position.x*.17+reefTime*1.03+position.y*.26)*bend*.125;
      `);
  };
  scene.add(new THREE.Mesh(kelp, kelpMaterial));
  return obstacles;
}

function addShadows(scene, stamps) {
  const coords = [];
  const marks = [];
  const indices = [];
  const strength = [];
  const steps = 7;
  for (const { x, z, width, depth, alpha } of stamps) {
    const offset = coords.length / 3;
    for (let j = 0; j <= steps; j++) {
      for (let i = 0; i <= steps; i++) {
        const px = x + (i / steps * 2 - 1) * width;
        const pz = z + (j / steps * 2 - 1) * depth;
        coords.push(px, seabedHeight(px, pz) + .024, pz);
        marks.push(i / steps * 2 - 1, j / steps * 2 - 1);
        strength.push(alpha);
        if (i < steps && j < steps) {
          const a = offset + j * (steps + 1) + i;
          indices.push(a, a + steps + 1, a + 1, a + 1, a + steps + 1, a + steps + 2);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  geometry.setAttribute('mark', new THREE.Float32BufferAttribute(marks, 2));
  geometry.setAttribute('strength', new THREE.Float32BufferAttribute(strength, 1));
  geometry.setIndex(indices);
  const shadow = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `
      attribute vec2 mark;
      attribute float strength;
      varying vec2 local;
      varying float alpha;
      varying float range;
      void main() {
        local=mark;
        alpha=strength;
        vec4 view=modelViewMatrix*vec4(position,1.);
        range=-view.z;
        gl_Position=projectionMatrix*view;
      }
    `,
    fragmentShader: `
      varying vec2 local;
      varying float alpha;
      varying float range;
      void main() {
        float shade=1.-smoothstep(.12,1.,length(local));
        gl_FragColor=vec4(.088,.059,.070,shade*alpha*(1.-smoothstep(11.,35.,range)));
      }
    `
  }));
  scene.add(shadow);
}

function addMotes(scene, time) {
  const random = randomSource(1749);
  const positions = [];
  const seeds = [];
  for (let i = 0; i < 2300; i++) {
    positions.push((random() - .5) * 99, random() * 19 + .4, (random() - .5) * 99);
    seeds.push(random());
  }
  for (let i = 0; i < 450; i++) {
    const x = (random() - .5) * 24;
    const z = 2 + random() * 24;
    positions.push(x, seabedHeight(x, z) + .3 + random() ** 1.8 * 11, z);
    seeds.push(random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { reefTime: time },
    vertexShader: `
      uniform float reefTime;
      attribute float seed;
      varying float light;
      varying float type;
      void main() {
        vec3 p=position;
        p.x+=sin(reefTime*.19+seed*26.)*.45;
        p.z+=cos(reefTime*.21+seed*38.)*.38;
        type=step(.974,seed);
        p.y+=sin(reefTime*.41+seed*38.)*.26;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float range=-mv.z;
        light=(1.-smoothstep(6.,37.,range))*(.48+seed*.46)*smoothstep(.7,2.8,range);
        gl_PointSize=clamp((18.+seed*20.+type*58.)/max(1.,range),1.15,9.);
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader: `
      varying float light;
      varying float type;
      void main() {
        float r=length(gl_PointCoord-.5)*2.;
        float mote=1.-smoothstep(.05,1.,r);
        float fleck=(1.-smoothstep(.11,1.,r))*smoothstep(-.31,.18,gl_PointCoord.x-gl_PointCoord.y);
        vec3 silt=mix(vec3(.59,.55,.35),vec3(.22,.15,.15),type);
        gl_FragColor=vec4(silt,mix(mote,fleck,type)*light*(.69+type*.22));
      }
    `
  });
  scene.add(new THREE.Points(geometry, material));
}

export function createReef(scene, time) {
  scene.add(new THREE.HemisphereLight(0xd5d3a0, 0x74606a, 1.94));
  const sun = new THREE.DirectionalLight(0xf0dfaa, 2.13);
  sun.position.set(-11, 25, -8);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xd495d6, 1.14);
  fill.position.set(8, 4, 16);
  scene.add(fill);

  addSand(scene, time);
  const updateWater = addWater(scene, time);
  const debris = addDebris(scene, seabedHeight, randomSource(64281));
  const obstacles = addFlora(scene, time, debris.shadows);
  addShadows(scene, debris.shadows);
  addMotes(scene, time);
  return { obstacles: [...obstacles, ...debris.obstacles], updateWater };
}
