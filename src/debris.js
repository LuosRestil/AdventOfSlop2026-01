import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { smoothstep } = THREE.MathUtils;

function corrodedMetal() {
  const material = new THREE.MeshPhongMaterial({
    vertexColors: true, shininess: 9, specular: 0x4b3525, side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 metalPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nmetalPosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 metalPosition;
        float metalHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float metalNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3. - 2. * f);
          return mix(
            mix(mix(metalHash(i), metalHash(i + vec3(1,0,0)), f.x),
                mix(metalHash(i + vec3(0,1,0)), metalHash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(metalHash(i + vec3(0,0,1)), metalHash(i + vec3(1,0,1)), f.x),
                mix(metalHash(i + vec3(0,1,1)), metalHash(i + 1.), f.x), f.y), f.z);
        }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 p = metalPosition;
        float corrosion = metalNoise(p * 10.) * .68 + metalNoise(p * 32.) * .32;
        float streak = metalNoise(p * vec3(28., 3., 28.));
        float pit = metalNoise(p * 118.);
        float rust = smoothstep(.30, .64, corrosion + streak * .11);
        float flakes = smoothstep(.28, .76, corrosion + pit * .34);
        vec3 oxide = mix(vec3(.047, .017, .008), vec3(.34, .106, .037), flakes);
        oxide *= .55 + .45 * smoothstep(-.64, .13, p.y);
        diffuseColor.rgb = mix(diffuseColor.rgb * (.63 + pit * .50), oxide, rust) * (.52 + streak * .58);
        diffuseColor.rgb *= mix(.38, 1., smoothstep(.12, .40, pit));
      `);
  };
  return material;
}

function lathe(profile, segments = 56) {
  return new THREE.LatheGeometry(profile.map(([radius, y]) => new THREE.Vector2(radius, y)), segments);
}

function tintGeometry(geometry, tint) {
  const positions = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    const radius = Math.hypot(positions.getX(i), positions.getZ(i));
    const color = tint(positions.getY(i), radius);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

function barrelGeometry(open, paint) {
  const dark = new THREE.Color('#31251e');
  const seam = new THREE.Color('#77593c');
  const enamel = new THREE.Color(paint);
  const stripe = new THREE.Color('#b3a271');
  const profile = [[0,-.67],[.46,-.67],[.49,-.66],[.51,-.63],[.51,-.59],[.48,-.56],[.47,-.29],
    [.49,-.26],[.518,-.231],[.522,-.195],[.504,-.165],[.473,-.139],[.474,-.120],[.475,-.108],[.477,.108],[.478,.120],[.478,.139],
    [.504,.169],[.523,.197],[.524,.233],[.508,.263],[.479,.289],[.472,.56],
    [.498,.592],[.512,.622],[.506,.668],[.475,.681],[.451,.657]];
  const top = open ? [[.444,.61],[.442,-.52],[.396,-.60],[0,-.60]]
    : [[.439,.603],[.39,.591],[.369,.613],[.35,.591],[0,.591]];
  const body = tintGeometry(lathe([...profile, ...top]), (y, radius) => {
    if (radius < .45) return y < 0 ? dark : seam;
    if (radius > .50) return seam;
    return Math.abs(y) < .116 ? stripe : enamel;
  });

  const position = body.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const angle = Math.atan2(z, x);
    const dent = 1 - (.13 + .07 * Math.sin(y * 8 + angle)) * smoothstep(Math.cos(angle + .44), .41, .99);
    const tear = open ? smoothstep(y, .10, .64) * (
      .40 * smoothstep(Math.cos(angle - 1.75), .89, 1) +
      .16 * smoothstep(Math.cos(angle + .22), .79, .99) +
      .039 * Math.sin(angle * 15) + .024 * Math.cos(angle * 29)
    ) : 0;
    position.setXYZ(i, x * dent, y - tear + .023 * Math.sin(angle * 4) * Math.hypot(x, z), z * dent);
  }
  body.computeVertexNormals();
  if (open) return body;

  const bung = lathe([[.079,.590],[.086,.612],[.074,.644],[0,.644]], 16).translate(.255, 0, .026);
  return mergeGeometries([body, tintGeometry(bung, () => seam)]);
}

function canGeometry(crushed) {
  const oxidizedTin = new THREE.Color('#8a8a70');
  const label = new THREE.Color(crushed ? '#7c584e' : '#b9a077');
  const rim = new THREE.Color('#9d8867');
  const profile = [[0,-.57],[.463,-.57],[.50,-.55],[.506,-.50],[.475,-.465]];
  for (let i = 0; i < 6; i++) {
    const y = -.40 + i * .144;
    profile.push([.476,y],[.499,y + .019],[.496,y + .044],[.469,y + .059]);
  }
  profile.push([.475,.467],[.504,.49],[.511,.541],[.475,.561],[.44,.53],[.442,-.441],[0,-.461]);
  const shell = tintGeometry(lathe(profile, 36), (y, radius) => {
    if (Math.abs(y) > .475) return rim;
    return radius < .46 ? oxidizedTin : label;
  });
  const lid = tintGeometry(lathe([[.002,.002],[.15,.005],[.184,.025],[.212,.009],[.442,.0]], 36)
    .rotateX(crushed ? .48 : .98).translate(0, crushed ? .76 : .90, crushed ? .105 : .24), () => oxidizedTin);
  const can = mergeGeometries([shell, lid]);
  const position = can.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const crease = Math.sin(y * 7 + z * 4) * z * (crushed ? .42 : .14);
    position.setXYZ(i, x * (crushed ? .69 : 1) + crease, y - (crushed ? .24 : .078) * z + .051 * Math.cos(x * 9), z);
  }
  can.computeVertexNormals();
  return can;
}

export function addDebris(scene, seabedHeight, random) {
  const metal = corrodedMetal();
  const obstacles = [];
  const shadows = [];
  const barrels = [
    [5.5, 12.6, 2.56, -.62, .08, false],
    [7.55, 12.28, 2.32, 1.4, .51, true],
    [2.49, 10.20, 2.25, 1.08, 1.42, true],
    [-4.75, 7.15, 2.42, 2.35, .17, false],
    [-2.92, 6.15, 2.09, -.51, 1.23, true],
    [15, -8.1, 2.36, -1, .37, true],
    [16.8, -7.65, 2.65, -.64, 1.47, false],
    [-22, 23, 2.32, -1.4, .33, false],
    [28, -25, 2.55, 1.85, 1.32, true],
    [19, 36, 2.81, -.81, .36, false],
    [-26, -19, 2.53, .56, 1.17, false],
    [-3, -33, 2.30, .71, .19, true],
  ];
  const drums = [
    barrelGeometry(false, '#867348'), barrelGeometry(true, '#655068'),
  ];
  const cans = [canGeometry(false), canGeometry(true)];
  const litter = [
    [2.6, 12.37, .92], [4.52, 14.48, .86], [5.9, 14.75, .78], [6.84, 14.33, .52],
    [1.19, 11.54, .76], [4.74, 9.88, .54], [3.3, 9.01, .64], [-2.2, 12.9, .74], [-3.85, 12.38, .81],
  ];

  for (const [x, z, size, yaw, lean, open] of barrels) {
    const end = Math.abs(Math.cos(lean));
    const side = Math.abs(Math.sin(lean));
    const height = size * Math.max(.64 * end + .46 * side, .51 * side);
    const reach = size * (.51 * end + .64 * side);
    const mesh = new THREE.Mesh(drums[Number(open)], metal);
    mesh.position.set(x, seabedHeight(x, z) + height - .15, z);
    mesh.rotation.set(0, yaw, lean, 'YXZ');
    mesh.scale.setScalar(size);
    scene.add(mesh);
    obstacles.push({ x, y: mesh.position.y, z, radius: reach, height });
    shadows.push({ x, z, width: reach * 1.65, depth: reach * 1.5, alpha: .65 });
    if (z < 9 || Math.abs(x) > 9) {
      for (let i = 0; i < 5; i++) {
        const angle = random() * Math.PI * 2;
        const reach = size * (.71 + random());
        litter.push([x + Math.cos(angle) * reach, z + Math.sin(angle) * reach, .42 + random() * .33]);
      }
    }
  }

  for (const [x, z, size] of litter) {
    const lean = .33 + random() * 1.22;
    const mesh = new THREE.Mesh(cans[Number(random() < .53)], metal);
    mesh.position.set(x, seabedHeight(x, z) + size * (.35 + .12 * Math.cos(lean)), z);
    mesh.rotation.set(0, random() * Math.PI * 2, lean, 'YXZ');
    mesh.scale.setScalar(size);
    scene.add(mesh);
    shadows.push({ x, z, width: size * .81, depth: size * .68, alpha: .54 });
  }
  return { obstacles, shadows };
}
