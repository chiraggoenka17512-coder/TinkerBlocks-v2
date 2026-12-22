import * as THREE from 'three';
import {
  addDetailedEthernetPort,
  addDetailedIcChip,
  addDetailedMicroUsbPort,
  addDetailedMountingHoles,
  addDetailedPinHeaderStrip,
  addDetailedRfShield,
  addDetailedRibbonConnector,
  addDetailedSmdPassives,
  addDetailedTactButton,
  addDetailedUsbAStack,
  addDetailedUsbCPort,
  createBeveledPcbGeometry,
  createBoardPbrMaterialKit,
  createSynchronizedPcbMaps,
  roundedBox,
  type BoardPbrMaterialKit,
  type TrackFn,
} from './pcbDetailKit';
import {
  PI_SBC_D,
  PI_SBC_W,
  PI_ZERO_D,
  PI_ZERO_W,
  PICO_D,
  PICO_SILKSCREEN_BOT,
  PICO_SILKSCREEN_TOP,
  PICO_W,
  PITCH,
  RPI_SBC_SILKSCREEN_INNER,
  RPI_SBC_SILKSCREEN_OUTER,
  UNO_PCB_BOTTOM_Y,
  UNO_PCB_TOP_Y,
  UNO_POS,
  UNO_THICK,
} from './socketRegistry';
import type { UnoModelHandle } from './unoModel3D';
import { createContactShadowTexture } from './workbenchScene';

const _tmpColor = new THREE.Color();

function drawRaspberryEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, radius * 0.14);

  // Crown leaves
  ctx.beginPath();
  ctx.ellipse(
    cx - radius * 0.38,
    cy - radius * 0.85,
    radius * 0.34,
    radius * 0.18,
    -0.45,
    0,
    Math.PI * 2,
  );
  ctx.ellipse(
    cx + radius * 0.38,
    cy - radius * 0.85,
    radius * 0.34,
    radius * 0.18,
    0.45,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  // Berry drupelets cluster
  const pts = [
    [0, -0.32],
    [-0.42, -0.1],
    [0.42, -0.1],
    [-0.5, 0.34],
    [0, 0.25],
    [0.5, 0.34],
    [-0.26, 0.72],
    [0.26, 0.72],
  ];
  for (const [dx, dy] of pts) {
    ctx.beginPath();
    ctx.arc(cx + dx * radius, cy + dy * radius, radius * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Adds a sleek anodized dark-slate laboratory carrier plinth with 4 brass corner standoffs
 * so the PCB sits crisply elevated like a studio product hero render.
 */
function addBoardCarrierWithStandoffs(params: {
  group: THREE.Group;
  width: number;
  depth: number;
  standoffs: Array<[number, number]>;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, width, depth, standoffs, kit, track } = params;
  const plinth = new THREE.Mesh(
    track(roundedBox(width + 0.16, UNO_PCB_BOTTOM_Y * 0.62, depth + 0.16, 0.03, 2)),
    kit.darkCharcoal,
  );
  plinth.position.y = UNO_PCB_BOTTOM_Y * 0.31;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const brassGeo = track(new THREE.CylinderGeometry(0.11, 0.12, UNO_PCB_BOTTOM_Y, 12));
  for (const [sx, sz] of standoffs) {
    const post = new THREE.Mesh(brassGeo, kit.enigGold);
    post.position.set(sx, UNO_PCB_BOTTOM_Y / 2, sz);
    group.add(post);
  }
}

/**
 * Adds a detailed miniature Mini-HDMI or Micro-HDMI receptacle with beveled brushed steel shell,
 * recessed dark cavity, and internal gold contact strip.
 */
function addDetailedHdmiPort(params: {
  group: THREE.Group;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  kit: BoardPbrMaterialKit;
  track: TrackFn;
}): void {
  const { group, x, z, width, depth, height, kit, track } = params;
  const hdmi = new THREE.Group();
  hdmi.position.set(x, UNO_PCB_TOP_Y, z);

  const shell = new THREE.Mesh(
    track(roundedBox(width, height, depth, Math.min(height * 0.22, 0.035), 2)),
    kit.brushedSteel,
  );
  shell.position.y = height / 2;
  shell.castShadow = true;
  shell.receiveShadow = true;
  hdmi.add(shell);

  const frontLip = new THREE.Mesh(
    track(roundedBox(width + 0.04, height + 0.02, 0.05, 0.015, 2)),
    kit.chromeMetal,
  );
  frontLip.position.set(0, height / 2, depth / 2);
  hdmi.add(frontLip);

  const cav = new THREE.Mesh(
    track(roundedBox(width * 0.78, height * 0.64, 0.08, 0.015, 2)),
    kit.recessDark,
  );
  cav.position.set(0, height / 2, depth / 2 + 0.01);
  hdmi.add(cav);

  const tongue = new THREE.Mesh(
    track(roundedBox(width * 0.56, 0.04, 0.1, 0.008, 1)),
    kit.blackPlastic,
  );
  tongue.position.set(0, height / 2, depth / 2 - 0.01);
  hdmi.add(tongue);

  const contacts = new THREE.Mesh(
    track(roundedBox(width * 0.46, 0.015, 0.105, 0.004, 1)),
    kit.enigGold,
  );
  contacts.position.set(0, height / 2 + 0.025, depth / 2 - 0.01);
  hdmi.add(contacts);

  group.add(hdmi);
}

// ============================================================================
// 1. Raspberry Pi Pico & Raspberry Pi Pico W (RP2040 / CYW43439)
// ============================================================================
export function createRaspberryPiPicoModel3D(
  isWireless: boolean,
  maxAnisotropy: number,
  track: TrackFn,
): UnoModelHandle {
  const group = new THREE.Group();
  group.position.copy(UNO_POS);
  const kit = createBoardPbrMaterialKit(maxAnisotropy, track);

  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(6.8, 3.8)),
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

  const mountHoles: Array<[number, number]> = [
    [-PICO_W / 2 + 0.34, -PICO_D / 2 + 0.32],
    [PICO_W / 2 - 0.34, -PICO_D / 2 + 0.32],
    [-PICO_W / 2 + 0.34, PICO_D / 2 - 0.32],
    [PICO_W / 2 - 0.34, PICO_D / 2 - 0.32],
  ];
  addBoardCarrierWithStandoffs({
    group,
    width: PICO_W,
    depth: PICO_D,
    standoffs: mountHoles,
    kit,
    track,
  });

  const startX = -((15 - 1) * PITCH) / 2 + 0.22;
  const rpX = isWireless ? -0.22 : 0.1;

  // Synchronized Albedo + Bump + Roughness PCB maps (Landing-page CAD fidelity)
  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: PICO_W,
    depthCm: PICO_D,
    texWidth: 1792,
    maxAnisotropy,
    track,
    maskColors: ['#158752', '#106F43', '#0B5734'],
    traceOutlineColor: '#084125',
    traceColor: '#34C27A',
    pourColor: 'rgba(42, 182, 112, 0.25)',
    grooveColor: '#073B22',
    grooveHighlightColor: 'rgba(134, 239, 172, 0.26)',
    drawBoardDetail: (aCtx, bCtx, rCtx, h) => {
      // Copper ground pours
      h.drawCopperPour(-2.1, -0.78, 3.8, 1.56);

      // 45-degree routed copper bus traces radiating from RP2040 out to all 30 GPIO pins
      for (let i = 0; i < 15; i++) {
        const pxPin = startX + i * PITCH;
        const midX = rpX + (i - 7) * 0.085;
        h.drawTrace(
          [
            [rpX + (i - 7) * 0.045, -0.35],
            [midX, -0.62],
            [pxPin, -0.82],
            [pxPin, -1.02],
          ],
          0.026,
        );
        h.drawTrace(
          [
            [rpX + (i - 7) * 0.045, 0.35],
            [midX, 0.62],
            [pxPin, 0.82],
            [pxPin, 1.02],
          ],
          0.026,
        );
      }

      // Differential USB D+/D- pair from Micro-USB to RP2040
      h.drawTrace(
        [
          [-PICO_W / 2 + 0.52, -0.08],
          [-1.3, -0.08],
          [-1.08, -0.22],
          [rpX - 0.38, -0.22],
        ],
        0.028,
      );
      h.drawTrace(
        [
          [-PICO_W / 2 + 0.52, 0.06],
          [-1.3, 0.06],
          [-1.08, -0.1],
          [rpX - 0.38, -0.1],
        ],
        0.028,
      );

      // Gold castellated half-moon edge pads along top & bottom
      for (let i = 0; i < 15; i++) {
        const sx = startX + i * PITCH;
        h.drawVia(sx, -PICO_D / 2 + 0.04, 0.068, 0.032);
        h.drawVia(sx, PICO_D / 2 - 0.04, 0.068, 0.032);
        if (i % 2 === 0) {
          h.drawVia(sx + 0.08, -0.68, 0.036, 0.015);
          h.drawVia(sx + 0.08, 0.68, 0.036, 0.015);
        }
      }

      // Pico W iconic triangular gold PCB antenna vs Pico 3-pin SWD debug header
      if (isWireless) {
        // Keepout dark green FR4 substrate zone
        const rx = h.px(1.86);
        const rz = h.pz(-0.62);
        const rw = h.bw(0.84);
        const rh = h.bh(1.24);
        aCtx.fillStyle = '#083B22';
        aCtx.fillRect(rx, rz, rw, rh);
        // Raised gold triangle radiator
        aCtx.strokeStyle = '#E5AD3D';
        aCtx.lineWidth = 0.055 * h.sc;
        aCtx.lineJoin = 'miter';
        aCtx.beginPath();
        aCtx.moveTo(h.px(1.98), h.pz(0));
        aCtx.lineTo(h.px(2.58), h.pz(-0.46));
        aCtx.lineTo(h.px(2.58), h.pz(0.46));
        aCtx.closePath();
        aCtx.stroke();

        bCtx.strokeStyle = '#F2F2F2';
        bCtx.lineWidth = 0.06 * h.sc;
        bCtx.beginPath();
        bCtx.moveTo(h.px(1.98), h.pz(0));
        bCtx.lineTo(h.px(2.58), h.pz(-0.46));
        bCtx.lineTo(h.px(2.58), h.pz(0.46));
        bCtx.closePath();
        bCtx.stroke();

        rCtx.strokeStyle = '#2A2A2A';
        rCtx.lineWidth = 0.06 * h.sc;
        rCtx.beginPath();
        rCtx.moveTo(h.px(1.98), h.pz(0));
        rCtx.lineTo(h.px(2.58), h.pz(-0.46));
        rCtx.lineTo(h.px(2.58), h.pz(0.46));
        rCtx.closePath();
        rCtx.stroke();
      } else {
        for (let i = -1; i <= 1; i++) {
          h.drawVia(2.42, i * 0.25, 0.072, 0.032);
        }
        h.drawSilkText('DEBUG', 2.1, 0, 0.065, { rotate: -Math.PI / 2 });
      }

      // Baked contact AO under every 3D component
      h.drawContactAo(-PICO_W / 2 + 0.26, 0, 0.72, 0.92, 0.48);
      h.drawContactAo(rpX, 0, 1.05, 1.05, 0.45);
      h.drawContactAo(-1.58, 0.08, 0.56, 0.46, 0.4);
      h.drawContactAo(-1.05, 0.14, 0.46, 0.36, 0.36);
      if (isWireless) h.drawContactAo(1.22, 0, 1.12, 1.08, 0.5);
      h.drawContactAo(0.22, -1.02, 15 * PITCH + 0.18, 0.34, 0.38);
      h.drawContactAo(0.22, 1.02, 15 * PITCH + 0.18, 0.34, 0.38);

      // Crisp GPIO Silkscreen
      PICO_SILKSCREEN_TOP.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -0.7, 0.075, { rotate: -Math.PI / 2 });
      });
      PICO_SILKSCREEN_BOT.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, 0.7, 0.075, { rotate: -Math.PI / 2 });
      });

      // Raspberry Emblem & Silkscreen Title
      drawRaspberryEmblem(aCtx, h.px(-1.46), h.pz(-0.4), 24, '#FFFFFF');
      h.drawSilkText(isWireless ? 'Raspberry Pi Pico W' : 'Raspberry Pi Pico', -1.16, -0.44, 0.105, {
        align: 'left',
        font: `800 ${Math.round(0.108 * h.sc)}px "Outfit", sans-serif`,
      });
      h.drawSilkText('BOOTSEL', -1.58, 0.46, 0.062);
      h.drawSilkText('LED', -2.02, -0.56, 0.058);
      h.drawSilkText('USB', -2.32, 0.5, 0.06);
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
    new THREE.MeshStandardMaterial({ color: 0x0c5935, roughness: 0.56, metalness: 0.05 }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(PICO_W, PICO_D, UNO_THICK, 0.06, 0.014)),
    [pcbTopMat, pcbEdgeMat],
  );
  pcb.position.y = UNO_PCB_BOTTOM_Y;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Recessed Micro-USB Port on left edge
  addDetailedMicroUsbPort({
    group,
    x: -PICO_W / 2 + 0.25,
    z: 0,
    facing: 'left',
    kit,
    track,
  });

  // Laser-etched RP2040 QFN Chip with gull-wing metallic pads
  addDetailedIcChip({
    group,
    x: rpX,
    z: 0,
    w: 0.84,
    d: 0.84,
    h: 0.11,
    title: 'RP2040',
    subtitle: 'B2 · ARM M0+',
    leadsPerSide: 10,
    maxAnisotropy,
    kit,
    track,
  });

  // W25Q16 2MB QSPI Flash IC + Buck-Boost RT6150 Regulator IC
  addDetailedIcChip({
    group,
    x: -1.04,
    z: 0.14,
    w: 0.36,
    d: 0.28,
    h: 0.085,
    title: '25Q16',
    leadsPerSide: 4,
    maxAnisotropy,
    kit,
    track,
  });
  addDetailedIcChip({
    group,
    x: -1.96,
    z: 0.44,
    w: 0.28,
    d: 0.24,
    h: 0.08,
    title: 'RT6150',
    leadsPerSide: 3,
    maxAnisotropy,
    kit,
    track,
  });

  // Pico W Brushed-Aluminum CYW43439 Wireless Shield Can
  if (isWireless) {
    addDetailedRfShield({
      group,
      x: 1.22,
      z: 0,
      w: 0.96,
      d: 0.94,
      h: 0.22,
      title: 'CYW43439',
      subtitle: '2.4GHz Wi-Fi',
      badge: 'BLE 5.2 · Infineon',
      maxAnisotropy,
      kit,
      track,
    });
  }

  // Dense SMD ceramic capacitors, resistors, and 12MHz crystal oscillator
  addDetailedSmdPassives({
    group,
    capacitors: [
      [-1.36, -0.34, 0],
      [-0.78, -0.44, Math.PI / 2],
      [-0.62, -0.44, Math.PI / 2],
      [rpX - 0.56, 0.36, 0],
      [rpX + 0.54, 0.34, Math.PI / 2],
      [rpX + 0.54, -0.34, Math.PI / 2],
      [1.82, 0.48, 0],
      [1.82, -0.48, 0],
    ],
    resistors: [
      [-1.78, -0.22, 0],
      [-1.78, -0.34, 0],
      [-1.34, 0.44, 0],
      [rpX + 0.34, 0.52, 0],
      [rpX - 0.25, 0.52, 0],
      [1.56, 0.56, Math.PI / 2],
    ],
    crystals: [[isWireless ? 0.48 : 0.88, -0.22, 0]],
    kit,
    track,
  });

  // 3D Gold Mounting Holes
  addDetailedMountingHoles({
    group,
    positions: mountHoles,
    outerR: 0.145,
    innerR: 0.085,
    kit,
    track,
  });

  // Exposed ENIG Gold Dual 15-Pin GPIO Headers (Authentic Pico H look)
  addDetailedPinHeaderStrip({
    group,
    startX,
    zPositions: [-1.02, 1.02],
    count: 15,
    style: 'male_gpio',
    kit,
    track,
  });

  // Interactive White Tactile BOOTSEL Button
  const bootBtn = addDetailedTactButton({
    group,
    x: -1.58,
    z: 0.08,
    capColorHex: 0xf8fafc,
    scale: 1.12,
    kit,
    track,
  });
  const resetBtn = bootBtn.plunger;
  const resetBtnMat = resetBtn.material as THREE.MeshPhysicalMaterial;
  const resetHitMesh = bootBtn.hitMesh;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: isWireless ? 'Pico W BOOTSEL / Reset' : 'Pico BOOTSEL / Reset',
    labelWorldPos: new THREE.Vector3(UNO_POS.x - 1.58, UNO_PCB_TOP_Y + 0.42, UNO_POS.z + 0.08),
  };

  // Onboard Green GP25 / WL_GPIO0 Status LED with SMD chrome end-caps
  const greenLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x22c55e,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const greenLed = new THREE.Mesh(track(roundedBox(0.16, 0.075, 0.11, 0.014, 2)), greenLedMat);
  greenLed.position.set(-1.95, UNO_PCB_TOP_Y + 0.04, -0.42);
  group.add(greenLed);

  const greenLight = new THREE.PointLight(0x22c55e, 0, 2.0, 2);
  greenLight.position.set(-1.95, UNO_PCB_TOP_Y + 0.22, -0.42);
  group.add(greenLight);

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
      resetBtnMat.emissive.setHex(hoverReset ? 0x16a34a : 0x000000);

      const lit = ledPower || led13 || ledTX;
      const targetIntensity = led13 || ledTX ? 4.2 : ledPower ? 1.8 : 0;
      greenLedMat.emissiveIntensity = THREE.MathUtils.damp(
        greenLedMat.emissiveIntensity,
        targetIntensity,
        18,
        delta,
      );
      _tmpColor.setHex(lit ? 0x86efac : 0x334155);
      greenLedMat.color.lerp(_tmpColor, Math.min(1, delta * 16));
      greenLight.intensity = THREE.MathUtils.damp(
        greenLight.intensity,
        led13 || ledTX ? 0.95 : ledPower ? 0.35 : 0,
        16,
        delta,
      );
    },
  };
}

// ============================================================================
// 2. Raspberry Pi Zero 2 W (Compact Quad-Core SBC + 40-Pin GPIO)
// ============================================================================
export function createRaspberryPiZeroModel3D(
  maxAnisotropy: number,
  track: TrackFn,
): UnoModelHandle {
  const group = new THREE.Group();
  group.position.copy(UNO_POS);
  const kit = createBoardPbrMaterialKit(maxAnisotropy, track);

  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(7.6, 4.3)),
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

  const mountHoles: Array<[number, number]> = [
    [-PI_ZERO_W / 2 + 0.35, -PI_ZERO_D / 2 + 0.35],
    [PI_ZERO_W / 2 - 0.35, -PI_ZERO_D / 2 + 0.35],
    [-PI_ZERO_W / 2 + 0.35, PI_ZERO_D / 2 - 0.35],
    [PI_ZERO_W / 2 - 0.35, PI_ZERO_D / 2 - 0.35],
  ];
  addBoardCarrierWithStandoffs({
    group,
    width: PI_ZERO_W,
    depth: PI_ZERO_D,
    standoffs: mountHoles,
    kit,
    track,
  });

  const startX = -((15 - 1) * PITCH) / 2 - 0.12;

  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: PI_ZERO_W,
    depthCm: PI_ZERO_D,
    texWidth: 1792,
    maxAnisotropy,
    track,
    maskColors: ['#168853', '#117043', '#0B5734'],
    traceOutlineColor: '#084125',
    traceColor: '#36C67D',
    pourColor: 'rgba(42, 182, 112, 0.24)',
    grooveColor: '#073B22',
    grooveHighlightColor: 'rgba(134, 239, 172, 0.26)',
    drawBoardDetail: (aCtx, _bCtx, _rCtx, h) => {
      h.drawCopperPour(-2.4, -0.65, 4.6, 1.9);

      // 45° GPIO traces radiating from RP3A0-AU SiP up to the dual-row 40-pin header
      for (let i = 0; i < 15; i++) {
        const sx = startX + i * PITCH;
        const sipEdgeX = 0.1 + (i - 7) * 0.085;
        h.drawTrace(
          [
            [sipEdgeX, -0.45],
            [sx, -0.78],
            [sx, -0.96],
          ],
          0.025,
        );
        if (i % 2 === 0) {
          h.drawVia(sx, -0.76, 0.036, 0.015);
        }
      }

      // High-speed differential HDMI & CSI traces
      for (let k = -2; k <= 2; k++) {
        h.drawTrace(
          [
            [-0.55, 0.2 + k * 0.12],
            [-1.15, 0.6 + k * 0.1],
            [-1.6 + k * 0.11, PI_ZERO_D / 2 - 0.4],
          ],
          0.024,
        );
        h.drawTrace(
          [
            [0.82, 0.25 + k * 0.14],
            [1.95, 0.25 + k * 0.14],
            [PI_ZERO_W / 2 - 0.35, 0.25 + k * 0.16],
          ],
          0.024,
        );
      }

      // Baked contact AO under components
      h.drawContactAo(0.1, 0.25, 1.65, 1.65, 0.5);
      h.drawContactAo(-1.35, 0.12, 1.1, 1.0, 0.45);
      h.drawContactAo(-PI_ZERO_W / 2 + 0.48, -0.05, 1.05, 1.2, 0.45);
      h.drawContactAo(-1.6, PI_ZERO_D / 2 - 0.26, 1.18, 0.72, 0.46);
      h.drawContactAo(0.7, PI_ZERO_D / 2 - 0.24, 0.82, 0.64, 0.42);
      h.drawContactAo(1.85, PI_ZERO_D / 2 - 0.24, 0.82, 0.64, 0.42);
      h.drawContactAo(PI_ZERO_W / 2 - 0.22, 0.25, 0.5, 1.55, 0.42);
      h.drawContactAo(-0.12, -1.11, 15 * PITCH + 0.16, 0.62, 0.42);

      // GPIO Silkscreen
      RPI_SBC_SILKSCREEN_INNER.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -0.62, 0.068, { rotate: -Math.PI / 2 });
      });

      // White Raspberry Emblem & Branding
      drawRaspberryEmblem(aCtx, h.px(-2.22), h.pz(0.62), 28, '#FFFFFF');
      h.drawSilkText('Raspberry Pi Zero 2 W', -1.8, 0.94, 0.115, {
        align: 'left',
        font: `800 ${Math.round(0.118 * h.sc)}px "Outfit", sans-serif`,
      });
      h.drawSilkText('HDMI', -1.6, 1.02, 0.064);
      h.drawSilkText('USB', 0.7, 1.02, 0.064);
      h.drawSilkText('PWR IN', 1.85, 1.02, 0.064);
      h.drawSilkText('RUN', 2.35, -0.74, 0.06);
      h.drawSilkText('ACT', 2.45, 0.98, 0.058);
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
    new THREE.MeshStandardMaterial({ color: 0x0c5935, roughness: 0.56, metalness: 0.05 }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(PI_ZERO_W, PI_ZERO_D, UNO_THICK, 0.12, 0.014)),
    [pcbTopMat, pcbEdgeMat],
  );
  pcb.position.y = UNO_PCB_BOTTOM_Y;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Dual-row 40-pin style ENIG Gold Male GPIO Header
  addDetailedPinHeaderStrip({
    group,
    startX,
    zPositions: [-1.26, -0.96],
    count: 15,
    style: 'male_gpio',
    kit,
    track,
  });

  // RP3A0-AU Quad-Core 64-bit System-in-Package IC
  addDetailedIcChip({
    group,
    x: 0.1,
    z: 0.25,
    w: 1.46,
    d: 1.46,
    h: 0.15,
    title: 'RP3A0-AU',
    subtitle: 'QUAD 64-BIT SiP',
    leadsPerSide: 0,
    maxAnisotropy,
    kit,
    track,
  });

  // Brushed Aluminum Wireless RF Shield Can with Raspberry Emblem
  addDetailedRfShield({
    group,
    x: -1.35,
    z: 0.12,
    w: 0.94,
    d: 0.86,
    h: 0.21,
    title: 'SYN43436',
    subtitle: '2.4GHz Wi-Fi',
    badge: 'BLE 4.2',
    maxAnisotropy,
    kit,
    track,
    drawEmblem: (ctx) => drawRaspberryEmblem(ctx, 256, 392, 54, '#1E293B'),
  });

  // MicroSD Card Reader Cage on left edge with visible microSD card edge
  const sdCage = new THREE.Mesh(track(roundedBox(0.95, 0.17, 1.12, 0.025, 2)), kit.brushedSteel);
  sdCage.position.set(-PI_ZERO_W / 2 + 0.46, UNO_PCB_TOP_Y + 0.085, -0.05);
  sdCage.castShadow = true;
  group.add(sdCage);
  const sdCard = new THREE.Mesh(track(roundedBox(0.18, 0.07, 0.86, 0.014, 2)), kit.blackPlastic);
  sdCard.position.set(-PI_ZERO_W / 2 - 0.04, UNO_PCB_TOP_Y + 0.075, -0.05);
  group.add(sdCard);

  // Mini-HDMI + Dual Recessed Micro-USB Ports along front (+Z) edge
  addDetailedHdmiPort({
    group,
    x: -1.6,
    z: PI_ZERO_D / 2 - 0.26,
    width: 1.04,
    depth: 0.62,
    height: 0.28,
    kit,
    track,
  });
  addDetailedMicroUsbPort({
    group,
    x: 0.7,
    z: PI_ZERO_D / 2 - 0.25,
    facing: 'front',
    kit,
    track,
  });
  addDetailedMicroUsbPort({
    group,
    x: 1.85,
    z: PI_ZERO_D / 2 - 0.25,
    facing: 'front',
    kit,
    track,
  });

  // CSI Camera FFC Ribbon Connector on right edge
  addDetailedRibbonConnector({
    group,
    x: PI_ZERO_W / 2 - 0.22,
    z: 0.25,
    length: 1.46,
    kit,
    track,
  });

  // Dense SMD passive banks, PMIC inductor, and crystal
  addDetailedSmdPassives({
    group,
    capacitors: [
      [1.12, -0.15, 0],
      [1.12, 0.08, 0],
      [1.12, 0.32, 0],
      [1.12, 0.56, 0],
      [-0.78, -0.22, Math.PI / 2],
      [-0.78, 0.65, Math.PI / 2],
      [1.56, -0.4, 0],
      [1.82, -0.4, 0],
    ],
    resistors: [
      [1.36, -0.2, Math.PI / 2],
      [1.36, 0.2, Math.PI / 2],
      [1.36, 0.55, Math.PI / 2],
      [-1.35, -0.45, 0],
      [2.12, 0.85, 0],
    ],
    crystals: [[1.58, 0.12, Math.PI / 2]],
    kit,
    track,
  });

  // Shielded Buck Inductor (signature matte charcoal block beside PMIC)
  const inductor = new THREE.Mesh(track(roundedBox(0.38, 0.19, 0.38, 0.03, 2)), kit.darkCharcoal);
  inductor.position.set(1.62, UNO_PCB_TOP_Y + 0.095, -0.05);
  inductor.castShadow = true;
  group.add(inductor);

  addDetailedMountingHoles({
    group,
    positions: mountHoles,
    outerR: 0.16,
    innerR: 0.095,
    kit,
    track,
  });

  // Interactive Tactile RUN / Reset Button
  const runBtn = addDetailedTactButton({
    group,
    x: 2.35,
    z: -1.1,
    capColorHex: 0xe2e8f0,
    scale: 1.05,
    kit,
    track,
  });
  const resetBtn = runBtn.plunger;
  const resetBtnMat = resetBtn.material as THREE.MeshPhysicalMaterial;
  const resetHitMesh = runBtn.hitMesh;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: 'Pi Zero 2 W Reset',
    labelWorldPos: new THREE.Vector3(UNO_POS.x + 2.35, UNO_PCB_TOP_Y + 0.42, UNO_POS.z - 1.1),
  };

  // Green ACT LED
  const actLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x22c55e,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const actLed = new THREE.Mesh(track(roundedBox(0.16, 0.08, 0.1, 0.014, 2)), actLedMat);
  actLed.position.set(2.45, UNO_PCB_TOP_Y + 0.04, 1.18);
  group.add(actLed);

  const actLight = new THREE.PointLight(0x22c55e, 0, 2.0, 2);
  actLight.position.set(2.45, UNO_PCB_TOP_Y + 0.22, 1.18);
  group.add(actLight);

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
      resetBtnMat.emissive.setHex(hoverReset ? 0x16a34a : 0x000000);

      const lit = ledPower || led13 || ledTX;
      actLedMat.emissiveIntensity = THREE.MathUtils.damp(
        actLedMat.emissiveIntensity,
        led13 || ledTX ? 4.0 : ledPower ? 2.0 : 0,
        18,
        delta,
      );
      _tmpColor.setHex(lit ? 0x86efac : 0x334155);
      actLedMat.color.lerp(_tmpColor, Math.min(1, delta * 16));
      actLight.intensity = THREE.MathUtils.damp(
        actLight.intensity,
        led13 || ledTX ? 0.9 : ledPower ? 0.4 : 0,
        16,
        delta,
      );
    },
  };
}

// ============================================================================
// 3. Raspberry Pi 4 Model B & Raspberry Pi 5 (Flagship Full-Size SBCs)
// ============================================================================
export function createRaspberryPiSbcModel3D(
  isPi5: boolean,
  maxAnisotropy: number,
  track: TrackFn,
): UnoModelHandle {
  const group = new THREE.Group();
  group.position.copy(UNO_POS);
  const kit = createBoardPbrMaterialKit(maxAnisotropy, track);

  const contactTex = track(createContactShadowTexture());
  const contactPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(8.6, 6.2)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
      }),
    ),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.008;
  group.add(contactPlane);

  const mountHoles: Array<[number, number]> = [
    [-PI_SBC_W / 2 + 0.36, -PI_SBC_D / 2 + 0.36],
    [1.65, -PI_SBC_D / 2 + 0.36],
    [-PI_SBC_W / 2 + 0.36, PI_SBC_D / 2 - 0.36],
    [1.65, PI_SBC_D / 2 - 0.36],
  ];
  addBoardCarrierWithStandoffs({
    group,
    width: PI_SBC_W,
    depth: PI_SBC_D,
    standoffs: mountHoles,
    kit,
    track,
  });

  const startX = -((15 - 1) * PITCH) / 2 - 0.82;
  const gbeZ = isPi5 ? 1.52 : -1.52;
  const usb3Z = isPi5 ? -1.45 : 0.02;
  const usb2Z = isPi5 ? 0.02 : 1.52;

  // Synchronized High-Res Albedo + Bump + Roughness PCB maps
  const pcbMaps = createSynchronizedPcbMaps({
    widthCm: PI_SBC_W,
    depthCm: PI_SBC_D,
    texWidth: 1792,
    maxAnisotropy,
    track,
    maskColors: isPi5 ? ['#178E56', '#117445', '#0B5733'] : ['#15834E', '#0F6B3F', '#0A522F'],
    traceOutlineColor: '#073C21',
    traceColor: '#38CC82',
    pourColor: 'rgba(46, 188, 118, 0.25)',
    grooveColor: '#06361F',
    grooveHighlightColor: 'rgba(134, 239, 172, 0.28)',
    drawBoardDetail: (aCtx, _bCtx, _rCtx, h) => {
      // Copper ground pours across the 6-layer board
      h.drawCopperPour(-3.1, -1.5, 4.9, 3.2);

      // Dense 45° routed copper bus traces from Broadcom SoC -> GPIO, RAM, USB/GbE, HDMI
      for (let i = 0; i < 15; i++) {
        const sx = startX + i * PITCH;
        h.drawTrace(
          [
            [-0.75 + (i - 7) * 0.08, -0.9],
            [sx, -1.52],
            [sx, -1.84],
          ],
          0.026,
        );
        if (i % 2 === 0) h.drawVia(sx, -1.58, 0.036, 0.015);
      }

      // Differential buses from SoC to right-edge USB / GbE towers
      for (let k = -4; k <= 4; k++) {
        const y0 = -0.18 + k * 0.14;
        h.drawTrace(
          [
            [-0.05, y0],
            [0.85, y0],
            [1.45, y0 + k * 0.12],
            [2.45, y0 + k * 0.14],
          ],
          0.026,
        );
      }

      // Traces from SoC down to Dual Micro-HDMI + USB-C Power
      for (let k = -3; k <= 3; k++) {
        h.drawTrace(
          [
            [-0.75 + k * 0.14, 0.55],
            [-0.75 + k * 0.16, 1.35],
            [-0.65 + k * 0.22, 2.05],
          ],
          0.026,
        );
      }

      // Scattered ENIG gold ground-plane stitching vias
      for (const [vx, vz] of [
        [-2.8, 0.3],
        [-2.5, 0.55],
        [-1.95, 0.25],
        [-1.95, -0.45],
        [0.45, -1.1],
        [0.65, -0.75],
        [1.4, -1.2],
        [1.4, 1.3],
        [0.4, 1.45],
        [-1.6, 1.55],
      ]) {
        h.drawVia(vx, vz, 0.044, 0.018);
      }

      // Baked contact AO beneath every component
      h.drawContactAo(-0.75, -0.18, 1.68, 1.68, 0.52); // SoC
      h.drawContactAo(-0.75, -1.32, 1.15, 0.86, 0.44); // LPDDR4X
      h.drawContactAo(-2.55, -1.15, 1.32, 1.16, 0.48); // RF Shield
      if (isPi5) {
        h.drawContactAo(1.02, 0.55, 1.16, 1.16, 0.46); // RP1
        h.drawContactAo(-PI_SBC_W / 2 + 0.26, -0.2, 0.5, 1.5, 0.42); // PCIe
      }
      h.drawContactAo(PI_SBC_W / 2 - 0.56, gbeZ, 1.9, 1.48, 0.55); // GbE
      h.drawContactAo(PI_SBC_W / 2 - 0.48, usb3Z, 1.68, 1.34, 0.54); // USB3
      h.drawContactAo(PI_SBC_W / 2 - 0.48, usb2Z, 1.68, 1.34, 0.54); // USB2
      h.drawContactAo(-2.32, PI_SBC_D / 2 - 0.24, 0.96, 0.78, 0.44); // USB-C
      h.drawContactAo(-1.15, PI_SBC_D / 2 - 0.22, 0.72, 0.65, 0.42); // HDMI0
      h.drawContactAo(-0.1, PI_SBC_D / 2 - 0.22, 0.72, 0.65, 0.42); // HDMI1
      h.drawContactAo(-0.82, -1.99, 15 * PITCH + 0.16, 0.66, 0.44); // 40-pin GPIO

      // Crisp 40-pin GPIO Silkscreen Outline & Pin Names
      aCtx.strokeStyle = '#F8FAFC';
      aCtx.lineWidth = 3.5;
      aCtx.strokeRect(
        h.px(startX - 0.18),
        h.pz(-2.3),
        (15 * PITCH + 0.12) * h.sc,
        0.64 * h.sc,
      );

      RPI_SBC_SILKSCREEN_OUTER.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -2.38, 0.068);
      });
      RPI_SBC_SILKSCREEN_INNER.forEach((lbl, idx) => {
        h.drawSilkText(lbl, startX + idx * PITCH, -1.48, 0.068, { rotate: -Math.PI / 2 });
      });

      // Signature Raspberry Pi Emblem & Crisp Branding
      drawRaspberryEmblem(aCtx, h.px(-2.62), h.pz(0.95), 40, '#FFFFFF');
      h.drawSilkText(isPi5 ? 'Raspberry Pi 5' : 'Raspberry Pi 4 Model B', -2.06, 0.86, 0.16, {
        align: 'left',
        font: `800 ${Math.round(0.165 * h.sc)}px "Outfit", sans-serif`,
      });
      h.drawSilkText(
        isPi5 ? 'BCM2712 · RP1 I/O · PCIe 2.0' : 'BCM2711 · Dual 4K HDMI · GbE',
        -2.06,
        1.16,
        0.08,
        { align: 'left', color: '#BBF7D0' },
      );
      h.drawSilkText('J8 GPIO', startX - 0.22, -2.02, 0.064, { rotate: -Math.PI / 2 });

      // Port silkscreen labels along front edge
      h.drawSilkText('USB-C PWR', -2.32, 1.94, 0.072);
      h.drawSilkText('HDMI0', -1.15, 1.94, 0.072);
      h.drawSilkText('HDMI1', -0.1, 1.94, 0.072);
      if (isPi5) {
        h.drawSilkText('PCIe', -3.02, -0.2, 0.072, { rotate: -Math.PI / 2 });
        h.drawSilkText('PWR', -3.12, 1.56, 0.065);
        h.drawSilkText('CAM/DISP', 1.48, -0.78, 0.062, { rotate: -Math.PI / 2 });
      } else {
        h.drawSilkText('A/V', 0.95, 1.94, 0.072);
        h.drawSilkText('CAMERA', 1.18, 1.05, 0.062, { rotate: -Math.PI / 2 });
        h.drawSilkText('DISPLAY', -3.1, -0.18, 0.062, { rotate: -Math.PI / 2 });
      }
    },
  });

  const pcbTopMat = track(
    new THREE.MeshPhysicalMaterial({
      map: pcbMaps.albedoMap,
      bumpMap: pcbMaps.bumpMap,
      bumpScale: 0.024,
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
    new THREE.MeshStandardMaterial({ color: 0x0b5633, roughness: 0.56, metalness: 0.05 }),
  );
  const pcb = new THREE.Mesh(
    track(createBeveledPcbGeometry(PI_SBC_W, PI_SBC_D, UNO_THICK, 0.14, 0.014)),
    [pcbTopMat, pcbEdgeMat],
  );
  pcb.position.y = UNO_PCB_BOTTOM_Y;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // Authentic Dual-Row Exposed ENIG Gold 40-Pin GPIO Header
  addDetailedPinHeaderStrip({
    group,
    startX,
    zPositions: [-2.14, -1.84],
    count: 15,
    style: 'male_gpio',
    kit,
    track,
  });

  // Main Broadcom SoC with Metallic Brushed IHS Heatspreader + Dark BGA Substrate
  addDetailedIcChip({
    group,
    x: -0.75,
    z: -0.18,
    w: 1.36,
    d: 1.36,
    h: 0.22,
    title: isPi5 ? 'BCM2712' : 'BCM2711',
    subtitle: isPi5 ? 'BROADCOM · 2.4GHz' : 'BROADCOM · 1.5GHz',
    metallicIhs: true,
    maxAnisotropy,
    kit,
    track,
  });

  // LPDDR4X RAM Module (Micron / Samsung BGA package)
  addDetailedIcChip({
    group,
    x: -0.75,
    z: -1.32,
    w: 0.96,
    d: 0.68,
    h: 0.12,
    title: isPi5 ? 'LPDDR4X' : 'LPDDR4',
    subtitle: isPi5 ? '8GB · 4267' : '4GB · 3200',
    leadsPerSide: 0,
    maxAnisotropy,
    kit,
    track,
  });

  // PMIC Power Management IC + Shielded Inductors
  addDetailedIcChip({
    group,
    x: -2.28,
    z: 1.48,
    w: 0.56,
    d: 0.56,
    h: 0.1,
    title: isPi5 ? 'DA9091' : 'MXL7704',
    leadsPerSide: 6,
    maxAnisotropy,
    kit,
    track,
  });

  const inductorGeo = track(roundedBox(0.32, 0.18, 0.32, 0.028, 2));
  [
    [-1.72, 1.48],
    [-2.78, 1.48],
    [0.24, -0.92],
  ].forEach(([ix, iz]) => {
    const ind = new THREE.Mesh(inductorGeo, kit.darkCharcoal);
    ind.position.set(ix, UNO_PCB_TOP_Y + 0.09, iz);
    ind.castShadow = true;
    group.add(ind);
  });

  // Pi 5 Exclusive RP1 Southbridge + PCIe + Dual MIPI vs Pi 4B CSI/DSI + VL805 USB Controller
  if (isPi5) {
    addDetailedIcChip({
      group,
      x: 1.02,
      z: 0.55,
      w: 0.96,
      d: 0.96,
      h: 0.13,
      title: 'RP1',
      subtitle: 'RPi I/O HUB',
      leadsPerSide: 0,
      maxAnisotropy,
      kit,
      track,
    });
    // PCIe 2.0 FFC Connector on left edge
    addDetailedRibbonConnector({
      group,
      x: -PI_SBC_W / 2 + 0.24,
      z: -0.2,
      length: 1.32,
      kit,
      track,
    });
    // Dual MIPI CSI/DSI connectors
    addDetailedRibbonConnector({
      group,
      x: 1.24,
      z: -0.82,
      length: 0.96,
      kit,
      track,
    });
    addDetailedRibbonConnector({
      group,
      x: 1.62,
      z: -0.82,
      length: 0.96,
      kit,
      track,
    });
  } else {
    // Pi 4B VL805 USB 3.0 Controller + Broadcom Gigabit PHY
    addDetailedIcChip({
      group,
      x: 1.02,
      z: 0.15,
      w: 0.62,
      d: 0.62,
      h: 0.1,
      title: 'VL805',
      subtitle: 'USB 3.0',
      leadsPerSide: 8,
      maxAnisotropy,
      kit,
      track,
    });
    addDetailedIcChip({
      group,
      x: 1.02,
      z: -1.15,
      w: 0.56,
      d: 0.56,
      h: 0.1,
      title: 'BCM54213',
      leadsPerSide: 6,
      maxAnisotropy,
      kit,
      track,
    });
    // Pi 4B DSI Display (left edge) & CSI Camera (middle-right) Ribbon Connectors
    addDetailedRibbonConnector({
      group,
      x: -PI_SBC_W / 2 + 0.26,
      z: -0.18,
      length: 1.48,
      kit,
      track,
    });
    addDetailedRibbonConnector({
      group,
      x: 0.85,
      z: 1.15,
      length: 1.42,
      kit,
      track,
    });
  }

  // Brushed Aluminum Wireless RF Shield Can with Laser-Etched Raspberry Emblem
  addDetailedRfShield({
    group,
    x: -2.55,
    z: -1.15,
    w: 1.14,
    d: 0.98,
    h: 0.22,
    title: 'CYW43455',
    subtitle: '2.4/5GHz Wi-Fi',
    badge: 'BT 5.0 · FCC',
    maxAnisotropy,
    kit,
    track,
    drawEmblem: (ctx) => drawRaspberryEmblem(ctx, 256, 392, 56, '#1E293B'),
  });

  // Right Edge I/O Towers: Authentic Gigabit RJ45 + Stacked USB 3.0 (Blue) + Stacked USB 2.0 (Black)
  addDetailedEthernetPort({
    group,
    x: PI_SBC_W / 2 - 0.58,
    z: gbeZ,
    kit,
    track,
  });
  addDetailedUsbAStack({
    group,
    x: PI_SBC_W / 2 - 0.46,
    z: usb3Z,
    isUsb3: true,
    kit,
    track,
  });
  addDetailedUsbAStack({
    group,
    x: PI_SBC_W / 2 - 0.46,
    z: usb2Z,
    isUsb3: false,
    kit,
    track,
  });

  // Front (+Z) Edge Ports: Recessed USB-C Power + Dual Micro-HDMI (+ 3.5mm A/V Jack on Pi 4B)
  addDetailedUsbCPort({
    group,
    x: -2.32,
    z: PI_SBC_D / 2 - 0.24,
    facing: 'front',
    kit,
    track,
  });
  for (const hx of [-1.15, -0.1]) {
    addDetailedHdmiPort({
      group,
      x: hx,
      z: PI_SBC_D / 2 - 0.22,
      width: 0.58,
      depth: 0.52,
      height: 0.25,
      kit,
      track,
    });
  }
  if (!isPi5) {
    const avBody = new THREE.Mesh(track(roundedBox(0.52, 0.44, 0.88, 0.035, 2)), kit.blackPlastic);
    avBody.position.set(0.95, UNO_PCB_TOP_Y + 0.22, PI_SBC_D / 2 - 0.34);
    avBody.castShadow = true;
    group.add(avBody);
    const avRing = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 18)),
      kit.chromeMetal,
    );
    avRing.rotation.x = Math.PI / 2;
    avRing.position.set(0.95, UNO_PCB_TOP_Y + 0.22, PI_SBC_D / 2 + 0.12);
    group.add(avRing);
    const avHole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 14)),
      kit.recessDark,
    );
    avHole.rotation.x = Math.PI / 2;
    avHole.position.set(0.95, UNO_PCB_TOP_Y + 0.22, PI_SBC_D / 2 + 0.13);
    group.add(avHole);
  }

  // Dense SMD ceramic cap banks, resistors, and crystals
  addDetailedSmdPassives({
    group,
    capacitors: [
      [-1.72, -0.35, 0],
      [-1.72, -0.1, 0],
      [-1.72, 0.15, 0],
      [-1.72, 0.4, 0],
      [0.2, -0.35, 0],
      [0.2, -0.12, 0],
      [0.2, 0.12, 0],
      [0.2, 0.36, 0],
      [-1.32, 1.38, Math.PI / 2],
      [-0.96, 1.38, Math.PI / 2],
      [-0.55, 1.38, Math.PI / 2],
      [-0.18, 1.38, Math.PI / 2],
      [0.42, 1.38, Math.PI / 2],
      [0.42, -1.35, 0],
      [0.68, -1.35, 0],
    ],
    resistors: [
      [-2.02, -0.55, Math.PI / 2],
      [-2.02, 0.45, Math.PI / 2],
      [-1.4, -1.25, 0],
      [-1.4, -1.42, 0],
      [0.52, 0.65, 0],
      [0.52, 0.84, 0],
      [-2.85, 1.12, 0],
      [-2.85, 1.3, 0],
    ],
    crystals: [
      [0.18, 0.68, 0],
      [0.44, -0.56, Math.PI / 2],
    ],
    kit,
    track,
  });

  // 3D Gold Mounting Holes
  addDetailedMountingHoles({
    group,
    positions: mountHoles,
    outerR: 0.165,
    innerR: 0.1,
    kit,
    track,
  });

  // Interactive Power / Reset Tactile Switch
  const btnX = -3.12;
  const btnZ = 1.85;
  const pwrBtn = addDetailedTactButton({
    group,
    x: btnX,
    z: btnZ,
    capColorHex: isPi5 ? 0xf8fafc : 0xe2e8f0,
    scale: 1.12,
    kit,
    track,
  });
  const resetBtn = pwrBtn.plunger;
  const resetBtnMat = resetBtn.material as THREE.MeshPhysicalMaterial;
  const resetHitMesh = pwrBtn.hitMesh;
  resetHitMesh.userData = {
    interactiveType: 'uno_reset',
    partLabel: isPi5 ? 'Raspberry Pi 5 Power / Reset' : 'Raspberry Pi 4B Reset',
    labelWorldPos: new THREE.Vector3(UNO_POS.x + btnX, UNO_PCB_TOP_Y + 0.44, UNO_POS.z + btnZ),
  };

  // Red PWR LED + Green ACT LED
  const pwrLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xef4444,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const actLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x22c55e,
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    }),
  );
  const pwrLed = new THREE.Mesh(track(roundedBox(0.15, 0.075, 0.1, 0.015)), pwrLedMat);
  pwrLed.position.set(-3.16, UNO_PCB_TOP_Y + 0.038, 1.32);
  group.add(pwrLed);

  const actLed = new THREE.Mesh(track(roundedBox(0.15, 0.075, 0.1, 0.015)), actLedMat);
  actLed.position.set(-3.16, UNO_PCB_TOP_Y + 0.038, 1.08);
  group.add(actLed);

  const actLight = new THREE.PointLight(0x22c55e, 0, 2.2, 2);
  actLight.position.set(-3.16, UNO_PCB_TOP_Y + 0.22, 1.08);
  group.add(actLight);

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
      resetBtnMat.emissive.setHex(hoverReset ? 0x16a34a : 0x000000);

      pwrLedMat.emissiveIntensity = THREE.MathUtils.damp(
        pwrLedMat.emissiveIntensity,
        ledPower ? 3.5 : 0,
        16,
        delta,
      );
      _tmpColor.setHex(ledPower ? 0xfca5a5 : 0x334155);
      pwrLedMat.color.lerp(_tmpColor, Math.min(1, delta * 14));

      const actActive = led13 || ledTX;
      actLedMat.emissiveIntensity = THREE.MathUtils.damp(
        actLedMat.emissiveIntensity,
        actActive ? 4.0 : 0,
        20,
        delta,
      );
      _tmpColor.setHex(actActive ? 0x86efac : 0x334155);
      actLedMat.color.lerp(_tmpColor, Math.min(1, delta * 18));
      actLight.intensity = THREE.MathUtils.damp(
        actLight.intensity,
        actActive ? 0.9 : 0,
        18,
        delta,
      );
    },
  };
}
