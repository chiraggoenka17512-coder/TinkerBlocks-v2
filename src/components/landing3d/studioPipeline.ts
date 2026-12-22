import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

export interface HazeSpriteItem {
  sprite: THREE.Sprite;
  baseX: number;
  baseZ: number;
  baseY: number;
  speedX: number;
  speedZ: number;
  phase: number;
  baseOpacity: number;
}

export interface StudioPipelineHandle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  chromaticPass: ShaderPass;
  grainVignettePass: ShaderPass;
  smaaPass: SMAAPass;
  isSoftwareGl: boolean;
  fog: THREE.FogExp2;
  backdropUniforms: {
    uWhiteFade: { value: number };
  };
  floorGridUniforms: {
    uOpacity: { value: number };
  };
  hazeSprites: HazeSpriteItem[];
  renderFrame: (elapsedSeconds: number) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const ChromaticAberrationShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uAmount: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uAmount;
    varying vec2 vUv;
    void main() {
      if (uAmount <= 0.00001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      vec2 offset = dir * uAmount * dist;
      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      float a = texture2D(tDiffuse, vUv).a;
      gl_FragColor = vec4(r, g, b, a);
    }
  `,
};

const FilmGrainVignetteShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0.0 },
    uGrainAmount: { value: 0.012 },
    uVignetteAmount: { value: 0.22 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainAmount;
    uniform float uVignetteAmount;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 col = texture2D(tDiffuse, vUv);

      // Soft studio vignette (0.15)
      vec2 centered = (vUv - 0.5) * vec2(1.35, 1.0);
      float dist = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.18, 0.98, dist) * uVignetteAmount;
      col.rgb *= vig;

      // Subtle luminance-weighted film grain applied in sRGB space (fades out on dark plastics/shadows)
      float luminance = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
      float grainMask = smoothstep(0.05, 0.35, luminance);
      float grain = hash12(vUv * 950.0 + fract(uTime * 17.3) * 100.0) - 0.5;
      col.rgb = clamp(col.rgb + grain * uGrainAmount * grainMask, 0.0, 1.0);

      gl_FragColor = col;
    }
  `,
};

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Generates a neutral grey procedural studio PMREM environment map
 * so metallic copper, ENIG gold, and tin shields catch crisp softbox reflections.
 */
function buildProceduralStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#9EA4B0');

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  const panels: Array<{ pos: [number, number, number]; scale: [number, number, number]; color: string }> = [
    // Overhead cool-white main softbox
    { pos: [0, 12, 0], scale: [18, 0.3, 14], color: '#EEF3FA' },
    // Upper-left key softbox matching key directional light
    { pos: [-11, 8, 8], scale: [9, 6, 0.3], color: '#F6FAFF' },
    // Soft right fill strip
    { pos: [12, 5, 4], scale: [0.3, 6, 12], color: '#CFD6E2' },
    // Cool back rim softbox
    { pos: [0, 4, -12], scale: [16, 4.5, 0.3], color: '#C6DCF8' },
    // Ground bounce card
    { pos: [0, -8, 0], scale: [24, 0.3, 24], color: '#7D8491' },
  ];

  const createdMaterials: THREE.Material[] = [];
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color) });
    createdMaterials.push(mat);
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
    mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    envScene.add(mesh);
  }

  const renderTarget = pmrem.fromScene(envScene, 0.04);
  boxGeo.dispose();
  createdMaterials.forEach((m) => m.dispose());
  pmrem.dispose();

  return renderTarget.texture;
}

/**
 * Creates a soft procedural mist texture for the 8 drifting additive haze sprites.
 */
function createHazeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(235, 242, 252, 0.92)');
  grad.addColorStop(0.35, 'rgba(216, 226, 240, 0.48)');
  grad.addColorStop(0.7, 'rgba(195, 204, 218, 0.14)');
  grad.addColorStop(1.0, 'rgba(185, 191, 202, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the global TinkerBlocks 3D Studio WebGL2 render pipeline,
 * lighting rig, radial slate-mist backdrop, floor grid, drifting haze sprites,
 * and EffectComposer post-processing stack.
 */
export function createStudioPipeline(
  container: HTMLElement,
  width: number,
  height: number,
): StudioPipelineHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  const isMobile = width < 768;

  const renderer = new THREE.WebGLRenderer({
    antialias: false, // Using SMAAPass in EffectComposer per spec
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  });

  const dpr = isSoftwareGl
    ? 1
    : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  // Height-informed exponential fog (#B9BFCA, density 0.035)
  const fog = new THREE.FogExp2('#B9BFCA', 0.035);
  scene.fog = fog;

  // PerspectiveCamera, FOV 30, near 0.05, far 300
  const camera = new THREE.PerspectiveCamera(30, Math.max(1, width) / Math.max(1, height), 0.05, 300);
  camera.position.set(8.6, 8.2, 11.4);
  camera.lookAt(0, 0.35, 0);

  // Procedural studio PMREM environment map
  const envTexture = buildProceduralStudioEnvironment(renderer);
  scene.environment = envTexture;

  // Radial gradient sky/backdrop dome (#C4C9D2 center to #9A9FAA edges)
  // Rendered behind scene geometry with zero depth writes and optional white intro clear
  const backdropUniforms = {
    uCenterColor: { value: new THREE.Color('#C9CED7') },
    uEdgeColor: { value: new THREE.Color('#8F97A6') },
    uWhiteFade: { value: 1.0 },
  };
  const backdropGeo = new THREE.PlaneGeometry(2, 2);
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: backdropUniforms,
    depthTest: false,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCenterColor;
      uniform vec3 uEdgeColor;
      uniform float uWhiteFade;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.48)) * vec2(1.18, 1.0);
        float r = clamp(length(p) * 1.48, 0.0, 1.0);
        float smoothR = smoothstep(0.0, 1.0, r);
        vec3 bg = mix(uCenterColor, uEdgeColor, smoothR);
        // Subtle lower-horizon studio mist brightness lift
        float horizonGlow = exp(-pow((vUv.y - 0.46) * 3.8, 2.0)) * 0.05;
        bg += vec3(horizonGlow);
        // 0.0 - 0.8s white fog reveal fade
        bg = mix(bg, vec3(0.95, 0.97, 0.99), clamp(uWhiteFade, 0.0, 1.0));
        gl_FragColor = vec4(bg, 1.0);
      }
    `,
  });
  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
  backdropMesh.frustumCulled = false;
  backdropMesh.renderOrder = -1000;
  scene.add(backdropMesh);

  // 3-Point High-Contrast Hardware Studio Lighting Rig
  // 1) Dedicated Key DirectionalLight (#FFFDF8 warm-white, intensity 2.8, upper-left)
  //    Shadow frustum covers both the Arduino Uno R3 (z=0) and the connected Breadboard (z=7.45)
  const keyLight = new THREE.DirectionalLight('#FFFDF8', 2.8);
  keyLight.position.set(-8.2, 14.4, 11.4);
  keyLight.target.position.set(0, 0, 3.4);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 38;
  const shadowExtent = 9.8;
  keyLight.shadow.camera.left = -shadowExtent;
  keyLight.shadow.camera.right = shadowExtent;
  keyLight.shadow.camera.top = shadowExtent;
  keyLight.shadow.camera.bottom = -shadowExtent;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.018;
  keyLight.shadow.radius = 2.4;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // 2) Fill HemisphereLight (#C4C9D2 sky / #5A6270 ground, restrained intensity 0.42 for rich shadow depth)
  const hemiFill = new THREE.HemisphereLight('#C4C9D2', '#5A6270', 0.42);
  hemiFill.position.set(0, 20, 0);
  scene.add(hemiFill);

  // 3) Cool blue-white Rim DirectionalLight (#B8D8FF, intensity 1.8) from behind-right
  //    Catches beveled PCB edges, brushed silver USB-B shell, jumper wires, and breadboard
  const rimLight = new THREE.DirectionalLight('#B8D8FF', 1.8);
  rimLight.position.set(9.2, 5.2, -9.8);
  scene.add(rimLight);

  // Floor Plane: Shadow receiver + custom subtle 1-unit (1 cm) grid (6% opacity, fading with distance)
  const shadowFloorGeo = new THREE.PlaneGeometry(54, 54);
  const shadowFloorMat = new THREE.ShadowMaterial({
    color: new THREE.Color('#2E3645'),
    opacity: 0.28,
    transparent: true,
    depthWrite: false,
  });
  const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.set(0, -0.004, 3.5);
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  const floorGridUniforms = {
    uOpacity: { value: 0.11 },
    uGridColor: { value: new THREE.Color('#242C3B') },
    uFogColor: { value: new THREE.Color('#B9BFCA') },
  };
  const floorGridGeo = new THREE.PlaneGeometry(96, 96);
  const floorGridMat = new THREE.ShaderMaterial({
    uniforms: floorGridUniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uGridColor;
      varying vec3 vWorldPos;

      void main() {
        // 1-unit (1 cm) precision drafting grid lines using screen-space derivatives
        vec2 coord = vWorldPos.xz;
        vec2 grid = abs(fract(coord - 0.5) - 0.5) / max(fwidth(coord), vec2(0.0001));
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);

        // Crisp 5 cm major drafting divisions + subtle intersection crosshair ticks
        vec2 coord5 = coord * 0.2;
        vec2 f5 = abs(fract(coord5 - 0.5) - 0.5);
        vec2 grid5 = f5 / max(fwidth(coord5), vec2(0.0001));
        float majorLine = 1.0 - min(min(grid5.x, grid5.y), 1.0);

        // Small architectural '+' tick marks at 5 cm intersections
        vec2 tickDist = f5 * 5.0; // in cm from nearest 5cm intersection
        float tickX = (1.0 - smoothstep(0.0, max(fwidth(coord.y) * 1.4, 0.02), tickDist.y)) * step(tickDist.x, 0.26);
        float tickY = (1.0 - smoothstep(0.0, max(fwidth(coord.x) * 1.4, 0.02), tickDist.x)) * step(tickDist.y, 0.26);
        float crossTick = max(tickX, tickY);

        // Centered cleanly between Arduino Uno (z=0) and Breadboard (z=7.45)
        float dist = length(vWorldPos.xz - vec2(0.0, 3.5));
        float radialFade = 1.0 - smoothstep(10.0, 44.0, dist);
        float alpha = (line * uOpacity * 0.62 + majorLine * uOpacity * 1.15 + crossTick * uOpacity * 0.85) * radialFade;
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(uGridColor, alpha);
      }
    `,
  });
  const floorGrid = new THREE.Mesh(floorGridGeo, floorGridMat);
  floorGrid.rotation.x = -Math.PI / 2;
  floorGrid.position.set(0, 0.0, 3.5);
  floorGrid.renderOrder = 2;
  scene.add(floorGrid);

  // 8 drifting additive haze billboard sprites near the floor (4% opacity)
  const hazeTexture = createHazeTexture();
  const hazeSprites: HazeSpriteItem[] = [];
  const hazeConfigs: Array<{ x: number; y: number; z: number; scale: number; sx: number; sz: number; phase: number }> = [
    { x: -6.2, y: 0.75, z: -2.4, scale: 9.5, sx: 0.14, sz: 0.05, phase: 0.2 },
    { x: 5.8, y: 0.9, z: -4.2, scale: 11.0, sx: -0.11, sz: 0.06, phase: 1.1 },
    { x: -3.2, y: 0.55, z: 4.5, scale: 8.5, sx: 0.09, sz: -0.05, phase: 2.3 },
    { x: 4.2, y: 0.65, z: 3.4, scale: 9.0, sx: -0.13, sz: -0.04, phase: 3.1 },
    { x: 0.4, y: 0.48, z: -6.4, scale: 12.5, sx: 0.08, sz: 0.03, phase: 4.0 },
    { x: -7.6, y: 1.1, z: 2.2, scale: 10.5, sx: 0.12, sz: -0.06, phase: 4.9 },
    { x: 7.4, y: 1.05, z: -0.6, scale: 10.2, sx: -0.1, sz: 0.05, phase: 5.7 },
    { x: -0.6, y: 0.42, z: 6.2, scale: 9.2, sx: 0.07, sz: -0.03, phase: 0.8 },
  ];

  const hazeMaterials: THREE.SpriteMaterial[] = [];
  for (const cfg of hazeConfigs) {
    const mat = new THREE.SpriteMaterial({
      map: hazeTexture,
      color: new THREE.Color('#E8EFFA'),
      transparent: true,
      opacity: 0.04,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    });
    hazeMaterials.push(mat);
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(cfg.x, cfg.y, cfg.z);
    sprite.scale.set(cfg.scale, cfg.scale * 0.42, 1);
    sprite.renderOrder = 3;
    scene.add(sprite);

    hazeSprites.push({
      sprite,
      baseX: cfg.x,
      baseY: cfg.y,
      baseZ: cfg.z,
      speedX: cfg.sx,
      speedZ: cfg.sz,
      phase: cfg.phase,
      baseOpacity: 0.04,
    });
  }

  // Post-Processing Stack (EffectComposer):
  // RenderPass -> UnrealBloomPass -> ChromaticAberration -> OutputPass -> SMAAPass -> FilmGrain+Vignette
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.55, // strength
    0.4,  // radius
    0.85, // threshold
  );
  composer.addPass(bloomPass);

  const chromaticPass = new ShaderPass(ChromaticAberrationShader);
  composer.addPass(chromaticPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const smaaPass = new SMAAPass();
  smaaPass.setSize(width * dpr, height * dpr);
  composer.addPass(smaaPass);

  const grainVignettePass = new ShaderPass(FilmGrainVignetteShader);
  composer.addPass(grainVignettePass);

  const renderFrame = (elapsedSeconds: number) => {
    // Animate drifting haze sprites near floor
    for (const h of hazeSprites) {
      h.sprite.position.x = h.baseX + Math.sin(elapsedSeconds * h.speedX + h.phase) * 1.45;
      h.sprite.position.z = h.baseZ + Math.cos(elapsedSeconds * h.speedZ + h.phase) * 0.95;
      h.sprite.position.y = h.baseY + Math.sin(elapsedSeconds * 0.25 + h.phase) * 0.12;
    }

    grainVignettePass.uniforms.uTime.value = elapsedSeconds;

    if (isSoftwareGl) {
      renderer.render(scene, camera);
    } else {
      composer.render();
    }
  };

  const resize = (nextW: number, nextH: number) => {
    const safeW = Math.max(1, nextW);
    const safeH = Math.max(1, nextH);
    const nextMobile = safeW < 768;
    const nextDpr = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, nextMobile ? 1.5 : 2);

    camera.aspect = safeW / safeH;
    camera.updateProjectionMatrix();

    renderer.setPixelRatio(nextDpr);
    renderer.setSize(safeW, safeH);

    composer.setPixelRatio(nextDpr);
    composer.setSize(safeW, safeH);
    bloomPass.resolution.set(safeW, safeH);
    smaaPass.setSize(safeW * nextDpr, safeH * nextDpr);
  };

  const dispose = () => {
    composer.dispose();
    backdropGeo.dispose();
    backdropMat.dispose();
    shadowFloorGeo.dispose();
    shadowFloorMat.dispose();
    floorGridGeo.dispose();
    floorGridMat.dispose();
    hazeTexture.dispose();
    hazeMaterials.forEach((m) => m.dispose());
    envTexture.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    renderer,
    scene,
    camera,
    composer,
    bloomPass,
    chromaticPass,
    grainVignettePass,
    smaaPass,
    isSoftwareGl,
    fog,
    backdropUniforms,
    floorGridUniforms,
    hazeSprites,
    renderFrame,
    resize,
    dispose,
  };
}
