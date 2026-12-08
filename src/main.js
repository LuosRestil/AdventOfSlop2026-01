import * as THREE from 'three';
import { createLife, fishSpecies, bottomSpecies } from './life.js';
import { createReef, HALF_SIZE, seabedHeight, WATER_LEVEL } from './reef.js';
import './style.css';

const aquarium = document.querySelector('#aquarium');
const loadingScreen = document.querySelector('#loading-screen');
const viewport = document.querySelector('#viewport');
const dive = document.querySelector('#dive');
const guide = document.querySelector('#guide');
const guideToggle = document.querySelector('#guide-toggle');
const guideClose = document.querySelector('#close-guide');
const notice = document.querySelector('#notice');
const depthValue = document.querySelector('#depth-value');
const depthMarker = document.querySelector('#depth-marker');
const controlsToggle = document.querySelector('#controls-toggle');
const controls = document.querySelector('#control-readout');
const touch = matchMedia('(pointer: coarse)');

const speciesList = document.querySelector('#species');
for (const { name, note, swatch } of [...fishSpecies, ...bottomSpecies]) {
  const row = document.createElement('li');
  const sample = document.createElement('span');
  sample.className = 'species-swatch';
  sample.style.setProperty('--swatch', swatch);
  sample.setAttribute('aria-hidden', 'true');
  const label = document.createElement('div');
  const heading = document.createElement('strong');
  const detail = document.createElement('small');
  heading.textContent = name;
  detail.textContent = note;
  label.append(heading, detail);
  row.append(sample, label);
  speciesList.append(row);
}

function setGuide(open) {
  guide.hidden = !open;
  guideToggle.setAttribute('aria-expanded', String(open));
  if (open) guideClose.focus();
  else if (guide.contains(document.activeElement)) guideToggle.focus();
}

guideToggle.addEventListener('click', () => setGuide(guide.hidden));
guideClose.addEventListener('click', () => setGuide(false));
controlsToggle.addEventListener('click', () => {
  controls.hidden = !controls.hidden;
  controlsToggle.setAttribute('aria-expanded', String(!controls.hidden));
});

function showNotice(message = '') {
  notice.textContent = message;
  notice.hidden = !message;
}

function startAquarium() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  viewport.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(59, 1, .075, 155);
  camera.rotation.order = 'YXZ';
  const currentTime = { value: 0 };
  const { obstacles, updateWater } = createReef(scene, currentTime);
  const updateLife = createLife(scene, obstacles);
  const { clamp } = THREE.MathUtils;
  const startPosition = new THREE.Vector3(.7, 8.60, 22);
  const velocity = new THREE.Vector3();
  const wish = new THREE.Vector3();
  const next = new THREE.Vector3();
  const keys = new Set();
  const swimKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ']);
  const exitHint = document.querySelector('.swimming-hint');
  let swimming = false;
  let dragMode = false;
  let drag = null;
  let requestingLock = false;
  let depthText = '';

  function resetView() {
    camera.position.copy(startPosition);
    camera.rotation.set(-.180, .022, 0, 'YXZ');
    velocity.set(0, 0, 0);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = camera.aspect < .85 ? 69 : 59;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function look(dx, dy, sensitivity) {
    camera.rotation.y -= dx * sensitivity;
    camera.rotation.x = clamp(camera.rotation.x - dy * sensitivity, -1.50, 1.50);
  }

  function setSwimming(active, fallback = false) {
    swimming = active;
    dragMode = active && fallback;
    drag = null;
    keys.clear();
    velocity.set(0, 0, 0);
    aquarium.classList.toggle('is-swimming', active);
    if (active) setGuide(false);
    exitHint.lastChild.textContent = fallback ? ' Exit dive · drag to look' : ' Release mouse';
  }

  function captureFailed() {
    if (!requestingLock) return;
    requestingLock = false;
    setSwimming(true, true);
  }

  dive.addEventListener('click', () => {
    if (requestingLock || swimming) return;
    showNotice();
    if (touch.matches || !canvas.requestPointerLock) {
      setSwimming(true, true);
      return;
    }
    requestingLock = true;
    try {
      // Safari can report lock results through events without returning a promise.
      canvas.requestPointerLock()?.catch(captureFailed);
    } catch {
      captureFailed();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    const hadLock = swimming && !dragMode;
    requestingLock = false;
    if (document.pointerLockElement === canvas) setSwimming(true);
    else if (hadLock) {
      setSwimming(false);
      dive.focus({ preventScroll: true });
    }
  });
  document.addEventListener('pointerlockerror', captureFailed);

  document.addEventListener('mousemove', (event) => {
    if (swimming && !dragMode && document.pointerLockElement === canvas) {
      look(event.movementX, event.movementY, .00245);
    }
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (!swimming || !dragMode || drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    look(event.clientX - drag.x, event.clientY - drag.y, .0041);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });

  canvas.addEventListener('lostpointercapture', (event) => {
    if (drag?.id === event.pointerId) drag = null;
  });

  for (const button of document.querySelectorAll('[data-move]')) {
    button.addEventListener('pointerdown', (event) => {
      if (!swimming) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      keys.add(button.dataset.move);
    });
    button.addEventListener('lostpointercapture', () => keys.delete(button.dataset.move));
  }

  function exitDive() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    else setSwimming(false);
  }

  document.querySelector('#touch-exit').addEventListener('click', exitDive);
  document.querySelector('#reset').addEventListener('click', resetView);
  document.addEventListener('keydown', (event) => {
    if (event.code === 'Escape') {
      if (swimming) exitDive();
      else if (!guide.hidden) setGuide(false);
      return;
    }
    if (!swimming || !swimKeys.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    exitDive();
    dive.disabled = true;
    showNotice('The 3D view was interrupted. Reload to return to the reef.');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    dive.disabled = false;
    showNotice();
  });

  function swim(dt) {
    const fore = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    const strafe = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    const vertical = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'));
    wish.set(strafe, 0, -fore).applyQuaternion(camera.quaternion);
    wish.y += vertical;
    if (wish.lengthSq() > 1) wish.normalize();
    wish.multiplyScalar(6.1);
    velocity.lerp(wish, 1 - Math.exp(-dt * 8));
    next.copy(camera.position).addScaledVector(velocity, dt);
    for (const rock of obstacles) {
      const bottom = rock.y - rock.height - .30;
      const top = rock.y + rock.height + .30;
      if (next.y < bottom || next.y > top) continue;
      const dx = next.x - rock.x;
      const dz = next.z - rock.z;
      const distance = Math.hypot(dx, dz);
      const radius = rock.radius + .32;
      if (distance > .001 && distance < radius) {
        next.x = rock.x + dx * radius / distance;
        next.z = rock.z + dz * radius / distance;
      }
    }
    next.x = clamp(next.x, -HALF_SIZE + .38, HALF_SIZE - .38);
    next.z = clamp(next.z, -HALF_SIZE + .38, HALF_SIZE - .38);
    next.y = clamp(next.y, seabedHeight(next.x, next.z) + .62, WATER_LEVEL - .36);
    camera.position.copy(next);
  }

  function updateDepth() {
    const depth = WATER_LEVEL - camera.position.y;
    const reading = depth.toFixed(1);
    if (reading === depthText) return;
    depthText = reading;
    depthValue.textContent = reading;
    depthMarker.style.top = `${(depth / WATER_LEVEL) * 31}px`;
  }

  resetView();
  resize();
  function draw(dt) {
    currentTime.value += dt;
    if (swimming) swim(dt);
    updateDepth();
    updateWater(camera);
    updateLife(dt, currentTime.value);
    renderer.render(scene, camera);
  }

  draw(0);
  let previousFrame = 0;
  renderer.setAnimationLoop((stamp) => {
    const dt = previousFrame ? Math.min(.044, (stamp - previousFrame) / 1000) : 0;
    previousFrame = stamp;
    draw(dt);
  });
  dive.disabled = false;
}

// Give the inline loading screen a paint before building the WebGL scene.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    try {
      startAquarium();
    } catch (error) {
      console.error(error);
      showNotice('A browser with WebGL 2 is needed to see the reef.');
    } finally {
      aquarium.removeAttribute('data-loading');
      aquarium.inert = false;
      loadingScreen.hidden = true;
    }
  });
});
