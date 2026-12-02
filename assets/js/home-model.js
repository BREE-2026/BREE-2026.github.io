import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

const canvas = document.querySelector('#bree-canvas');
const story = document.querySelector('.home-hero');
const modelStage = canvas?.parentElement;
const heroCopy = document.querySelector('.hero-copy');
const heroHeading = heroCopy?.querySelector('h1');
const posterCopy = document.querySelector('.hero-poster-copy');

// The opening poster and model panel share the same space. Only the visible
// panel should accept clicks or keyboard focus.
function setPanelInteractive(panel, visible, nextPanel) {
  if (!panel || panel.inert === !visible) return;
  if (!visible && panel.contains(document.activeElement)) {
    document.activeElement.blur();
    if (nextPanel && !nextPanel.inert) nextPanel.querySelector('a[href]')?.focus({preventScroll: true});
  }
  panel.inert = !visible;
  panel.setAttribute('aria-hidden', String(!visible));
}

if (!canvas || !story) throw new Error('BREE model stage is missing');

// Keep the opening card deterministic without holding a permanent animation loop.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let openingLock = true;
let openingReleaseTimer = null;
let frameId = 0;
let storyTop = 0;
let storyScrollRange = 1;

const resetHomepageScroll = () => {
  // Preserve direct links to homepage sections, including the QQ group footer.
  if (document.getElementById(window.location.hash.slice(1))) return;
  window.scrollTo({left: 0, top: 0, behavior: 'auto'});
  document.documentElement.scrollTop = 0;
  if (document.body) document.body.scrollTop = 0;
};

const requestFrame = () => {
  if (frameId || document.hidden) return;
  frameId = requestAnimationFrame(render);
};

const renderNow = () => {
  if (frameId) cancelAnimationFrame(frameId);
  frameId = 0;
  render();
};

const releaseOpeningLock = () => {
  if (openingReleaseTimer) clearTimeout(openingReleaseTimer);
  openingReleaseTimer = setTimeout(() => {
    resetHomepageScroll();
    openingLock = false;
    updateScrollMetrics();
    requestFrame();
  }, 160);
};

resetHomepageScroll();
releaseOpeningLock();
addEventListener('pageshow', () => {
  openingLock = true;
  resetHomepageScroll();
  releaseOpeningLock();
}, {once: true});

const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, .01, 20);
let sideBySide = false;
let wideFraming = 0;
let compactSideFraming = 0;
const explosionArmDistance = .48;
const explosionPartDistance = .32;
const maxDragYaw = .85;
const maxDragPitch = .48;
const rigs = [-1, 1].map((side) => {
  const rig = new THREE.Group();
  rig.rotation.order = 'YXZ';
  scene.add(rig);
  return {rig, side, dragYaw: 0, dragPitch: 0, targetYaw: 0, targetPitch: 0, returnTimer: null};
});

const modelParts = [];
let modelLoadStarted = false;
let needsRender = true;
let activeDrag = null;
let lastProgress = -1;
let lastExplode = -1;
const materialCache = new Map();

function clamp(value, min = 0, max = 1){
  return Math.min(max, Math.max(min, value));
}

function smooth(value){
  value = clamp(value);
  return value * value * (3 - 2 * value);
}

function segment(progress, start, end){
  return smooth((progress - start) / (end - start));
}

function paletteColor(name){
  if (name.includes('机械臂')) return 0x263332;
  if (name.includes('灯带')) return 0x6f8580;
  if (name.includes('相机')) return 0x1c2323;
  if (name.includes('角码') || name.includes('板')) return 0x8b9593;
  return 0xa6aeab;
}

function paletteMaterial(color){
  const key = color.toString(16);
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshBasicMaterial({
      color,
      // Some SolidWorks/STL parts have mixed winding directions. Keep both
      // sides visible so the physical cell does not disappear after loading.
      side: THREE.DoubleSide,
    }));
  }
  return materialCache.get(key);
}

function updateScrollMetrics(){
  const rect = story.getBoundingClientRect();
  storyTop = rect.top + window.scrollY;
  storyScrollRange = Math.max(story.offsetHeight - modelStage.parentElement.offsetHeight, 1);
}

function getProgress(){
  return clamp((window.scrollY - storyTop) / storyScrollRange);
}

function setHeroVar(name, value){
  if (story.style.getPropertyValue(name) !== value) story.style.setProperty(name, value);
}

function prepareModel(object){
  const bounds = new THREE.Box3().setFromObject(object);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const baseScale = 2.0 / Math.max(size.x, size.y, size.z);

  // Center after scaling. Three.js does not scale Object3D.position, so using
  // -center here would leave the assembly offset from the explosion origin.
  object.position.copy(center).multiplyScalar(-baseScale);
  object.scale.setScalar(baseScale);
  object.updateMatrixWorld(true);

  object.traverse((node) => {
    if (!node.isMesh) return;
    // Reuse the small palette of materials.
    node.material = paletteMaterial(paletteColor(node.name || ''));

    // Build the explosion vector in normalized world space, then transform it
    // back into the component parent's local space. The previous version wrote
    // a world-space direction straight into node.position, which made the
    // displacement collapse under the imported assembly transforms.
    const partCenter = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
    const direction = partCenter.clone();
    direction.y = direction.y * .72 + .08;
    if (direction.lengthSq() < .0001) direction.set(.22, .12, .16);
    direction.normalize();

    const parentInverse = node.parent.matrixWorld.clone().invert();
    const localOrigin = new THREE.Vector3().applyMatrix4(parentInverse);
    const distance = /机械臂/.test(node.name || '')
      ? explosionArmDistance
      : explosionPartDistance;
    const worldEndpoint = direction.clone().multiplyScalar(distance);
    const localEndpoint = worldEndpoint.applyMatrix4(parentInverse);
    const explosionOffset = localEndpoint.sub(localOrigin);

    modelParts.push({
      nodes: [node],
      basePosition: node.position.clone(),
      explosionOffset,
    });
  });

  // Clone the transforms while sharing the GLB's geometry and palette.
  const replica = object.clone();
  let partIndex = 0;
  replica.traverse((node) => {
    if (node.isMesh) modelParts[partIndex++].nodes.push(node);
  });
  rigs[0].rig.add(object);
  rigs[1].rig.add(replica);
  needsRender = true;
  document.body.dataset.modelParts = String(modelParts.length);
  document.body.dataset.modelMaterial = 'cached-basic';
  requestFrame();
}

function loadModel(){
  if (modelLoadStarted) return;
  modelLoadStarted = true;
  new GLTFLoader().load(
    'assets/models/bree-rack-sldasm.glb?v=20260922-perf1',
    gltf => prepareModel(gltf.scene),
    undefined,
    error => {
      console.warn('BREE SLDASM GLB could not be loaded.', error);
      setHeroVar('--model-opacity', '0');
    },
  );
}

function scheduleModelLoad(){
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(loadModel, {timeout: 1400});
  } else {
    setTimeout(loadModel, 280);
  }
}

function updateModel(progress){
  const posterOpacity = 1 - segment(progress, .08, .28);
  const reveal = segment(progress, .12, .30);
  const explode = progress < .48
    ? segment(progress, .28, .48)
    : progress < .68
      ? 1
      : 1 - segment(progress, .68, .86);
  const posterActive = progress < .20;
  // Unlock the next panel before moving focus out of the previous one.
  if (posterActive) {
    setPanelInteractive(posterCopy, true);
    setPanelInteractive(heroCopy, false, posterCopy);
  } else {
    setPanelInteractive(heroCopy, true);
    setPanelInteractive(posterCopy, false, heroCopy);
  }

  setHeroVar('--hero-progress', progress.toFixed(4));
  setHeroVar('--model-opacity', reveal.toFixed(4));
  setHeroVar('--poster-opacity', posterOpacity.toFixed(4));
  setHeroVar('--poster-wash', (0.52 - posterOpacity * .30).toFixed(4));
  setHeroVar('--hero-copy-opacity', reveal.toFixed(4));
  setHeroVar('--scroll-opacity', (1 - segment(progress, .55, .70)).toFixed(4));
  const stageHidden = String(reveal === 0 || modelParts.length === 0);
  if (modelStage.getAttribute('aria-hidden') !== stageHidden) modelStage.setAttribute('aria-hidden', stageHidden);

  if (modelParts.length && Math.abs(explode - lastExplode) > .0001) {
    modelParts.forEach(({nodes, basePosition, explosionOffset}) => {
      nodes.forEach((node) => node.position.copy(basePosition).addScaledVector(explosionOffset, explode));
    });
    lastExplode = explode;
  }

  const yaw = sideBySide ? -1.15 : -.76;
  const baseScale = sideBySide ? .99 + .09 * wideFraming - .19 * compactSideFraming : 1;
  const explosionScale = sideBySide ? .22 + .06 * wideFraming - .05 * compactSideFraming : .09;
  rigs.forEach(({rig, side, dragYaw, dragPitch}) => {
    // SolidWorks exports Z-up; Three.js is Y-up.
    rig.rotation.x = -Math.PI / 2 + dragPitch;
    rig.rotation.y = side * yaw + dragYaw;
    // Keep the near corners from crowding the foreground as an assembly opens or rotates.
    const orbit = Math.max(Math.abs(dragYaw) / maxDragYaw, Math.abs(dragPitch) / maxDragPitch);
    rig.scale.setScalar(baseScale - explode * explosionScale - orbit * .11);
  });
}

function resize(){
  updateScrollMetrics();
  const width = Math.max(canvas.clientWidth, 1);
  const height = Math.max(canvas.clientHeight, 1);
  const maxPixelRatio = window.innerWidth < 900 ? 1.15 : 1.35;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
  renderer.setSize(width, height, false);
  const aspect = width / height;
  // The canvas fills the hero when the layout places the assemblies around the title.
  sideBySide = getComputedStyle(modelStage).position === 'absolute';
  wideFraming = clamp((width - 900) / 460);
  compactSideFraming = clamp((900 - width) / 235);
  const depth = sideBySide ? 3.22 : 5.6;
  const halfWidth = sideBySide ? Math.max(4, 1.65 * aspect) : Math.max(3.18, 1.12 * aspect);
  const separation = sideBySide ? (.575 + .017 * wideFraming + .045 * compactSideFraming) * halfWidth : 1.58;
  camera.position.set(0, sideBySide ? -.06 : .34, depth);
  camera.lookAt(0, sideBySide ? .03 : 0, 0);
  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfWidth / (aspect * depth)));
  if (sideBySide && heroHeading) {
    const heading = heroHeading.getBoundingClientRect();
    const canvasCenter = canvas.getBoundingClientRect().top + height / 2;
    const headingCenter = heading.top + heading.height / 2;
    const offsetY = clamp(canvasCenter - headingCenter, -height * .16, height * .16);
    camera.setViewOffset(width, height, 0, offsetY, width, height);
  } else {
    camera.clearViewOffset();
  }
  rigs.forEach(({rig, side}) => {
    rig.position.x = side * separation;
  });
  needsRender = true;
  requestFrame();
}

function easeOrbit(angle, target){
  const delta = target - angle;
  return Math.abs(delta) < .001 ? target : angle + delta * .14;
}

function render(){
  frameId = 0;
  const progress = openingLock ? 0 : getProgress();
  const progressChanged = Math.abs(progress - lastProgress) > .0001;
  let dragChanged = false;
  for (const view of rigs) {
    if (activeDrag && view !== activeDrag.view) continue;
    const yaw = easeOrbit(view.dragYaw, view.targetYaw);
    const pitch = easeOrbit(view.dragPitch, view.targetPitch);
    dragChanged = dragChanged || yaw !== view.dragYaw || pitch !== view.dragPitch;
    view.dragYaw = yaw;
    view.dragPitch = pitch;
  }

  if (needsRender || progressChanged || dragChanged) {
    updateModel(progress);
    if (modelStage.getAttribute('aria-hidden') === 'false') renderer.render(scene, camera);
    needsRender = false;
  }
  lastProgress = progress;

  if (dragChanged) requestFrame();
}

addEventListener('resize', resize, {passive: true});
addEventListener('scroll', () => {
  // Start decoding only when the user actually enters the 3D story if idle time
  // was unavailable during the initial page load.
  if (!modelLoadStarted) loadModel();
  // Scroll-driven state must update immediately. Depending only on rAF can
  // leave the assembly frozen when a browser throttles or coalesces frames.
  renderNow();
}, {passive: true});
canvas.addEventListener('pointerdown', (event) => {
  if (activeDrag || event.button !== 0) return;
  const bounds = canvas.getBoundingClientRect();
  const view = rigs[event.clientX < bounds.left + bounds.width / 2 ? 0 : 1];
  clearTimeout(view.returnTimer);
  view.targetYaw = view.dragYaw;
  view.targetPitch = view.dragPitch;
  activeDrag = {view, pointerId: event.pointerId, x: event.clientX, y: event.clientY};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (activeDrag?.pointerId !== event.pointerId) return;
  const {view, x, y} = activeDrag;
  view.targetYaw = clamp(view.targetYaw + (event.clientX - x) * .008, -maxDragYaw, maxDragYaw);
  view.targetPitch = clamp(view.targetPitch + (event.clientY - y) * .005, -maxDragPitch, maxDragPitch);
  activeDrag.x = event.clientX;
  activeDrag.y = event.clientY;
  requestFrame();
}, {passive: true});
function finishDrag(event){
  if (activeDrag?.pointerId !== event.pointerId) return;
  const {view} = activeDrag;
  activeDrag = null;
  view.returnTimer = setTimeout(() => {
    view.targetYaw = 0;
    view.targetPitch = 0;
    requestFrame();
  }, 900);
  requestFrame();
}
canvas.addEventListener('pointerup', finishDrag);
canvas.addEventListener('pointercancel', finishDrag);
canvas.addEventListener('lostpointercapture', finishDrag);

document.addEventListener('visibilitychange', () => {
  needsRender = true;
  requestFrame();
});

// Font and language changes can move the title's center or resize the canvas.
if ('ResizeObserver' in window) {
  const observer = new ResizeObserver(resize);
  observer.observe(modelStage);
  if (heroCopy) observer.observe(heroCopy);
}

resize();
scheduleModelLoad();
