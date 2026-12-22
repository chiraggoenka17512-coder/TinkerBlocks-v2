import * as THREE from 'three';
import type { BoardId } from '../../arduino/types';
import {
  addDetailedIcChip,
  addDetailedMicroUsbPort,
  addDetailedMountingHoles,
  addDetailedPinHeaderStrip,
  addDetailedRfShield,
  addDetailedSmdPassives,
  addDetailedTactButton,
  addDetailedUsbCPort,
  createBeveledPcbGeometry,
  createBoardPbrMaterialKit,
  createSynchronizedPcbMaps,
  roundedBox,
  upgradeHardwareGroupPbrAndShadows,
  type BoardPbrMaterialKit,
  type PcbSurfaceHelpers,
  type TrackFn,
} from './pcbDetailKit';
import { attachBoardPinLegendRails } from './boardPinLabels3D';
import {
  createRaspberryPiPicoModel3D,
  createRaspberryPiSbcModel3D,
  createRaspberryPiZeroModel3D,
} from './raspberryPiModels3D';
import {
  ESP32_C3_D,
  ESP32_C3_SILKSCREEN_BOT,
  ESP32_C3_SILKSCREEN_TOP,
  ESP32_C3_W,
  ESP32_D,
  ESP32_S3_D,
  ESP32_S3_SILKSCREEN_BOT,
  ESP32_S3_SILKSCREEN_TOP,
  ESP32_S3_W,
  ESP32_SILKSCREEN_BOT,
  ESP32_SILKSCREEN_TOP,
  ESP32_W,
  PITCH,
  UNO_PCB_BOTTOM_Y,
  UNO_PCB_TOP_Y,
  UNO_POS,
  UNO_THICK,
} from './socketRegistry';
import { createUnoModel3D, type UnoModelHandle } from './unoModel3D';
import { createContactShadowTexture } from './workbenchScene';

export type BoardModelHandle = UnoModelHandle;

const _tmpColor = new THREE.Color();

function addEspCarrier(params: {
  group: THREE.Group;
  width: number;
  depth: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, width, depth, kit, track } = params;
  const plinth = new THREE.Mesh(
    track(roundedBox(width + 0.18, UNO_PCB_BOTTOM_Y * 0.62, depth + 0.18, 0.03, 2)),
    kit.darkCharcoal,
  );
  plinth.position.y = UNO_PCB_BOTTOM_Y * 0.31;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const postGeo = track(new THREE.CylinderGeometry(0.1, 0.11, UNO_PCB_BOTTOM_Y, 12));
  const ox = width / 2 - 0.32;
  const oz = depth / 2 - 0.32;
  for (const [sx, sz] of [
    [-ox, -oz],
    [ox, -oz],
    [-ox, oz],
    [ox, oz],
  ]) {
    const post = new THREE.Mesh(postGeo, kit.enigGold);
    post.position.set(sx, UNO_PCB_BOTTOM_Y / 2, sz);
    group.add(post);
  }
}

/**
 * Draws a raised, shiny ENIG gold PCB Meander Wi-Fi / BLE 2.4GHz antenna
 * simultaneously onto Albedo, Bump, and Roughness maps.
 */
function drawGoldMeanderAntenna(
  aCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  h: PcbSurfaceHelpers,
  ax: number,
  ampZ = 0.46,
  spanX = 0.56,
): void {
  // Dark keepout FR4 substrate area beneath antenna
  aCtx.fillStyle = '#090D14';
  aCtx.fillRect(h.px(ax - 0.08), h.pz(-ampZ - 0.12), h.bw(spanX + 0.18), h.bh((ampZ + 0.12) * 2));

  const tracePath = (ctx: CanvasRenderingContext2D, color: string, lw: number) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(h.px(ax), h.pz(ampZ));
    ctx.lineTo(h.px(ax + spanX), h.pz(ampZ));
    ctx.lineTo(h.px(ax + spanX), h.pz(ampZ * 0.48));
    ctx.lineTo(h.px(ax + spanX * 0.28), h.pz(ampZ * 0.48));
    ctx.lineTo(h.px(ax + spanX * 0.28), h.pz(-ampZ * 0.04));
    ctx.lineTo(h.px(ax + spanX), h.pz(-ampZ * 0.04));
    ctx.lineTo(h.px(ax + spanX), h.pz(-ampZ * 0.56));
    ctx.lineTo(h.px(ax + spanX * 0.28), h.pz(-ampZ * 0.56));
    ctx.lineTo(h.px(ax + spanX * 0.28), h.pz(-ampZ));
    ctx.lineTo(h.px(ax + spanX), h.pz(-ampZ));
    ctx.stroke();
    ctx.restore();
  };

  tracePath(aCtx, '#E5AE3C', 0.056 * h.sc);
  tracePath(bCtx, '#F4F4F4', 0.062 * h.sc);
  tracePath(rCtx, '#282828', 0.06 * h.sc);
}

// ============================================================================
// 1. ESP32 DevKit V1 (ESP-WROOM-32 Dual-Core Wi-Fi + BLE)
// ============================================================================
function createEsp32Model3D(maxAnisotropy: number, track: TrackFn): BoardModelHandle {
  const group = new THREE.Group();
  group.position.copy(UNO_POS);
  const kit = createBoardPbrMaterialKit(maxAnisotropy, track);

  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(7.0, 4.3)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.86,
      }),
    ),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.008;
  group.add(contactPlane);

  addEspCarrier({ group, width: ESP32_W, depth: ESP32_D, kit, track });

  const startX = -((15 - 1) * PITCH) / 2 + 0.18;

  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: ESP32_W,
    depthCm: ESP32_D,
    texWidth: 1792,
    maxAnisotropy,
    track,
    maskColors: ['#1C222D', '#141923', '#0D1119'],
    traceOutlineColor: '#070A10',
    traceColor: '#3B4A64',
    pourColor: 'rgba(68, 86, 118, 0.26)',
    grooveColor: '#07090E',
    grooveHighlightColor: 'rgba(148, 163, 184, 0.24)',
    drawBoardDetail: (aCtx, bCtx, rCtx, h) => {
      h.drawCopperPour(-2.35, -0.95, 4.15, 1.9);

      // 45° routed copper bus traces from ESP-WROOM-32 module to both 15-pin headers
      for (let i = 0; i < 15; i++) {
        const sx = startX + i * PITCH;
        const modX = 0.35 + (i - 7) * 0.09;
        h.drawTrace(
          [
            [modX, -0.58],
            [sx, -0.88],
            [sx, -1.16],
          ],
          0.028,
        );
        h.drawTrace(
          [
            [modX, 0.58],
            [sx, 0.88],
            [sx, 1.16],
          ],
          0.028,
        );
        if (i % 2 === 0) {
          h.drawVia(sx + 0.07, -0.78, 0.036, 0.015);
          h.drawVia(sx + 0.07, 0.78, 0.036, 0.015);
        }
      }

      // USB UART differential pair from Micro-USB -> CP2102 -> ESP-WROOM-32
      h.drawTrace(
        [
          [-ESP32_W / 2 + 0.56, -0.08],
          [-1.32, -0.08],
          [-0.4, -0.2],
          [0.2, -0.2],
        ],
        0.028,
      );
      h.drawTrace(
        [
          [-ESP32_W / 2 + 0.56, 0.08],
          [-1.32, 0.08],
          [-0.4, 0.16],
          [0.2, 0.16],
        ],
        0.028,
      );

      // Raised Gold PCB Meander Wi-Fi/BLE Antenna on right nose
      drawGoldMeanderAntenna(aCtx, bCtx, rCtx, h, 2.02, 0.46, 0.56);

      // Baked contact AO shadows under all components
      h.drawContactAo(1.02, 0, 1.98, 1.68, 0.52);
      h.drawContactAo(-ESP32_W / 2 + 0.28, 0, 0.78, 0.92, 0.48);
      h.drawContactAo(-1.32, 0, 0.62, 0.62, 0.42);
      h.drawContactAo(-0.55, 0.36, 0.62, 0.46, 0.4);
      h.drawContactAo(-2.02, -0.56, 0.48, 0.42, 0.38);
      h.drawContactAo(-2.02, 0.56, 0.48, 0.42, 0.38);
      h.drawContactAo(0.18, -1.16, 15 * PITCH + 0.18, 0.34, 0.42);
      h.drawContactAo(0.18, 1.16, 15 * PITCH + 0.18, 0.34, 0.42);

      // Crisp GPIO Silkscreen
      ESP32_SILKSCREEN_TOP.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -0.84, 0.082, { rotate: -Math.PI / 2 });
      });
      ESP32_SILKSCREEN_BOT.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, 0.84, 0.082, { rotate: -Math.PI / 2 });
      });

      h.drawSilkText('ESP32', -2.42, -0.62, 0.135, {
        align: 'left',
        color: '#38BDF8',
        font: `800 ${Math.round(0.135 * h.sc)}px "Outfit", sans-serif`,
      });
      h.drawSilkText('DEVKIT V1', -2.42, 0.68, 0.075, { align: 'left', color: '#CBD5E1' });
      h.drawSilkText('EN', -1.66, -0.56, 0.068);
      h.drawSilkText('BOOT', -1.64, 0.56, 0.068);
      h.drawSilkText('PWR', -1.04, 0.52, 0.056);
      h.drawSilkText('IO2', -1.04, -0.52, 0.056);
    },
  });

  const pcbTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.022,
      roughnessMap: pcbMaps.roughnessMap,
      roughness: 1.0,
      metalnessMap: pcbMaps.metalnessMap,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  const pcbEdgeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x151a23, roughness: 0.56, metalness: 0.05 }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(ESP32_W, ESP32_D, UNO_THICK, 0.08, 0.014)),
    [pcbTopMat, pcbEdgeMat],
  );
  pcb.position.y = UNO_PCB_BOTTOM_Y;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Brushed-Aluminum ESP-WROOM-32 RF Shield Can with solder skirt & laser etching
  addDetailedRfShield({
    group,
    x: 1.02,
    z: 0,
    w: 1.76,
    d: 1.48,
    h: 0.28,
    title: 'ESP-WROOM-32',
    subtitle: 'Wi-Fi + BLE 4.2',
    badge: '240MHz DUAL CORE',
    maxAnisotropy,
    kit,
    track,
  });

  // Recessed Micro-USB Port on left edge
  addDetailedMicroUsbPort({
    group,
    x: -ESP32_W / 2 + 0.28,
    z: 0,
    facing: 'left',
    kit,
    track,
  });

  // CP2102 USB-to-UART QFN Bridge + AMS1117 3.3V SOT-223 Regulator with copper heatsink tab
  addDetailedIcChip({
    group,
    x: -1.32,
    z: 0,
    w: 0.48,
    d: 0.48,
    h: 0.095,
    title: 'CP2102',
    subtitle: 'SILABS',
    leadsPerSide: 7,
    maxAnisotropy,
    kit,
    track,
  });
  addDetailedIcChip({
    group,
    x: -0.52,
    z: 0.34,
    w: 0.46,
    d: 0.32,
    h: 0.12,
    title: 'AMS1117',
    subtitle: '3.3V',
    leadsPerSide: 3,
    maxAnisotropy,
    kit,
    track,
  });
  const regTab = new THREE.Mesh(track(roundedBox(0.28, 0.04, 0.14, 0.01, 1)), kit.chromeMetal);
  regTab.position.set(-0.52, UNO_PCB_TOP_Y + 0.02, 0.56);
  group.add(regTab);

  // Tantalum yellow bypass cap + dense SMD ceramic caps & resistors
  const tantCap = new THREE.Mesh(
    track(roundedBox(0.26, 0.11, 0.16, 0.02, 2)),
    track(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.36, metalness: 0.08 })),
  );
  tantCap.position.set(-0.52, UNO_PCB_TOP_Y + 0.055, -0.32);
  tantCap.castShadow = true;
  group.add(tantCap);

  addDetailedSmdPassives({
    group,
    capacitors: [
      [-1.72, -0.26, 0],
      [-1.72, 0.26, 0],
      [-0.92, -0.32, Math.PI / 2],
      [-0.92, 0.28, Math.PI / 2],
      [-0.14, -0.42, 0],
      [-0.14, 0.42, 0],
      [-0.14, 0.02, 0],
    ],
    resistors: [
      [-1.56, -0.44, 0],
      [-1.56, 0.44, 0],
      [-1.08, 0.36, 0],
      [-1.08, -0.36, 0],
      [-0.52, -0.54, 0],
      [-0.14, -0.2, Math.PI / 2],
    ],
    kit,
    track,
  });

  // Dual 15-pin Female Header Strips with gold rims & recessed dark cavities
  addDetailedPinHeaderStrip({
    group,
    startX,
    zPositions: [-1.16, 1.16],
    count: 15,
    style: 'female',
    kit,
    track,
  });

  // Tactile BOOT + Interactive EN (Reset) Buttons
  addDetailedTactButton({
    group,
    x: -2.02,
    z: 0.56,
    capColorHex: 0x334155,
    scale: 1.0,
    kit,
    track,
  });

  const enBtn = addDetailedTactButton({
    group,
    x: -2.02,
    z: -0.56,
    capColorHex: 0xf8fafc,
    scale: 1.05,
    kit,
    track,
  });
  const resetBtn = enBtn.plunger;
  const resetBtnMat = resetBtn.material as THREE.MeshPhysicalMaterial;
  const resetHitMesh = enBtn.hitMesh;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: 'ESP32 EN (Reset)',
    labelWorldPos: new THREE.Vector3(UNO_POS.x - 2.02, UNO_PCB_TOP_Y + 0.42, UNO_POS.z - 0.56),
  };

  // Status LEDs (Red Power LED + Signature Cyan/Blue GPIO2 LED)
  const makeLed = (x: number, z: number, hex: number) => {
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: hex,
        emissiveIntensity: 0,
        roughness: 0.22,
        toneMapped: false,
      }),
    );
    const mesh = new THREE.Mesh(track(roundedBox(0.15, 0.075, 0.1, 0.014, 2)), mat);
    mesh.position.set(x, UNO_PCB_TOP_Y + 0.038, z);
    group.add(mesh);
    return mat;
  };
  const pwrMat = makeLed(-1.32, 0.48, 0xef4444);
  const blueLedMat = makeLed(-1.32, -0.48, 0x38bdf8);

  const blueLight = new THREE.PointLight(0x38bdf8, 0, 2.0, 2);
  blueLight.position.set(-1.32, UNO_PCB_TOP_Y + 0.22, -0.48);
  group.add(blueLight);

  let resetDepth = 0;
  const restBtnY = resetBtn.position.y;

  return {
    group,
    resetHitMesh,
    triggerResetPress: () => {
      resetDepth = 0.045;
    },
    updateVisualState: ({ ledPower, led13, ledTX, hoverReset, delta }) => {
      resetDepth = THREE.MathUtils.damp(resetDepth, 0, 14, delta);
      resetBtn.position.y = restBtnY - resetDepth;
      resetBtnMat.emissive.setHex(hoverReset ? 0x0284c7 : 0x000000);

      pwrMat.emissiveIntensity = THREE.MathUtils.damp(
        pwrMat.emissiveIntensity,
        ledPower ? 3.4 : 0,
        16,
        delta,
      );
      _tmpColor.setHex(ledPower ? 0xfca5a5 : 0x334155);
      pwrMat.color.lerp(_tmpColor, Math.min(1, delta * 14));

      const blueActive = led13 || ledTX;
      blueLedMat.emissiveIntensity = THREE.MathUtils.damp(
        blueLedMat.emissiveIntensity,
        blueActive ? 3.8 : 0,
        20,
        delta,
      );
      _tmpColor.setHex(blueActive ? 0x7dd3fc : 0x334155);
      blueLedMat.color.lerp(_tmpColor, Math.min(1, delta * 18));
      blueLight.intensity = THREE.MathUtils.damp(
        blueLight.intensity,
        blueActive ? 0.85 : 0,
        18,
        delta,
      );
    },
  };
}

// ============================================================================
// 2. ESP32-S3 DevKitC-1 (Dual USB-C + N16R8 + Addressable RGB NeoPixel)
// ============================================================================
function createEsp32S3Model3D(maxAnisotropy: number, track: TrackFn): BoardModelHandle {
  const group = new THREE.Group();
  group.position.copy(UNO_POS);
  const kit = createBoardPbrMaterialKit(maxAnisotropy, track);

  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(7.4, 4.4)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.86,
      }),
    ),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.008;
  group.add(contactPlane);

  addEspCarrier({ group, width: ESP32_S3_W, depth: ESP32_S3_D, kit, track });

  const startX = -((15 - 1) * PITCH) / 2 + 0.25;

  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: ESP32_S3_W,
    depthCm: ESP32_S3_D,
    texWidth: 1792,
    maxAnisotropy,
    track,
    maskColors: ['#172338', '#111A2B', '#0B111E'],
    traceOutlineColor: '#070B14',
    traceColor: '#36507D',
    pourColor: 'rgba(64, 96, 148, 0.28)',
    grooveColor: '#060911',
    grooveHighlightColor: 'rgba(125, 211, 252, 0.26)',
    drawBoardDetail: (aCtx, bCtx, rCtx, h) => {
      h.drawCopperPour(-2.55, -0.98, 4.65, 1.96);

      // 45° routed copper bus traces from ESP32-S3-WROOM-1 to both 15-pin rails
      for (let i = 0; i < 15; i++) {
        const sx = startX + i * PITCH;
        const modX = 0.52 + (i - 7) * 0.095;
        h.drawTrace(
          [
            [modX, -0.62],
            [sx, -0.9],
            [sx, -1.18],
          ],
          0.028,
        );
        h.drawTrace(
          [
            [modX, 0.62],
            [sx, 0.9],
            [sx, 1.18],
          ],
          0.028,
        );
        if (i % 2 === 0) {
          h.drawVia(sx + 0.07, -0.8, 0.036, 0.015);
          h.drawVia(sx + 0.07, 0.8, 0.036, 0.015);
        }
      }

      // Dual USB-C power & native USB traces
      h.drawTrace(
        [
          [-ESP32_S3_W / 2 + 0.62, -0.52],
          [-1.5, -0.52],
          [-1.1, -0.28],
          [0.25, -0.28],
        ],
        0.028,
      );
      h.drawTrace(
        [
          [-ESP32_S3_W / 2 + 0.62, 0.52],
          [-1.25, 0.52],
          [-0.85, 0.22],
          [0.25, 0.22],
        ],
        0.028,
      );

      // Raised Gold Meander Wi-Fi 2.4GHz antenna on right nose
      drawGoldMeanderAntenna(aCtx, bCtx, rCtx, h, 2.34, 0.46, 0.56);

      // Baked contact AO
      h.drawContactAo(1.25, 0, 2.1, 1.72, 0.52);
      h.drawContactAo(-ESP32_S3_W / 2 + 0.28, -0.52, 0.86, 0.94, 0.46);
      h.drawContactAo(-ESP32_S3_W / 2 + 0.28, 0.52, 0.86, 0.94, 0.46);
      h.drawContactAo(-1.28, -0.04, 0.6, 0.6, 0.42);
      h.drawContactAo(-1.95, -0.58, 0.46, 0.42, 0.38);
      h.drawContactAo(-1.95, 0.58, 0.46, 0.42, 0.38);
      h.drawContactAo(0.25, -1.18, 15 * PITCH + 0.18, 0.34, 0.42);
      h.drawContactAo(0.25, 1.18, 15 * PITCH + 0.18, 0.34, 0.42);

      // GPIO Silkscreen
      ESP32_S3_SILKSCREEN_TOP.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -0.84, 0.08, { rotate: -Math.PI / 2 });
      });
      ESP32_S3_SILKSCREEN_BOT.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, 0.84, 0.08, { rotate: -Math.PI / 2 });
      });

      h.drawSilkText('ESP32-S3', -ESP32_S3_W / 2 + 0.82, -0.02, 0.135, {
        align: 'left',
        color: '#38BDF8',
        font: `800 ${Math.round(0.135 * h.sc)}px "Outfit", sans-serif`,
      });
      h.drawSilkText('DevKitC-1 · N16R8', -ESP32_S3_W / 2 + 0.82, 0.2, 0.068, {
        align: 'left',
        color: '#94A3B8',
      });
      h.drawSilkText('RGB48', -0.55, 0.3, 0.062, { color: '#38BDF8' });
      h.drawSilkText('RST', -1.56, -0.58, 0.064);
      h.drawSilkText('BOOT', -1.56, 0.58, 0.064);
    },
  });

  const pcbTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.022,
      roughnessMap: pcbMaps.roughnessMap,
      roughness: 1.0,
      metalnessMap: pcbMaps.metalnessMap,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  const pcbEdgeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.56, metalness: 0.05 }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(ESP32_S3_W, ESP32_S3_D, UNO_THICK, 0.08, 0.014)),
    [pcbTopMat, pcbEdgeMat],
  );
  pcb.position.y = UNO_PCB_BOTTOM_Y;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Dual Recessed USB-C Ports on left edge (Signature ESP32-S3 DevKitC feature!)
  for (const uz of [-0.52, 0.52]) {
    addDetailedUsbCPort({
      group,
      x: -ESP32_S3_W / 2 + 0.28,
      z: uz,
      facing: 'left',
      kit,
      track,
    });
  }

  // Brushed Aluminum ESP32-S3-WROOM-1 RF Shield Can
  addDetailedRfShield({
    group,
    x: 1.25,
    z: 0,
    w: 1.9,
    d: 1.54,
    h: 0.28,
    title: 'ESP32-S3',
    subtitle: 'WROOM-1 · N16R8',
    badge: 'Wi-Fi + BLE 5 · AI',
    maxAnisotropy,
    kit,
    track,
  });

  // CP2102N UART Bridge + LDO Regulator
  addDetailedIcChip({
    group,
    x: -1.28,
    z: -0.04,
    w: 0.46,
    d: 0.46,
    h: 0.095,
    title: 'CP2102N',
    leadsPerSide: 7,
    maxAnisotropy,
    kit,
    track,
  });
  addDetailedIcChip({
    group,
    x: -0.52,
    z: -0.44,
    w: 0.42,
    d: 0.28,
    h: 0.11,
    title: 'LDO 3V3',
    leadsPerSide: 3,
    maxAnisotropy,
    kit,
    track,
  });

  addDetailedSmdPassives({
    group,
    capacitors: [
      [-0.86, -0.44, 0],
      [-0.86, 0.42, 0],
      [-0.14, -0.46, Math.PI / 2],
      [-0.14, 0.46, Math.PI / 2],
      [-0.14, -0.1, 0],
      [-0.14, 0.14, 0],
    ],
    resistors: [
      [-1.54, 0.24, 0],
      [-1.54, -0.26, 0],
      [-0.96, 0.04, Math.PI / 2],
      [-0.14, 0.3, 0],
      [-0.55, 0.46, 0],
    ],
    kit,
    track,
  });

  // Dual 15-pin Female Header Strips
  addDetailedPinHeaderStrip({
    group,
    startX,
    zPositions: [-1.18, 1.18],
    count: 15,
    style: 'female',
    kit,
    track,
  });

  // BOOT + Interactive RST Tactile Buttons
  addDetailedTactButton({
    group,
    x: -1.95,
    z: 0.58,
    capColorHex: 0x334155,
    scale: 1.0,
    kit,
    track,
  });
  const rstBtn = addDetailedTactButton({
    group,
    x: -1.95,
    z: -0.58,
    capColorHex: 0xf8fafc,
    scale: 1.04,
    kit,
    track,
  });
  const resetBtn = rstBtn.plunger;
  const resetBtnMat = resetBtn.material as THREE.MeshPhysicalMaterial;
  const resetHitMesh = rstBtn.hitMesh;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: 'ESP32-S3 RST (Reset)',
    labelWorldPos: new THREE.Vector3(UNO_POS.x - 1.95, UNO_PCB_TOP_Y + 0.42, UNO_POS.z - 0.58),
  };

  // Red PWR LED + WS2812B Addressable RGB NeoPixel (white ceramic housing + recessed glowing die)
  const pwrMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xef4444,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const pwrMesh = new THREE.Mesh(track(roundedBox(0.14, 0.075, 0.1, 0.015)), pwrMat);
  pwrMesh.position.set(-1.15, UNO_PCB_TOP_Y + 0.038, 0.52);
  group.add(pwrMesh);

  const neoHousing = new THREE.Mesh(track(roundedBox(0.3, 0.08, 0.3, 0.018)), kit.creamPlastic);
  neoHousing.position.set(-0.55, UNO_PCB_TOP_Y + 0.04, 0);
  neoHousing.castShadow = true;
  group.add(neoHousing);

  const rgbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x22d3ee,
      emissiveIntensity: 0,
      roughness: 0.16,
      toneMapped: false,
    }),
  );
  const rgbMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 18)), rgbMat);
  rgbMesh.position.set(-0.55, UNO_PCB_TOP_Y + 0.078, 0);
  group.add(rgbMesh);

  const rgbLight = new THREE.PointLight(0x22d3ee, 0, 2.2, 2);
  rgbLight.position.set(-0.55, UNO_PCB_TOP_Y + 0.22, 0);
  group.add(rgbLight);

  let resetDepth = 0;
  const restBtnY = resetBtn.position.y;

  return {
    group,
    resetHitMesh,
    triggerResetPress: () => {
      resetDepth = 0.045;
    },
    updateVisualState: ({ ledPower, led13, ledTX, hoverReset, delta }) => {
      resetDepth = THREE.MathUtils.damp(resetDepth, 0, 14, delta);
      resetBtn.position.y = restBtnY - resetDepth;
      resetBtnMat.emissive.setHex(hoverReset ? 0x0284c7 : 0x000000);

      pwrMat.emissiveIntensity = THREE.MathUtils.damp(
        pwrMat.emissiveIntensity,
        ledPower ? 3.4 : 0,
        16,
        delta,
      );
      _tmpColor.setHex(ledPower ? 0xfca5a5 : 0x334155);
      pwrMat.color.lerp(_tmpColor, Math.min(1, delta * 14));

      const rgbActive = led13 || ledTX;
      rgbMat.emissiveIntensity = THREE.MathUtils.damp(
        rgbMat.emissiveIntensity,
        rgbActive ? 4.2 : ledPower ? 0.8 : 0,
        20,
        delta,
      );
      rgbLight.intensity = THREE.MathUtils.damp(
        rgbLight.intensity,
        rgbActive ? 1.0 : ledPower ? 0.2 : 0,
        18,
        delta,
      );
    },
  };
}

// ============================================================================
// 3. ESP32-C3 SuperMini (Ultra-Compact RISC-V + Crimson Ceramic Chip Antenna)
// ============================================================================
function createEsp32C3Model3D(maxAnisotropy: number, track: TrackFn): BoardModelHandle {
  const group = new THREE.Group();
  group.position.copy(UNO_POS);
  const kit = createBoardPbrMaterialKit(maxAnisotropy, track);

  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(5.8, 3.7)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.86,
      }),
    ),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.008;
  group.add(contactPlane);

  addEspCarrier({ group, width: ESP32_C3_W, depth: ESP32_C3_D, kit, track });

  const startX = -((15 - 1) * PITCH) / 2 + 0.14;
  const mountHoles: Array<[number, number]> = [
    [-ESP32_C3_W / 2 + 0.28, -ESP32_C3_D / 2 + 0.26],
    [-ESP32_C3_W / 2 + 0.28, ESP32_C3_D / 2 - 0.26],
  ];

  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: ESP32_C3_W,
    depthCm: ESP32_C3_D,
    texWidth: 1792,
    maxAnisotropy,
    track,
    maskColors: ['#1C1E26', '#13151B', '#0C0E13'],
    traceOutlineColor: '#07080C',
    traceColor: '#3E465C',
    pourColor: 'rgba(78, 88, 114, 0.26)',
    grooveColor: '#06070A',
    grooveHighlightColor: 'rgba(248, 113, 113, 0.26)',
    drawBoardDetail: (aCtx, _bCtx, _rCtx, h) => {
      h.drawCopperPour(-1.95, -0.78, 3.25, 1.56);

      // 45° routed copper bus traces radiating from central ESP32-C3 QFN-32 chip
      for (let i = 0; i < 15; i++) {
        const sx = startX + i * PITCH;
        const icX = 0.15 + (i - 7) * 0.048;
        h.drawTrace(
          [
            [icX, -0.34],
            [sx, -0.68],
            [sx, -0.96],
          ],
          0.024,
        );
        h.drawTrace(
          [
            [icX, 0.34],
            [sx, 0.68],
            [sx, 0.96],
          ],
          0.024,
        );
      }

      // Signature RF feedline to crimson ceramic antenna + crimson isolation stripe
      h.drawTrace(
        [
          [0.54, 0],
          [1.25, 0],
          [ESP32_C3_W / 2 - 0.48, 0],
        ],
        0.042,
      );
      aCtx.fillStyle = '#B91C1C';
      aCtx.fillRect(h.px(ESP32_C3_W / 2 - 0.72), h.pz(-0.68), h.bw(0.11), h.bh(1.36));

      // Gold RF ground-stitching vias along antenna fence
      for (let vz = -0.58; vz <= 0.58; vz += 0.23) {
        h.drawVia(ESP32_C3_W / 2 - 0.86, vz, 0.038, 0.016);
      }

      // Baked contact AO
      h.drawContactAo(0.15, 0, 1.0, 1.0, 0.48);
      h.drawContactAo(-ESP32_C3_W / 2 + 0.24, 0, 0.84, 0.94, 0.48);
      h.drawContactAo(ESP32_C3_W / 2 - 0.34, 0, 0.48, 0.84, 0.45);
      h.drawContactAo(-1.12, -0.35, 0.42, 0.36, 0.38);
      h.drawContactAo(-1.12, 0.35, 0.42, 0.36, 0.38);
      h.drawContactAo(0.14, -0.96, 15 * PITCH + 0.16, 0.3, 0.42);
      h.drawContactAo(0.14, 0.96, 15 * PITCH + 0.16, 0.3, 0.42);

      // GPIO Silkscreen
      ESP32_C3_SILKSCREEN_TOP.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -0.66, 0.07, { rotate: -Math.PI / 2 });
      });
      ESP32_C3_SILKSCREEN_BOT.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, 0.66, 0.07, { rotate: -Math.PI / 2 });
      });

      h.drawSilkText('ESP32-C3', -ESP32_C3_W / 2 + 0.74, -0.04, 0.115, {
        align: 'left',
        color: '#F87171',
        font: `800 ${Math.round(0.118 * h.sc)}px "Outfit", sans-serif`,
      });
      h.drawSilkText('SuperMini · RISC-V', -ESP32_C3_W / 2 + 0.74, 0.16, 0.062, {
        align: 'left',
        color: '#CBD5E1',
      });
      h.drawSilkText('RST', -0.82, -0.36, 0.058);
      h.drawSilkText('BOOT', -0.82, 0.36, 0.058);
    },
  });

  const pcbTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.022,
      roughnessMap: pcbMaps.roughnessMap,
      roughness: 1.0,
      metalnessMap: pcbMaps.metalnessMap,
      metalness: 1.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  const pcbEdgeMat = track(
    new THREE.MeshStandardMaterial({ color: 0x13141a, roughness: 0.56, metalness: 0.05 }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(ESP32_C3_W, ESP32_C3_D, UNO_THICK, 0.07, 0.014)),
    [pcbTopMat, pcbEdgeMat],
  );
  pcb.position.y = UNO_PCB_BOTTOM_Y;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Recessed Centered USB-C Port on left edge
  addDetailedUsbCPort({
    group,
    x: -ESP32_C3_W / 2 + 0.24,
    z: 0,
    facing: 'left',
    kit,
    track,
  });

  // Laser-Etched QFN-32 ESP32-C3FH4 RISC-V SoC with gull-wing pads
  addDetailedIcChip({
    group,
    x: 0.15,
    z: 0,
    w: 0.78,
    d: 0.78,
    h: 0.1,
    title: 'ESP32-C3',
    subtitle: 'RISC-V FH4',
    leadsPerSide: 8,
    maxAnisotropy,
    kit,
    track,
  });

  // Signature Crimson Ceramic 2.4GHz Chip Antenna with silver solder end-caps
  const antMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      roughness: 0.22,
      metalness: 0.05,
      clearcoat: 0.7,
      clearcoatRoughness: 0.15,
    }),
  );
  const chipAnt = new THREE.Mesh(track(roundedBox(0.32, 0.17, 0.68, 0.025, 2)), antMat);
  chipAnt.position.set(ESP32_C3_W / 2 - 0.34, UNO_PCB_TOP_Y + 0.085, 0);
  chipAnt.castShadow = true;
  group.add(chipAnt);
  for (const ez of [-0.36, 0.36]) {
    const cap = new THREE.Mesh(track(roundedBox(0.33, 0.175, 0.08, 0.018, 2)), kit.chromeMetal);
    cap.position.set(ESP32_C3_W / 2 - 0.34, UNO_PCB_TOP_Y + 0.087, ez);
    group.add(cap);
  }

  // SMD passives + 40MHz metallic crystal oscillator
  addDetailedSmdPassives({
    group,
    capacitors: [
      [-0.54, -0.34, 0],
      [-0.54, 0.34, 0],
      [0.84, -0.22, Math.PI / 2],
      [0.84, 0.22, Math.PI / 2],
      [1.18, 0.28, 0],
    ],
    resistors: [
      [-0.54, -0.16, 0],
      [-0.54, 0.16, 0],
      [0.72, 0.44, 0],
      [0.72, -0.44, 0],
    ],
    crystals: [[0.92, 0.0, 0]],
    kit,
    track,
  });

  addDetailedMountingHoles({
    group,
    positions: mountHoles,
    outerR: 0.11,
    innerR: 0.06,
    kit,
    track,
  });

  // Dual 15-pin Female Header Strips
  addDetailedPinHeaderStrip({
    group,
    startX,
    zPositions: [-0.96, 0.96],
    count: 15,
    style: 'female',
    kit,
    track,
  });

  // BOOT + Interactive RST Tactile Buttons
  addDetailedTactButton({
    group,
    x: -1.12,
    z: 0.35,
    capColorHex: 0x334155,
    scale: 0.88,
    kit,
    track,
  });
  const rstBtn = addDetailedTactButton({
    group,
    x: -1.12,
    z: -0.35,
    capColorHex: 0xf8fafc,
    scale: 0.9,
    kit,
    track,
  });
  const resetBtn = rstBtn.plunger;
  const resetBtnMat = resetBtn.material as THREE.MeshPhysicalMaterial;
  const resetHitMesh = rstBtn.hitMesh;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: 'ESP32-C3 RST (Reset)',
    labelWorldPos: new THREE.Vector3(UNO_POS.x - 1.12, UNO_PCB_TOP_Y + 0.4, UNO_POS.z - 0.35),
  };

  // Red PWR LED + Blue GPIO8 LED
  const pwrMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xef4444,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const pwrMesh = new THREE.Mesh(track(roundedBox(0.13, 0.07, 0.09, 0.014)), pwrMat);
  pwrMesh.position.set(-0.92, UNO_PCB_TOP_Y + 0.035, 0.42);
  group.add(pwrMesh);

  const blueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x38bdf8,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const blueMesh = new THREE.Mesh(track(roundedBox(0.13, 0.07, 0.09, 0.014)), blueMat);
  blueMesh.position.set(1.08, UNO_PCB_TOP_Y + 0.035, -0.34);
  group.add(blueMesh);

  const blueLight = new THREE.PointLight(0x38bdf8, 0, 2.0, 2);
  blueLight.position.set(1.08, UNO_PCB_TOP_Y + 0.2, -0.34);
  group.add(blueLight);

  let resetDepth = 0;
  const restBtnY = resetBtn.position.y;

  return {
    group,
    resetHitMesh,
    triggerResetPress: () => {
      resetDepth = 0.04;
    },
    updateVisualState: ({ ledPower, led13, ledTX, hoverReset, delta }) => {
      resetDepth = THREE.MathUtils.damp(resetDepth, 0, 14, delta);
      resetBtn.position.y = restBtnY - resetDepth;
      resetBtnMat.emissive.setHex(hoverReset ? 0xef4444 : 0x000000);

      pwrMat.emissiveIntensity = THREE.MathUtils.damp(
        pwrMat.emissiveIntensity,
        ledPower ? 3.4 : 0,
        16,
        delta,
      );
      _tmpColor.setHex(ledPower ? 0xfca5a5 : 0x334155);
      pwrMat.color.lerp(_tmpColor, Math.min(1, delta * 14));

      const blueActive = led13 || ledTX;
      blueMat.emissiveIntensity = THREE.MathUtils.damp(
        blueMat.emissiveIntensity,
        blueActive ? 3.8 : 0,
        20,
        delta,
      );
      _tmpColor.setHex(blueActive ? 0x7dd3fc : 0x334155);
      blueMat.color.lerp(_tmpColor, Math.min(1, delta * 18));
      blueLight.intensity = THREE.MathUtils.damp(
        blueLight.intensity,
        blueActive ? 0.85 : 0,
        18,
        delta,
      );
    },
  };
}

export function createBoardModel3D(
  boardId: BoardId,
  maxAnisotropy: number,
  track: TrackFn,
): BoardModelHandle {
  let handle: BoardModelHandle;
  switch (boardId) {
    case 'nano':
      handle = createUnoModel3D(maxAnisotropy, track, 'minima');
      break;
    case 'esp32-ble':
      handle = createEsp32Model3D(maxAnisotropy, track);
      break;
    case 'esp32-s3':
      handle = createEsp32S3Model3D(maxAnisotropy, track);
      break;
    case 'esp32-c3':
      handle = createEsp32C3Model3D(maxAnisotropy, track);
      break;
    case 'rpi-pico':
      handle = createRaspberryPiPicoModel3D(false, maxAnisotropy, track);
      break;
    case 'rpi-pico-w':
      handle = createRaspberryPiPicoModel3D(true, maxAnisotropy, track);
      break;
    case 'rpi-zero-2w':
      handle = createRaspberryPiZeroModel3D(maxAnisotropy, track);
      break;
    case 'rpi-4b':
      handle = createRaspberryPiSbcModel3D(false, maxAnisotropy, track);
      break;
    case 'rpi-5':
      handle = createRaspberryPiSbcModel3D(true, maxAnisotropy, track);
      break;
    case 'uno-hc05':
    default:
      handle = createUnoModel3D(maxAnisotropy, track, 'wifi');
      break;
  }

  attachBoardPinLegendRails({
    boardGroup: handle.group,
    boardId,
    maxAnisotropy,
    track,
  });

  upgradeHardwareGroupPbrAndShadows(handle.group);

  return handle;
}
