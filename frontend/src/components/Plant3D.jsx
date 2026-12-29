import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

/**
 * The hero plant, built with plain three.js.
 *
 * It is a living procedural plant: the number of stems, leaves per stem, stem
 * height and leaf size all grow with the gardener's care (growth 0..1, derived
 * from XP). Leaf colour follows the plant's sensor-scored health, and the
 * leaves droop when the care routine lapses (care 0..1, from the last care log).
 * If WebGL is unavailable an SVG illustration of the same stage is shown.
 */

const PALETTE = {
  healthy: { leaf: "#2f7d4f", leafTip: "#8fc27a", stem: "#3f5f3c", soil: "#3b2f26", pot: "#e8dfcd" },
  warning: { leaf: "#6f8a3f", leafTip: "#c2b25a", stem: "#4a5a3a", soil: "#3b2f26", pot: "#e8dfcd" },
  critical: { leaf: "#7a5a34", leafTip: "#b08a55", stem: "#5a4630", soil: "#3b2f26", pot: "#e8dfcd" },
  unknown: { leaf: "#4c7a5c", leafTip: "#9ab58c", stem: "#3c5a3a", soil: "#3b2f26", pot: "#e8dfcd" },
};

const DRY_LEAF = new THREE.Color("#9a8a45");

/** Small deterministic generator so the plant looks the same on every load. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** A single heart-shaped leaf with a folded midrib, arching along its length. */
function leafGeometry() {
  const geo = new THREE.PlaneGeometry(1, 1, 14, 26);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const u = pos.getX(i) + 0.5;
    const v = pos.getY(i) + 0.5;
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.7)), 0.85);
    const notch = 1 - 0.42 * Math.exp(-Math.pow(v / 0.16, 2));
    const x = (u - 0.5) * profile * notch;
    const fold = -0.16 * Math.pow(Math.abs(u - 0.5) * 2, 1.6) * profile;
    const arch = 0.2 * Math.sin(Math.PI * v * 0.95);
    const z = arch + fold + 0.015 * Math.sin(v * 11);
    pos.setXYZ(i, x, v, z);
    // darker along the midrib and base, lighter towards the edges and tip
    const shade = 0.74 + 0.26 * Math.min(1, Math.abs(u - 0.5) * 2.2 + v * 0.35);
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function potGeometry() {
  const points = [
    new THREE.Vector2(0.0, -0.62),
    new THREE.Vector2(0.34, -0.62),
    new THREE.Vector2(0.39, -0.57),
    new THREE.Vector2(0.49, -0.08),
    new THREE.Vector2(0.54, -0.01),
    new THREE.Vector2(0.545, 0.04),
    new THREE.Vector2(0.505, 0.04),
    new THREE.Vector2(0.47, -0.03),
  ];
  return new THREE.LatheGeometry(points, 64);
}

function buildPlant(palette, growth) {
  const g = Math.max(0, Math.min(1, growth));
  const group = new THREE.Group();
  group.position.y = -0.18;

  const materials = {
    leaf: new THREE.MeshPhysicalMaterial({
      color: palette.leaf,
      roughness: 0.55,
      metalness: 0,
      clearcoat: 0.3,
      clearcoatRoughness: 0.5,
      sheen: 0.45,
      sheenColor: new THREE.Color(palette.leafTip),
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
    stem: new THREE.MeshStandardMaterial({ color: palette.stem, roughness: 0.85 }),
    soil: new THREE.MeshStandardMaterial({ color: palette.soil, roughness: 0.95 }),
    pebble: new THREE.MeshStandardMaterial({ color: "#5d4b3c", roughness: 0.9 }),
    pot: new THREE.MeshStandardMaterial({ color: palette.pot, roughness: 0.7, metalness: 0.02, side: THREE.DoubleSide }),
  };

  const geometries = [];
  const leafRigs = [];
  const rnd = seeded(11);

  // pot + soil
  const potGeo = potGeometry();
  geometries.push(potGeo);
  group.add(new THREE.Mesh(potGeo, materials.pot));

  const soilGeo = new THREE.CircleGeometry(0.475, 48);
  geometries.push(soilGeo);
  const soil = new THREE.Mesh(soilGeo, materials.soil);
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = -0.045;
  group.add(soil);

  const pebbleGeo = new THREE.SphereGeometry(1, 8, 6);
  geometries.push(pebbleGeo);
  for (let k = 0; k < 12; k += 1) {
    const pebble = new THREE.Mesh(pebbleGeo, materials.pebble);
    const radius = 0.08 + rnd() * 0.3;
    const angle = rnd() * Math.PI * 2;
    const size = 0.016 + rnd() * 0.016;
    pebble.position.set(Math.cos(angle) * radius, -0.038, Math.sin(angle) * radius);
    pebble.scale.set(size, size * 0.6, size);
    group.add(pebble);
  }

  // stems + leaves grow with care
  const stemCount = Math.max(1, Math.min(4, Math.round(1 + g * 3)));
  const stemHeight = 0.5 + g * 0.95;
  const leavesPerStem = Math.max(2, Math.min(7, Math.round(2 + g * 5)));
  const leafLength = 0.4 + g * 0.4;
  const leafGeo = leafGeometry();
  geometries.push(leafGeo);

  for (let s = 0; s < stemCount; s += 1) {
    const yaw = s * 2.4 + 0.5;
    const lean = 0.16 + rnd() * 0.16;
    const height = stemHeight * (0.82 + rnd() * 0.2);
    const baseX = Math.cos(yaw) * 0.07;
    const baseZ = Math.sin(yaw) * 0.07;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(baseX, -0.05, baseZ),
      new THREE.Vector3(baseX + Math.cos(yaw) * lean * 0.5, height * 0.42, baseZ + Math.sin(yaw) * lean * 0.5),
      new THREE.Vector3(baseX + Math.cos(yaw) * lean, height * 0.78, baseZ + Math.sin(yaw) * lean),
      new THREE.Vector3(baseX + Math.cos(yaw) * lean * 1.1, height, baseZ + Math.sin(yaw) * lean * 1.1),
    ]);
    const tubeGeo = new THREE.TubeGeometry(curve, 20, 0.016, 6, false);
    geometries.push(tubeGeo);
    group.add(new THREE.Mesh(tubeGeo, materials.stem));

    for (let j = 0; j < leavesPerStem; j += 1) {
      const t = leavesPerStem === 1 ? 1 : 0.3 + (0.7 * j) / (leavesPerStem - 1);
      const point = curve.getPointAt(t);
      const side = j % 2 === 0 ? 1 : -1;
      const leafYaw = yaw + side * (1.15 + rnd() * 0.25);
      const tilt = 1.32 - 0.55 * t + (rnd() - 0.5) * 0.12;
      const size = leafLength * (0.72 + 0.4 * t) * (0.85 + rnd() * 0.3);

      const rig = new THREE.Group();
      rig.position.copy(point);
      rig.rotation.order = "YXZ";
      rig.rotation.set(tilt, leafYaw, 0);

      const sway = new THREE.Group();
      const leaf = new THREE.Mesh(leafGeo, materials.leaf);
      leaf.scale.set(size * 0.62, size, size);
      sway.add(leaf);
      rig.add(sway);
      group.add(rig);
      leafRigs.push({ sway, phase: rnd() * Math.PI * 2 });
    }
  }

  return { group, materials, geometries, leafRigs };
}

function disposePlant(plant) {
  if (!plant) return;
  plant.geometries.forEach((geo) => geo.dispose());
  Object.values(plant.materials).forEach((material) => material.dispose());
}

function FallbackArt({ health, growth }) {
  const palette = PALETTE[health] || PALETTE.unknown;
  const scale = 0.7 + growth * 0.42;
  const extra = growth > 0.6;
  return (
    <div className="flex h-full w-full items-end justify-center pb-6" aria-label="Plant illustration">
      <svg viewBox="0 0 200 220" className="h-[74%] w-auto opacity-95" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="pc-leaf-grad" cx="50%" cy="80%" r="80%">
            <stop offset="0%" stopColor={palette.leafTip} />
            <stop offset="100%" stopColor={palette.leaf} />
          </radialGradient>
        </defs>
        <ellipse cx="100" cy="210" rx="52" ry="7" fill="#000" opacity="0.18" />
        <path d="M64 150 h72 l-10 56 h-52 z" fill={palette.pot} />
        <g transform={`translate(100 152) scale(${scale}) translate(-100 -152)`}>
          <path d="M100 152 C 96 110 100 80 100 52" stroke={palette.stem} strokeWidth="4" fill="none" />
          <path d="M100 118 C 70 116 52 96 46 70 C 74 68 94 86 100 118 Z" fill="url(#pc-leaf-grad)" />
          <path d="M100 118 C 130 116 148 96 154 70 C 126 68 106 86 100 118 Z" fill="url(#pc-leaf-grad)" />
          <path d="M100 86 C 82 82 72 62 72 40 C 90 46 98 62 100 86 Z" fill="url(#pc-leaf-grad)" />
          <path d="M100 86 C 118 82 128 62 128 40 C 110 46 102 62 100 86 Z" fill="url(#pc-leaf-grad)" />
          {extra ? (
            <>
              <path d="M100 60 C 88 52 84 36 86 22 C 98 30 102 44 100 60 Z" fill="url(#pc-leaf-grad)" />
              <path d="M100 60 C 112 52 116 36 114 22 C 102 30 98 44 100 60 Z" fill="url(#pc-leaf-grad)" />
            </>
          ) : null}
        </g>
      </svg>
    </div>
  );
}

export function Plant3D({ health = "unknown", growth = 0.35, care = 0.85, className = "" }) {
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const plantRef = useRef(null);
  const careRef = useRef(care);
  const growthRef = useRef(growth);
  const healthRef = useRef(health);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    careRef.current = care;
    growthRef.current = growth;
    healthRef.current = health;
  }, [care, growth, health]);

  // Scene, camera, lights and renderer are created once.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0.44, 3.05);
    camera.lookAt(0, 0.12, 0);
    cameraRef.current = camera;

    scene.add(new THREE.HemisphereLight(0xe9f5e4, 0x1c3327, 0.85));
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(3.5, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfe3c4, 0.55);
    rim.position.set(-3, 2, -2);
    scene.add(rim);

    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reduced = Boolean(media?.matches);
    const onMotionChange = () => {
      reduced = Boolean(media?.matches);
    };
    media?.addEventListener?.("change", onMotionChange);

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (event) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    let frame = 0;
    const start = performance.now();
    const render = () => {
      const t = (performance.now() - start) / 1000;
      const plant = plantRef.current;
      const g = growthRef.current;
      const lookY = 0.12 + g * 0.28;
      const dist = 3.05 + g * 0.75;
      camera.position.x += (0 - camera.position.x) * 0.06;
      camera.position.y += (lookY + 0.32 - camera.position.y) * 0.06;
      camera.position.z += (dist - camera.position.z) * 0.06;
      camera.lookAt(0, lookY, 0);

      if (plant) {
        const group = plant.group;
        group.rotation.y += ((reduced ? 0 : pointer.x * 0.35) - group.rotation.y) * 0.04;
        group.rotation.x += ((reduced ? 0 : -pointer.y * 0.08) - group.rotation.x) * 0.04;
        group.position.y = -0.18 + (reduced ? 0 : Math.sin(t * 0.6) * 0.015);
        const droop = 1 - careRef.current;
        plant.leafRigs.forEach(({ sway, phase }) => {
          if (reduced) {
            sway.rotation.x = droop * 0.45;
            sway.rotation.z = 0;
            return;
          }
          const targetX = droop * 0.45 + Math.sin(t * 0.8 + phase) * 0.035;
          const targetZ = Math.sin(t * 0.9 + phase) * 0.055;
          sway.rotation.x += (targetX - sway.rotation.x) * 0.06;
          sway.rotation.z += (targetZ - sway.rotation.z) * 0.06;
        });
      }
      renderer.render(scene, camera);
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      media?.removeEventListener?.("change", onMotionChange);
      if (plantRef.current) {
        scene.remove(plantRef.current.group);
        disposePlant(plantRef.current);
        plantRef.current = null;
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  // Rebuild the plant when the gardener earns growth.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return undefined;
    const palette = PALETTE[healthRef.current] || PALETTE.unknown;
    const plant = buildPlant(palette, growth);
    scene.add(plant.group);
    plantRef.current = plant;
    return () => {
      scene.remove(plant.group);
      disposePlant(plant);
      if (plantRef.current === plant) plantRef.current = null;
    };
  }, [growth]);

  // Health and care recolor the foliage without rebuilding the plant.
  useEffect(() => {
    const plant = plantRef.current;
    if (!plant) return;
    const palette = PALETTE[health] || PALETTE.unknown;
    const dry = (1 - care) * 0.45;
    plant.materials.leaf.color.set(palette.leaf).lerp(DRY_LEAF, dry);
    plant.materials.leaf.sheenColor.set(palette.leafTip);
    plant.materials.stem.color.set(palette.stem).lerp(DRY_LEAF, dry * 0.6);
  }, [health, care, growth]);

  if (failed) {
    return (
      <div className={className}>
        <FallbackArt health={health} growth={growth} />
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={className}
      role="img"
      aria-label="3D plant that grows with your care routine"
    />
  );
}

export default Plant3D;