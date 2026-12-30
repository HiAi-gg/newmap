import { horizonScale, globeFocal, fieldOfView, cameraDistance, sphereLocation } from './viewport';
import type { CountryPoly } from '../engine/personal';
import { clusterPins, type MapPin } from './cluster';
import { palette as defaultPalette, type MapPalette, type MapThemeMode } from './palette';

export interface ThreeGlobeOptions {
  /** Returns the host's own copy of three. The SDK never downloads it from a CDN. */
  load: () => Promise<unknown>;
  palette?: (mode: MapThemeMode) => MapPalette;
  /** Decorative arcs between consecutive city pins. */
  arcs?: boolean;
}

export interface ThreeGlobeState {
  countries: CountryPoly[];
  visited: Set<string>;
  want: Set<string>;
  cities: MapPin[];
  places: MapPin[];
  saved: MapPin[];
  selectedId: string;
  layer: 'countries' | 'cities' | 'places' | 'trips';
  rotLng: number;
  rotLat: number;
  scale: number;
  theme: MapThemeMode;
  reducedMotion: boolean;
  light: boolean;
}

export interface ThreeGlobeHandle {
  update: (state: ThreeGlobeState) => void;
  resize: (width: number, height: number) => void;
  pickAt: (clientX: number, clientY: number) => { kind: 'pin' | 'cluster' | 'country'; id: string; name: string; lat: number; lng: number } | null;
  unprojectPoint: (clientX: number, clientY: number) => { lat: number; lng: number } | null;
  dispose: () => void;
}

function latLngToVec3(latDeg: number, lngDeg: number, radius: number): [number, number, number] {
  const phi = (90 - latDeg) * (Math.PI / 180);
  const theta = (lngDeg + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return [x, y, z];
}

function drawEquirectangularTexture(
  canvas: HTMLCanvasElement,
  countries: CountryPoly[],
  visited: Set<string>,
  want: Set<string>,
  selectedId: string,
  p: MapPalette,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  // Ocean gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, p.oceanDeep);
  grad.addColorStop(0.5, p.ocean);
  grad.addColorStop(1, p.oceanDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Graticule
  ctx.strokeStyle = p.graticule;
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (let lng = -150; lng <= 180; lng += 30) {
    const x = ((lng + 180) / 360) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Country MultiPolygons: CountryPoly.c is number[][][][] (polygons -> rings -> [lng, lat])
  const projectX = (lng: number) => ((lng + 180) / 360) * w;
  const projectY = (lat: number) => ((90 - lat) / 180) * h;

  for (const country of countries) {
    const isSel = selectedId === country.id || selectedId === `country:${country.id}`;
    const isVis = visited.has(country.id);
    const isWant = want.has(country.id);
    ctx.fillStyle = isSel ? p.landSelected : isVis ? p.landVisited : isWant ? p.landWant : p.land;
    ctx.strokeStyle = p.border;
    ctx.lineWidth = isSel ? 2.2 : 1.1;

    for (const poly of country.c) {
      if (!poly.length) continue;
      ctx.beginPath();
      for (const ring of poly) {
        if (!ring.length) continue;
        let prevLng: number | null = null;
        for (let i = 0; i < ring.length; i++) {
          const pt = ring[i]!;
          const lng = pt[0]!;
          const lat = pt[1]!;
          const x = projectX(lng);
          const y = projectY(lat);
          if (i === 0 || (prevLng !== null && Math.abs(lng - prevLng) > 180)) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          prevLng = lng;
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
      ctx.stroke();
    }
  }
}

export async function createThreeGlobe(
  host: HTMLElement,
  initial: ThreeGlobeState,
  onContextLost: () => void,
  options: ThreeGlobeOptions,
  initialRect?: { width: number; height: number },
): Promise<ThreeGlobeHandle | null> {
  if (typeof window === 'undefined') return null;
  let THREE: typeof import('three');
  try {
    THREE = (await options.load()) as typeof import('three');
  } catch {
    return null;
  }

  const paint = options.palette ?? defaultPalette;
  let renderer: import('three').WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !initial.light, alpha: true, powerPreference: 'default' });
  } catch {
    return null;
  }

  const gl = renderer.getContext();
  if (!gl) {
    renderer.dispose();
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initial.light ? 1 : 2));
  renderer.domElement.className = 'three-globe-canvas';
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
  host.appendChild(renderer.domElement);
  // One transparent overlay keeps counts upright without a texture or draw call per label.
  const badges = document.createElement('canvas');
  badges.className = 'globe-counts';
  badges.style.cssText = renderer.domElement.style.cssText;
  badges.setAttribute('aria-hidden', 'true');
  const ink = badges.getContext('2d');
  if (ink) host.appendChild(badges);
  const occupied: number[] = [];


  const handleLost = (e: Event) => {
    e.preventDefault();
    onContextLost();
  };
  renderer.domElement.addEventListener('webglcontextlost', handleLost, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fieldOfView, 1, 0.1, 100);
  camera.position.set(0, 0, 3.15);

  const ambient = new THREE.AmbientLight(0xffffff, 1.35);
  scene.add(ambient);
  const keyLight = new THREE.DirectionalLight(0xfff4ea, 0.9);
  keyLight.position.set(4, 3, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x49e3dd, 0.55);
  rimLight.position.set(-4, -2, -3);
  scene.add(rimLight);

  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  const texCanvas = document.createElement('canvas');
  texCanvas.width = initial.light ? 1024 : 2048;
  texCanvas.height = texCanvas.width / 2;
  const texture = new THREE.CanvasTexture(texCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(initial.light ? 2 : 8, renderer.capabilities.getMaxAnisotropy());

  const sphereGeo = new THREE.SphereGeometry(1, 64, 48);
  const sphereMat = new THREE.MeshPhongMaterial({
    map: texture,
    shininess: 14,
    specular: new THREE.Color(0x285a66),
  });
  const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
  globeGroup.add(sphereMesh);

  // Fresnel glow shell
  const atmoGeo = new THREE.SphereGeometry(1.055, 48, 36);
  const atmoMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(paint(initial.theme).atmosphere) },
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
        gl_FragColor = vec4(uColor, clamp(intensity, 0.0, 0.55));
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  globeGroup.add(atmoMesh);

  const pinsGroup = new THREE.Group();
  globeGroup.add(pinsGroup);
  const arcsGroup = new THREE.Group();
  globeGroup.add(arcsGroup);

  const pinGeo = new THREE.SphereGeometry(0.015, 12, 12);
  const clusterGeo = new THREE.SphereGeometry(0.022, 14, 14);
  const sharedPinMaterials = {
    city: new THREE.MeshBasicMaterial({ color: 0xc40050 }),
    place: new THREE.MeshBasicMaterial({ color: 0x0b7a82 }),
    saved: new THREE.MeshBasicMaterial({ color: 0x1b355e }),
    selected: new THREE.MeshBasicMaterial({ color: 0xd9480f }),
    cluster: new THREE.MeshBasicMaterial({ color: 0x26c2c7 }),
  };
  const sharedMatSet = new Set<import('three').Material>(Object.values(sharedPinMaterials));

  const position = new THREE.Vector3();
  const placement = new THREE.Matrix4();

  let current = initial;
  let lastTextureKey = '';

  let interactiveMeshes: Array<{
    batch: import('three').InstancedMesh;
    count: number;
    scaleFactor: number;
    visible: boolean;
    position: import('three').Vector3;
    kind: 'pin' | 'cluster';
    id: string;
    name: string;
    lat: number;
    lng: number;
  }> = [];

  function syncRotationAndCamera(st: ThreeGlobeState) {
    const yaw = -(st.rotLng + 90) * (Math.PI / 180);
    const pitch = st.rotLat * (Math.PI / 180);
    globeGroup.rotation.order = 'XYZ';
    globeGroup.rotation.y = yaw;
    globeGroup.rotation.x = pitch;

    camera.position.z = cameraDistance(st.scale);
    atmoMesh.visible = !st.light;
    arcsGroup.visible = !st.light || st.layer === 'trips';
  }

  function rebuildTexture(st: ThreeGlobeState) {
    // Cities change pin highlighting only. Rasterize the land once per country selection.
    const country = st.countries.find(c => c.id === st.selectedId || 'country:' + c.id === st.selectedId);
    const key = `${st.theme}|${st.countries.length}|${country?.id ?? ''}|${[...st.visited].sort().join(',')}|${[...st.want].sort().join(',')}`;
    if (key === lastTextureKey) return;
    lastTextureKey = key;
    drawEquirectangularTexture(texCanvas, st.countries, st.visited, st.want, st.selectedId, paint(st.theme));
    texture.needsUpdate = true;
    const p = paint(st.theme);
    atmoMat.uniforms.uColor.value.set(p.atmosphere);
    rimLight.color.set(p.atmosphere);
    sharedPinMaterials.city.color.set(p.pinCity);
    sharedPinMaterials.place.color.set(p.pinPlace);
    sharedPinMaterials.saved.color.set(p.pinSaved);
    sharedPinMaterials.selected.color.set(p.pinSelected);
    sharedPinMaterials.cluster.color.set(p.arcEnd);
  }

  function clearGroup(group: import('three').Group) {
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      if (child instanceof THREE.InstancedMesh) child.dispose();
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        const mat = child.material;
        if (Array.isArray(mat)) {
          mat.forEach(m => { if (!sharedMatSet.has(m)) m.dispose(); });
        } else if (mat && !sharedMatSet.has(mat)) {
          mat.dispose();
        }
        if (child.geometry !== pinGeo && child.geometry !== clusterGeo) {
          child.geometry.dispose();
        }
      }
    }
  }

  function rebuildPinsAndArcs(st: ThreeGlobeState) {
    const p = paint(st.theme);
    const activePins: MapPin[] = [
      ...(st.layer === 'countries' ? [] : st.cities.map(c => ({ ...c, kind: 'city' as const }))),
      ...(st.layer === 'places' ? st.places.map(c => ({ ...c, kind: 'place' as const })) : []),
      ...st.saved.map(c => ({ ...c, kind: 'saved' as const })),
    ];
    clearGroup(pinsGroup);
    clearGroup(arcsGroup);
    interactiveMeshes = [];

    const clusters = clusterPins(activePins, st.scale, st.selectedId);
    // One draw call per material instead of a separate mesh per city.
    const batches = new Map<import('three').Material, import('three').InstancedMesh>();
    clusters.sort((a, b) => Number(b.id === st.selectedId) - Number(a.id === st.selectedId) || b.count - a.count);
    for (const c of clusters) {
      const isSelected = c.count === 1 && c.id === st.selectedId;
      const firstKind = c.members[0]?.kind ?? 'city';
      const mat = isSelected
        ? sharedPinMaterials.selected
        : c.count > 1
          ? sharedPinMaterials.cluster
          : firstKind === 'saved'
            ? sharedPinMaterials.saved
            : firstKind === 'place'
              ? sharedPinMaterials.place
              : sharedPinMaterials.city;

      let batch = batches.get(mat);
      if (!batch) {
        batch = new THREE.InstancedMesh(c.count > 1 ? clusterGeo : pinGeo, mat, clusters.length);
        batch.frustumCulled = false; // The visible instances change on every rotation.
        batch.count = 0;
        batches.set(mat, batch);
        pinsGroup.add(batch);
      }
      const center = new THREE.Vector3(...latLngToVec3(c.lat, c.lng, 1));
      const scaleFactor = isSelected ? 1.55 : c.count > 1 ? Math.min(1.8, 1 + Math.log10(c.count) * 0.45) : 1 / Math.pow(Math.max(1, st.scale), 0.25);
      interactiveMeshes.push({
        batch, count: c.count, scaleFactor, visible: false,
        position: center,
        kind: c.count > 1 ? 'cluster' : 'pin',
        id: c.id,
        name: c.label,
        lat: c.lat,
        lng: c.lng,
      });
    }

    // Subtle 3D great-circle arcs connecting up to 12 city pins in Passport / trips view
    if (options.arcs !== false && (st.layer === 'trips' || st.layer === 'cities') && st.cities.length >= 2 && st.cities.length <= 40) {
      const arcPoints = st.cities.slice(0, 12);
      for (let i = 0; i < arcPoints.length - 1; i++) {
        const a = arcPoints[i]!;
        const b = arcPoints[i + 1]!;
        const v1 = new THREE.Vector3(...latLngToVec3(a.lat, a.lng, 1.01));
        const v2 = new THREE.Vector3(...latLngToVec3(b.lat, b.lng, 1.01));
        const dist = v1.distanceTo(v2);
        if (dist < 0.04) continue;
        const mid = v1.clone().add(v2).multiplyScalar(0.5);
        // Guard exact antipodal pairs so the midpoint never collapses through the globe center
        if (mid.lengthSq() < 1e-4) {
          mid.set(0, 1, 0);
        }
        mid.normalize().multiplyScalar(1.04 + Math.min(0.28, dist * 0.16));
        const curve = new THREE.QuadraticBezierCurve3(v1, mid, v2);
        const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
        const mat = new THREE.LineBasicMaterial({
          color: new THREE.Color(i % 2 === 0 ? p.arcStart : p.arcEnd),
          transparent: true,
          opacity: 0.65,
        });
        arcsGroup.add(new THREE.Line(geo, mat));
      }
    }
  }

  function render() {
    syncRotationAndCamera(current);
    globeGroup.updateMatrixWorld(true);
    for (const batch of pinsGroup.children) (batch as import('three').InstancedMesh).count = 0;
    for (const pin of interactiveMeshes) {
      position.copy(pin.position).applyMatrix4(globeGroup.matrixWorld);
      const size = pin.scaleFactor * horizonScale(position.z, camera.position.z);
      pin.visible = size > 0.05;
      if (!pin.visible) continue;
      placement.makeScale(size, size, size);
      placement.setPosition(pin.position);
      pin.batch.setMatrixAt(pin.batch.count++, placement);
    }
    for (const batch of pinsGroup.children) {
      (batch as import('three').InstancedMesh).instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (!ink) return;
    ink.clearRect(0, 0, renderedWidth, renderedHeight);
    occupied.length = 0;
    // Reserve the selected point first. Omitted labels leave their original pins clickable.
    for (const pin of interactiveMeshes) {
      if (!pin.visible || (pin.count === 1 && pin.id !== current.selectedId)) continue;
      position.copy(pin.position).applyMatrix4(globeGroup.matrixWorld);
      if (position.z * camera.position.z <= 1.08) continue;
      position.project(camera);
      const x = Math.round((position.x + 1) * renderedWidth / 2);
      const y = Math.round((1 - position.y) * renderedHeight / 2);
      if (x < 14 || x > renderedWidth - 14 || y < 14 || y > renderedHeight - 14) continue;
      let crowded = false;
      for (let i = 0; i < occupied.length; i += 2) {
        if ((x - occupied[i]!) ** 2 + (y - occupied[i + 1]!) ** 2 < 28 ** 2) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
      occupied.push(x, y);
      ink.beginPath();
      ink.arc(x, y, pin.count === 1 ? 7 : 12, 0, Math.PI * 2);
      ink.fillStyle = pin.count === 1 ? '#c90051' : '#043e48';
      ink.fill();
      ink.strokeStyle = pin.count === 1 ? '#fffaf1' : '#54e4dd';
      ink.lineWidth = 2;
      ink.stroke();
      if (pin.count > 1) {
        ink.fillStyle = '#fffaf1';
        ink.fillText(String(pin.count), x, y + 0.5, 20);
      }
    }
  }

  let renderedWidth = 0, renderedHeight = 0;
  function resize(width: number, height: number) {
    if (width < 8 || height < 8) return;
    if (renderedWidth === width && renderedHeight === height) return;
    renderedWidth = width;
    renderedHeight = height;
    camera.aspect = width / height;
    camera.fov = 2 * Math.atan(height / (2 * globeFocal(width, height))) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    const ratio = renderer.getPixelRatio();
    badges.width = Math.round(width * ratio);
    badges.height = Math.round(height * ratio);
    if (ink) {
      ink.setTransform(ratio, 0, 0, ratio, 0, 0);
      ink.font = 'bold 12px system-ui, sans-serif';
      ink.textAlign = 'center';
      ink.textBaseline = 'middle';
    }
    render();
  }

  function update(st: ThreeGlobeState) {
    const prev = current;
    if (st.rotLng === prev.rotLng && st.rotLat === prev.rotLat && st.scale === prev.scale
      && st.light === prev.light && st.theme === prev.theme && st.selectedId === prev.selectedId
      && st.layer === prev.layer && st.countries === prev.countries && st.visited === prev.visited
      && st.want === prev.want && st.cities === prev.cities && st.saved === prev.saved
      && st.places === prev.places) return;
    if (st.countries !== prev.countries) lastTextureKey = '';
    current = st;
    if (st.light !== prev.light) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, st.light ? 1 : 2));
    // Camera motion never needs to rebuild data or serialize the entire marker array.
    const changed = st.theme !== prev.theme || st.selectedId !== prev.selectedId;
    if (changed || st.countries !== prev.countries || st.visited !== prev.visited || st.want !== prev.want) rebuildTexture(st);
    const bucket = (z: number) => z >= 3.2 ? 'individual' : Math.floor(z * 2);
    if (changed || st.layer !== prev.layer || st.cities !== prev.cities || st.saved !== prev.saved
      || st.places !== prev.places || bucket(st.scale) !== bucket(prev.scale)) rebuildPinsAndArcs(st);
    render();
  }

  function pickAt(clientX: number, clientY: number) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return null;
    // Keep a minimum CSS-pixel hit radius even on high DPI touch screens.
    let closest = 18 * 18;
    let found: typeof interactiveMeshes[number] | undefined;
    for (const candidate of interactiveMeshes) {
      if (!candidate.visible) continue;
      position.copy(candidate.position).applyMatrix4(globeGroup.matrixWorld);
      // At the horizon the surface normal is perpendicular to the camera ray.
      if (position.z * camera.position.z <= 1) continue;
      position.project(camera);
      const dx = (position.x + 1) * rect.width / 2 + rect.left - clientX;
      const dy = (1 - position.y) * rect.height / 2 + rect.top - clientY;
      const distance = dx * dx + dy * dy;
      if (distance < closest) {
        found = candidate;
        closest = distance;
      }
    }
    return found ? { kind: found.kind, id: found.id, name: found.name, lat: found.lat, lng: found.lng } : null;
  }

  function unprojectPoint(clientX: number, clientY: number) {
    const { left, top, width, height } = renderer.domElement.getBoundingClientRect();
    if (width < 8 || height < 8) return null;
    return sphereLocation(current, { x: clientX - left, y: clientY - top, width, height });
  }

  const hostRect = host.getBoundingClientRect();
  const w = hostRect.width >= 8 ? hostRect.width : (initialRect?.width && initialRect.width >= 8 ? initialRect.width : 640);
  const h = hostRect.height >= 8 ? hostRect.height : (initialRect?.height && initialRect.height >= 8 ? initialRect.height : 420);
  rebuildTexture(initial);
  rebuildPinsAndArcs(initial);
  resize(w, h);

  return {
    update,
    resize,
    pickAt,
    unprojectPoint,
    dispose() {
      renderer.domElement.removeEventListener('webglcontextlost', handleLost, false);
      clearGroup(pinsGroup);
      clearGroup(arcsGroup);
      Object.values(sharedPinMaterials).forEach(m => m.dispose());
      sphereGeo.dispose();
      sphereMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      pinGeo.dispose();
      clusterGeo.dispose();
      texture.dispose();
      renderer.dispose();
      badges.remove();
      renderer.domElement.remove();
    },
  };
}
