import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let currentRenderer;
export function setPerformanceMode(isModalOpen) {
    if (!currentRenderer) return;
    const ratio = window.devicePixelRatio || 1;
    currentRenderer.setPixelRatio(ratio);
}

let isOpening = true; let openingStartTime = null;
let globalPulseValue = 0;
let targetPulseValue = 0;

const INITIAL_CAM_Z = 2.5; const FINAL_CAM_Z = 45; const ZOOM_DURATION = 4.5;
const COLOR_BLUE = '#0000ff';
const BLACK_COLOR = new THREE.Color('#000000');
const BLUE_COLOR = new THREE.Color(COLOR_BLUE);

let hoveredObject = null; let clickedObject = null;
let isDragging = false;
let selectedGroupForDrag = null;
let potentialObjectForDrag = null;
let mouseDownPosition = { x: 0, y: 0 };
const CLICK_THRESHOLD = 5;
let stage = 0;        // 0: 궤도, 1: 파랑, 2: 정렬
let alignValue = 0;

const ORBIT_GROUPS = [
    { radius: 10, planets: ['painting', 'drawing'], speed: 0.003 },
    { radius: 18, planets: ['graphic', 'video', 'web'], speed: 0.006 },
    { radius: 26, planets: ['show', 'construct'], speed: 0.012 }
];

const MODAL_MAP = {
    '정진성': 'profile', 'painting': 'painting', 'drawing': 'drawing',
    'graphic': 'graphic', 'video': 'video', 'web': 'web',
    'construct': 'construct', 'show': 'show'
};

const clickableObjects = []; const planetsUpdateFns = []; const orbitObjects = [];
let controls;
const raycaster = new THREE.Raycaster(); const mouse = new THREE.Vector2();

function createCircleTexture() {
    const size = 1024;
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.beginPath(); ctx.arc(size / 2, size / 2, (size / 2) - 20, 0, Math.PI * 2);
    ctx.fillStyle = 'white'; ctx.fill();
    return new THREE.CanvasTexture(canvas);
}
let circleTexture;

function createDotTexture() {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d'); ctx.beginPath(); ctx.arc(32, 32, 16, 0, Math.PI * 2);
    ctx.fillStyle = 'black'; ctx.fill(); return new THREE.CanvasTexture(canvas);
}
const dotTexture = createDotTexture();

function createLabelMaterial(name) {
    const fontSize = (name === '정진성') ? 133 : 200;
    const size = 1024; const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size; const ctx = canvas.getContext('2d');
    ctx.lineWidth = (name === '정진성') ? 12.83 : 19.25;
    ctx.strokeStyle = 'white';
    ctx.beginPath(); ctx.arc(size / 2, size / 2, (size / 2) - 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'white';
    ctx.font = `${fontSize}px "nanumgothiccoding"`;
    ctx.textBaseline = 'middle';

    let displayName = name === 'profile' ? '정진성' : name.toLowerCase();
    if (displayName === 'painting') displayName = 'paint-ing';
    if (displayName === 'construct') displayName = 'con-struct';

    if (displayName.includes('-')) {
        const parts = displayName.split('-');
        const line1 = parts[0] + '-'; const line2 = parts[1];
        const maxWidth = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width);
        const startX = (size - maxWidth) / 2;
        ctx.textAlign = 'left';
        ctx.fillText(line1, startX, size / 2 - fontSize * 0.55);
        ctx.fillText(line2, startX, size / 2 + fontSize * 0.55);
    } else {
        ctx.textAlign = 'center'; ctx.fillText(displayName, size / 2, size / 2 + fontSize * 0.05);
    }
    const tex = new THREE.CanvasTexture(canvas);
    if (currentRenderer) tex.anisotropy = currentRenderer.capabilities.getMaxAnisotropy();
    return new THREE.SpriteMaterial({ map: tex, color: 'black', transparent: true, depthWrite: false, sizeAttenuation: false });
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

// WebGL을 쓸 수 없는 환경에서도 스크립트가 멈추지 않도록 예외 처리
let renderer = null;
try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", alpha: true });
    currentRenderer = renderer;
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.sortObjects = true;
    document.body.appendChild(renderer.domElement);
} catch (e) {
    console.warn('WebGL을 사용할 수 없어 기본 메뉴를 표시합니다.', e);
}

function initSystem() {
    circleTexture = createCircleTexture();
    camera.position.z = INITIAL_CAM_Z;

    const createPlanetUnit = (name, scale) => {
        const bgMat = new THREE.SpriteMaterial({ map: circleTexture, transparent: true, depthWrite: true, alphaTest: 0.5, sizeAttenuation: false });
        const bg = new THREE.Sprite(bgMat);
        bg.scale.set(scale, scale, 1);
        bg.name = name;
        bg.renderOrder = 10;
        const labelMat = createLabelMaterial(name);
        const label = new THREE.Sprite(labelMat);
        label.renderOrder = 11;
        bg.add(label);
        bg.userData = { label, currentRatio: 0 };
        return bg;
    };

    const sun = createPlanetUnit('정진성', 0.18);
    scene.add(sun); clickableObjects.push(sun);

    ORBIT_GROUPS.forEach(group => {
        const systemGroup = new THREE.Group();
        systemGroup.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        scene.add(systemGroup);
        const orbitPoints = new THREE.Points(
            new THREE.BufferGeometry().setFromPoints(new THREE.EllipseCurve(0, 0, group.radius, group.radius).getPoints(group.radius * 10)),
            new THREE.PointsMaterial({ color: 0x000000, map: dotTexture, size: 0.35, transparent: true, depthWrite: false, opacity: 1 })
        );
        orbitPoints.renderOrder = 0;
        systemGroup.add(orbitPoints);
        orbitObjects.push(orbitPoints);
        group.planets.forEach((name, i) => {
            const planet = createPlanetUnit(name, 0.12);
            planet.userData.parentGroup = systemGroup;
            systemGroup.add(planet);
            clickableObjects.push(planet);
            const angle = (i / group.planets.length) * Math.PI * 2;
            planetsUpdateFns.push(() => {
                planet.position.set(Math.cos(angle + Date.now() * 0.001 * group.speed * 10) * group.radius, Math.sin(angle + Date.now() * 0.001 * group.speed * 10) * group.radius, 0);
            });
        });
    });

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 0.2;
    setupInteractions();
}

function setupInteractions() {
    let downOnCanvas = false;

    window.addEventListener('pointerdown', (e) => {
        downOnCanvas = e.target === renderer.domElement;
        if (!downOnCanvas) return;
        if (document.querySelector('canvas').classList.contains('modal-active')) return;
        if (isOpening) { isOpening = false; camera.position.z = FINAL_CAM_Z; }
        mouseDownPosition = { x: e.clientX, y: e.clientY };
        isDragging = false;
        mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(clickableObjects);
        if (intersects.length > 0) potentialObjectForDrag = intersects[0].object;
    });

    window.addEventListener('pointermove', (e) => {
        if (document.querySelector('canvas').classList.contains('modal-active')) return;
        const dist = Math.hypot(e.clientX - mouseDownPosition.x, e.clientY - mouseDownPosition.y);
        if (!isDragging && potentialObjectForDrag && dist > CLICK_THRESHOLD) {
            isDragging = true; controls.enabled = false;
            selectedGroupForDrag = potentialObjectForDrag.userData.parentGroup;
        }
        mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(clickableObjects);
        if (intersects.length > 0) {
            document.body.style.cursor = 'pointer';
            hoveredObject = intersects[0].object;
        } else {
            document.body.style.cursor = 'default';
            hoveredObject = null;
        }
        if (isDragging && selectedGroupForDrag) {
            selectedGroupForDrag.rotation.y += e.movementX * 0.005;
            selectedGroupForDrag.rotation.x += e.movementY * 0.005;
        }
    });

    window.addEventListener('pointerup', (e) => {
        if (!downOnCanvas) return;
        downOnCanvas = false;
        if (document.querySelector('canvas').classList.contains('modal-active')) return;
        const finalDist = Math.hypot(e.clientX - mouseDownPosition.x, e.clientY - mouseDownPosition.y);
        if (!isDragging && finalDist < CLICK_THRESHOLD) {
            raycaster.setFromCamera(mouse, camera);
            const intersects = raycaster.intersectObjects(clickableObjects);
            if (intersects.length > 0) {
                const obj = intersects[0].object;
                const target = MODAL_MAP[obj.name];
                if (window.openModal && target) window.openModal(target);
                clickedObject = obj; controls.autoRotate = false;
            } else {
                clickedObject = null; controls.autoRotate = true;
                stage = (stage + 1) % 3;
                targetPulseValue = stage > 0 ? 1 : 0;
            }
        }
        isDragging = false; selectedGroupForDrag = null; potentialObjectForDrag = null; controls.enabled = true;
    });
}

function animate() {
    requestAnimationFrame(animate);

    // [핵심 교정] 모바일 대응 위치 오프셋 로직
    // 화면 너비 768px 이하일 때만 타겟을 왼쪽 위로 이동시켜 행성계를 우측 하단으로 밀어냄
    const isMobile = window.innerWidth <= 768;
    const targetOffsetX = isMobile ? -8 : 0;
    const targetOffsetY = isMobile ? 6 : 0;

    // OrbitControls의 타겟을 부드럽게 이동시킴 (lerp)
    controls.target.x = THREE.MathUtils.lerp(controls.target.x, targetOffsetX, 0.05);
    controls.target.y = THREE.MathUtils.lerp(controls.target.y, targetOffsetY, 0.05);

    const pulseSpeed = 0.018;
    if (globalPulseValue < targetPulseValue) {
        globalPulseValue = Math.min(targetPulseValue, globalPulseValue + pulseSpeed);
    } else if (globalPulseValue > targetPulseValue) {
        globalPulseValue = Math.max(targetPulseValue, globalPulseValue - pulseSpeed);
    }

    orbitObjects.forEach(orbit => { orbit.material.opacity = 1 - globalPulseValue; });

    clickableObjects.forEach(obj => {
        const isHovered = (obj === hoveredObject || obj === clickedObject);
        const combinedTarget = Math.max(isHovered ? 1 : 0, globalPulseValue);
        if (obj.userData.currentRatio < combinedTarget) {
            obj.userData.currentRatio = Math.min(combinedTarget, obj.userData.currentRatio + pulseSpeed);
        } else if (obj.userData.currentRatio > combinedTarget) {
            obj.userData.currentRatio = Math.max(combinedTarget, obj.userData.currentRatio - pulseSpeed);
        }
        if (obj.userData.label) { obj.userData.label.material.color.lerpColors(BLACK_COLOR, BLUE_COLOR, obj.userData.currentRatio); }
    });

    if (isOpening && openingStartTime) {
        const elapsed = (Date.now() - openingStartTime) / 1000 - 0.5;
        if (elapsed > 0) {
            let t = Math.min(elapsed / ZOOM_DURATION, 1);
            const ease = t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2;
            camera.position.z = INITIAL_CAM_Z + (FINAL_CAM_Z - INITIAL_CAM_Z) * ease;
            if (t === 1) isOpening = false;
        }
    }
    planetsUpdateFns.forEach(fn => fn());
    controls.update();
    controls.update();
    alignPlanets();      // 추가
    renderer.render(scene, camera);
}

// ===== 행성 정렬 =====
const ALIGN_GAP = 0.25;   // 간격: 작은 원 반지름의 배수 (음수면 겹침)
const ALIGN_TILT = 6;     // 궤도 타원이 남는 기울기(도)
const SLOTS = { show: -3, graphic: -2, painting: -1, drawing: 1, video: 2, web: 3, construct: 4 };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// 태양은 중앙에 두고, 궤도면을 눕힌 뒤 행성이 궤도를 따라 정렬
function alignPlanets() {
    const target = stage === 2 ? 1 : 0;
    alignValue += Math.sign(target - alignValue) * Math.min(0.008, Math.abs(target - alignValue));
    const e = alignValue * alignValue * (3 - 2 * alignValue);
    const sun = clickableObjects[0];
    const planets = clickableObjects.slice(1);
    controls.enableZoom = e === 0;

    if (e === 0) {
        sun.scale.set(0.18, 0.18, 1);
        planets.forEach(p => {
            p.scale.set(0.12, 0.12, 1);
            delete p.userData.diff;
            const group = p.parent;
            if (group.userData.base) {
                group.quaternion.copy(group.userData.base);
                group.children.filter(o => o.isPoints).forEach(o => o.scale.setScalar(1));
                delete group.userData.base;
            }
        });
        return;
    }
    orbitObjects.forEach(o => { o.material.opacity = Math.max(1 - globalPulseValue, e); });

    // 확대·축소했던 거리를 원래대로
    if (stage === 2) {
        const offset = camera.position.clone().sub(controls.target);
        offset.setLength(THREE.MathUtils.lerp(offset.length(), FINAL_CAM_Z, 0.05));
        camera.position.copy(controls.target).add(offset);
    }
    camera.updateMatrixWorld();

    // 선이 뻗는 방향: 가로, 모바일은 세로
    const w = window.innerWidth, h = window.innerHeight;
    const vertical = w <= 768;
    const along = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, vertical ? 1 : 0);
    if (vertical) along.negate();
    const toward = camera.position.clone().normalize();
    along.addScaledVector(toward, -along.dot(toward)).normalize();

    const tilt = THREE.MathUtils.degToRad(ALIGN_TILT);
    const up = new THREE.Vector3().crossVectors(toward, along);
    const front = toward.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(up, -Math.sin(tilt));
    const normal = new THREE.Vector3().crossVectors(along, front);
    const flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, front, normal));

    const D = camera.position.length();
    let sunSize = 0.18 * 0.96 * D, size = 0.12 * 0.96 * D;
    const unit = k => {
        const n = Math.abs(k);
        return Math.sign(k) * (sunSize / 2 + size / 2 + (n - 1) * size + n * ALIGN_GAP * size / 2);
    };

    // 화면 밖으로 나가면 원과 간격을 같은 비율로 줄임
    const center = new THREE.Vector3().project(camera);
    const pos = vertical ? (1 - center.y) / 2 * h : (center.x + 1) / 2 * w;
    const ppu = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * D);
    const fit = Math.min(1,
        (pos - 12) / ((-unit(SLOTS.show) + size / 2) * ppu),
        // 모바일 아래쪽은 원근 때문에 더 커 보여서 여유를 둠
        ((vertical ? h : w) - pos - 12) / ((unit(SLOTS.construct) + size / 2) * ppu * (vertical ? 1.1 : 1)));
    const shrink = THREE.MathUtils.lerp(1, fit, e);
    sun.scale.set(0.18 * shrink, 0.18 * shrink, 1);
    sunSize *= fit; size *= fit;

    // 행성이 닿지 못하는 궤도는 필요한 만큼만 넓힘
    const c = Math.cos(tilt);
    const grow = new Map();
    planets.forEach(p => {
        const u = Math.abs(unit(SLOTS[p.name]));
        const need = u * D / Math.hypot(D, u * c) * 1.03 / Math.hypot(p.position.x, p.position.y);
        grow.set(p.parent, Math.max(grow.get(p.parent) || 1, need));
    });

    planets.forEach(p => {
        const group = p.parent;
        const m = 1 + (grow.get(group) - 1) * e;
        if (!group.userData.base) group.userData.base = group.quaternion.clone();
        group.quaternion.copy(group.userData.base).slerp(flat, e);
        group.children.filter(o => o.isPoints).forEach(o => o.scale.setScalar(m));
        p.scale.set(0.12 * shrink, 0.12 * shrink, 1);

        const u = unit(SLOTS[p.name]);
        const r = Math.hypot(p.position.x, p.position.y) * m;
        const now = Math.atan2(p.position.y, p.position.x);
        // 원근을 고려해 화면의 u 위치에 오는 궤도 위의 각도
        const goal = Math.atan(u * c / D) + Math.acos(THREE.MathUtils.clamp(u * D / (r * Math.hypot(D, u * c)), -1, 1));
        const prev = p.userData.diff;
        p.userData.diff = prev === undefined ? wrap(goal - now) : prev + wrap(goal - now - prev);
        const a = now + p.userData.diff * e;
        p.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    });
}

// WebGL 실패 시 표시하는 대체 메뉴
function showFallbackMenu() {
    const nav = document.createElement('nav');
    nav.style.cssText = 'position:fixed; inset:0; z-index:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; background:#fff;';

    Object.entries(MODAL_MAP).forEach(([name, target]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.style.cssText = `border:0; background:none; cursor:pointer; font:20px "nanumgothiccoding", monospace; color:${COLOR_BLUE};`;
        button.addEventListener('click', () => window.openModal?.(target));
        nav.appendChild(button);
    });

    document.body.appendChild(nav);
}

async function startApp() {
    try { await document.fonts.load('1rem "nanumgothiccoding"'); } catch (e) { }
    const loading = document.getElementById('loading');

    if (!renderer) {
        if (loading) loading.style.display = 'none';
        showFallbackMenu();
        return;
    }

    if (loading) loading.style.display = 'none';
    initSystem();
    openingStartTime = Date.now();
    animate();
    setTimeout(() => { if (renderer.domElement) renderer.domElement.style.opacity = 1; }, 100);
}

window.addEventListener('resize', () => {
    if (!renderer) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
});

startApp();