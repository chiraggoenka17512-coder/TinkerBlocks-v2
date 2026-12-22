import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export interface SolderMaskShaderUniforms {
  uFillProgress: { value: number };
  uEdgeGlowStrength: { value: number };
  uDissolve: { value: number };
}

export interface LedMaterialPair {
  baseColor: THREE.Color;
  material: THREE.MeshBasicMaterial;
  lensMaterial: THREE.MeshPhysicalMaterial;
  setIntensity: (intensity: number) => void;
}

export interface SharedMaterialLibrary {
  solderMask: THREE.MeshPhysicalMaterial;
  solderMaskUniforms: SolderMaskShaderUniforms;
  etchedCopper: THREE.MeshStandardMaterial;
  silkscreen: THREE.MeshStandardMaterial;
  exposedCopper: THREE.MeshStandardMaterial;
  enigGold: THREE.MeshStandardMaterial;
  tinPlate: THREE.MeshStandardMaterial;
  blackEpoxy: THREE.MeshPhysicalMaterial;
  blackPlastic: THREE.MeshStandardMaterial;
  recessDark: THREE.MeshStandardMaterial;
  electrolyticCan: THREE.MeshPhysicalMaterial;
  electrolyticTop: THREE.MeshStandardMaterial;
  electrolyticStripe: THREE.MeshStandardMaterial;
  ceramicCapacitor: THREE.MeshStandardMaterial;
  smdResistor: THREE.MeshStandardMaterial;
  crystalCan: THREE.MeshStandardMaterial;
  resetButtonCap: THREE.MeshPhysicalMaterial;
  seamGlow: THREE.MeshBasicMaterial;
  traceGlow: THREE.MeshBasicMaterial;
  pinLitGlow: THREE.MeshBasicMaterial;
  wireframe: LineMaterial;
  wireframeSubtle: LineMaterial;
  wireframeBright: LineMaterial;
  leds: {
    pwr: LedMaterialPair;
    l: LedMaterialPair;
    tx: LedMaterialPair;
    rx: LedMaterialPair;
  };
  applyBoardRevealShader: (mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial, cacheKey: string) => void;
  createWireframeMaterial: (opacity?: number, linewidth?: number, colorHex?: number) => LineMaterial;
  updateResolution: (width: number, height: number) => void;
  dispose: () => void;
}

function createLedMaterialPair(hex: number): LedMaterialPair {
  const baseColor = new THREE.Color(hex);
  const material = new THREE.MeshBasicMaterial({
    color: baseColor.clone().multiplyScalar(0.06),
    fog: false,
    toneMapped: false,
  });

  const lensMaterial = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    emissive: baseColor.clone(),
    emissiveIntensity: 0.06,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  return {
    baseColor,
    material,
    lensMaterial,
    setIntensity(intensity: number) {
      // Subtle localized bloom glow (avoid excessive washout)
      const clamped = Math.max(0.04, Math.min(1.12, intensity * 0.92));
      material.color.copy(baseColor).multiplyScalar(clamped);
      lensMaterial.emissiveIntensity = clamped * 0.34;
      lensMaterial.opacity = Math.min(0.88, 0.52 + clamped * 0.24);
    },
  };
}

/**
 * Shared PBR + Wireframe Material Library (defined once per WebGL context).
 * Deep classic emerald-green PCB & rich hardware materials with `fog: false` and `toneMapped: false`
 * so the Arduino Uno R3 stands out razor-sharp against the misty slate-grey studio background.
 */
export function createSharedMaterialLibrary(
  viewportWidth: number,
  viewportHeight: number,
): SharedMaterialLibrary {
  const resolution = new THREE.Vector2(Math.max(1, viewportWidth), Math.max(1, viewportHeight));
  const trackedLineMaterials: LineMaterial[] = [];

  const solderMaskUniforms: SolderMaskShaderUniforms = {
    uFillProgress: { value: 0.0 },
    uEdgeGlowStrength: { value: 1.0 },
    uDissolve: { value: 0.0 },
  };

  /**
   * Injects the edge-to-center fill (3.4s - 4.2s) and scroll-exit dissolve into PCB materials
   * while preserving full PBR lighting, bump mapping, clearcoat, and shadows.
   */
  const applyBoardRevealShader = (
    mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
    cacheKey: string,
  ) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFillProgress = solderMaskUniforms.uFillProgress;
      shader.uniforms.uEdgeGlowStrength = solderMaskUniforms.uEdgeGlowStrength;
      shader.uniforms.uDissolve = solderMaskUniforms.uDissolve;

      shader.vertexShader =
        'varying vec3 vBoardLocalPos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vBoardLocalPos = position;`,
        );

      shader.fragmentShader =
        `uniform float uFillProgress;
         uniform float uEdgeGlowStrength;
         uniform float uDissolve;
         varying vec3 vBoardLocalPos;\n` +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          vec2 normXY = vec2(vBoardLocalPos.x / 3.45, vBoardLocalPos.z / 2.70);
          float edgeDist = max(abs(normXY.x), abs(normXY.y));
          float fillThreshold = 1.08 - uFillProgress * 1.15;

          if (uFillProgress < 0.999) {
            if (edgeDist < fillThreshold) {
              discard;
            }
            float frontBand = smoothstep(fillThreshold + 0.11, fillThreshold, edgeDist);
            gl_FragColor.rgb += vec3(0.45, 0.92, 0.68) * frontBand * 0.95 * uEdgeGlowStrength;
          }

          // Smooth scroll-exit dissolve
          gl_FragColor.a *= (1.0 - uDissolve);
          if (gl_FragColor.a < 0.01) discard;
          #include <dithering_fragment>
          `,
        );
    };
    mat.customProgramCacheKey = () => cacheKey;
  };

  // Solder mask (PCB): Deep classic PCB emerald green (#0B5D36)
  const solderMask = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#005A64'),
    roughness: 0.38,
    metalness: 0.05,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
    envMapIntensity: 0.5,
    transparent: true,
    opacity: 1.0,
    fog: false,
    toneMapped: false,
  });
  applyBoardRevealShader(solderMask, 'tinkerblocks_unor4_teal_pcb_base_v1');

  // Etched copper traces under solder mask: luminous metallic teal (#128F9C)
  const etchedCopper = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#128F9C'),
    roughness: 0.28,
    metalness: 0.38,
    envMapIntensity: 0.75,
    fog: false,
    toneMapped: false,
  });

  // Silkscreen text & outlines: Crisp pure white (#FFFFFF), roughness 0.6
  const silkscreen = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFFFFF'),
    roughness: 0.6,
    metalness: 0.0,
    envMapIntensity: 0.35,
    fog: false,
    toneMapped: false,
  });

  // Exposed copper pads & vias: Warm gold-copper (#E5A93C), metalness 0.9, roughness 0.25
  const exposedCopper = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#E5A93C'),
    roughness: 0.25,
    metalness: 0.9,
    envMapIntensity: 0.75,
    fog: false,
    toneMapped: false,
  });

  // ENIG gold pins: Warm gold (#E5A93C) with calibrated roughness/envMapIntensity so pins gleam gold without white bloom blowout
  const enigGold = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D49B32'),
    roughness: 0.32,
    metalness: 0.85,
    envMapIntensity: 0.62,
    fog: false,
    toneMapped: false,
  });

  // Tin/Steel metal (USB-B port, 16MHz crystal, voltage regulator tab): Brushed silver (#DCE2EB), metalness 0.92, roughness 0.22, envMapIntensity 1.6
  const tinPlate = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#DCE2EB'),
    roughness: 0.22,
    metalness: 0.92,
    envMapIntensity: 1.6,
    fog: false,
    toneMapped: false,
  });

  // Black epoxy (ATmega328P chip & SMD ICs): Deep satin black (#0D0E10), roughness 0.4, clearcoat 0.15
  const blackEpoxy = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0D0E10'),
    roughness: 0.4,
    metalness: 0.04,
    clearcoat: 0.15,
    clearcoatRoughness: 0.38,
    envMapIntensity: 0.42,
    fog: false,
    toneMapped: false,
  });

  // Black plastic (headers, barrel jack, reset base): Deep matte charcoal-black (#111316), roughness 0.55
  const blackPlastic = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#111316'),
    roughness: 0.55,
    metalness: 0.02,
    envMapIntensity: 0.32,
    fog: false,
    toneMapped: false,
  });

  // Deep interior recess matte black for pin sockets, USB-B & barrel jack cavities
  const recessDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#040507'),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.08,
    fog: false,
    toneMapped: false,
  });

  // Electrolytic capacitors: Dark navy-black sleeve (#141B29) + bright brushed aluminum top (#E2E7F0) + silver polarity stripe
  const electrolyticCan = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#141B29'),
    roughness: 0.38,
    metalness: 0.18,
    clearcoat: 0.3,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.6,
    fog: false,
    toneMapped: false,
  });

  const electrolyticTop = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#E2E7F0'),
    roughness: 0.22,
    metalness: 0.9,
    envMapIntensity: 1.5,
    fog: false,
    toneMapped: false,
  });

  const electrolyticStripe = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#CFD7E3'),
    roughness: 0.28,
    metalness: 0.72,
    envMapIntensity: 1.1,
    fog: false,
    toneMapped: false,
  });

  // Ceramic capacitor: warm tan (#D6A464)
  const ceramicCapacitor = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#D6A464'),
    roughness: 0.44,
    metalness: 0.05,
    envMapIntensity: 0.45,
    fog: false,
    toneMapped: false,
  });

  // Tiny SMD resistor body: deep dark charcoal (#15181E)
  const smdResistor = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#15181E'),
    roughness: 0.45,
    metalness: 0.05,
    envMapIntensity: 0.35,
    fog: false,
    toneMapped: false,
  });

  // Crystal can: Brushed silver (#DCE2EB) matching tin/steel metal spec
  const crystalCan = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#DCE2EB'),
    roughness: 0.22,
    metalness: 0.92,
    envMapIntensity: 1.6,
    fog: false,
    toneMapped: false,
  });

  // Reset button cap: Vivid hardware red (#E62222), clearcoat 0.4
  const resetButtonCap = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E62222'),
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.4,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.55,
    fog: false,
    toneMapped: false,
  });

  // Subtle localized seam & trace accents (kept understated so crisp physical PCB details lead)
  const seamGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#6CE8A4'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const traceGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#56D692'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  // Toned-down gold sweep accent so header pins never trigger white bloom washout
  const pinLitGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#E5A93C'),
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  // Wireframe materials — UNCHANGED (remains on misty ice-white aesthetic)
  const createWireframeMaterial = (
    opacity = 0.8,
    linewidth = 1.5,
    colorHex = 0xe8f0ff,
  ): LineMaterial => {
    const mat = new LineMaterial({
      color: colorHex,
      linewidth,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      resolution: resolution.clone(),
      worldUnits: false,
      dashed: false,
    });
    mat.toneMapped = false;
    trackedLineMaterials.push(mat);
    return mat;
  };

  const wireframe = createWireframeMaterial(0.8, 1.5, 0xe8f0ff);
  const wireframeSubtle = createWireframeMaterial(0.3, 1.2, 0xe8f0ff);
  const wireframeBright = createWireframeMaterial(0.95, 1.8, 0xffffff);

  // LEDs: Power (#22FF66 green), L (#FFCC00 amber), TX (#FF7700 orange), RX (#FF7700 orange)
  const leds = {
    pwr: createLedMaterialPair(0x22ff66),
    l: createLedMaterialPair(0xffcc00),
    tx: createLedMaterialPair(0xff7700),
    rx: createLedMaterialPair(0xff7700),
  };

  // Ensure every board material explicitly has fog = false and toneMapped = false
  const boardMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = [
    solderMask,
    etchedCopper,
    silkscreen,
    exposedCopper,
    enigGold,
    tinPlate,
    blackEpoxy,
    blackPlastic,
    recessDark,
    electrolyticCan,
    electrolyticTop,
    electrolyticStripe,
    ceramicCapacitor,
    smdResistor,
    crystalCan,
    resetButtonCap,
    leds.pwr.lensMaterial,
    leds.pwr.material,
    leds.l.lensMaterial,
    leds.l.material,
    leds.tx.lensMaterial,
    leds.tx.material,
    leds.rx.lensMaterial,
    leds.rx.material,
  ];
  boardMaterials.forEach((m) => {
    m.fog = false;
    m.toneMapped = false;
    m.needsUpdate = true;
  });

  const updateResolution = (width: number, height: number) => {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    resolution.set(w, h);
    for (const lm of trackedLineMaterials) {
      lm.resolution.set(w, h);
    }
  };

  const dispose = () => {
    solderMask.dispose();
    etchedCopper.dispose();
    silkscreen.dispose();
    exposedCopper.dispose();
    enigGold.dispose();
    tinPlate.dispose();
    blackEpoxy.dispose();
    blackPlastic.dispose();
    recessDark.dispose();
    electrolyticCan.dispose();
    electrolyticTop.dispose();
    electrolyticStripe.dispose();
    ceramicCapacitor.dispose();
    smdResistor.dispose();
    crystalCan.dispose();
    resetButtonCap.dispose();
    seamGlow.dispose();
    traceGlow.dispose();
    pinLitGlow.dispose();
    leds.pwr.material.dispose();
    leds.pwr.lensMaterial.dispose();
    leds.l.material.dispose();
    leds.l.lensMaterial.dispose();
    leds.tx.material.dispose();
    leds.tx.lensMaterial.dispose();
    leds.rx.material.dispose();
    leds.rx.lensMaterial.dispose();
    for (const lm of trackedLineMaterials) {
      lm.dispose();
    }
  };

  return {
    solderMask,
    solderMaskUniforms,
    etchedCopper,
    silkscreen,
    exposedCopper,
    enigGold,
    tinPlate,
    blackEpoxy,
    blackPlastic,
    recessDark,
    electrolyticCan,
    electrolyticTop,
    electrolyticStripe,
    ceramicCapacitor,
    smdResistor,
    crystalCan,
    resetButtonCap,
    seamGlow,
    traceGlow,
    pinLitGlow,
    wireframe,
    wireframeSubtle,
    wireframeBright,
    leds,
    applyBoardRevealShader,
    createWireframeMaterial,
    updateResolution,
    dispose,
  };
}
