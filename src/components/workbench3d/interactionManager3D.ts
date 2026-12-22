import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { AnalogPinName } from '../../arduino/types';
import {
  BB_TOP_Y,
  findNearestSocketAtPoint,
  UNO_SOCKET_TOP_Y,
} from './socketRegistry';
import type { BuildTool, WorkbenchMode } from './studentCircuitTypes';

export interface HoverStatePayload {
  hoverReset: boolean;
  hoveredWireId: string | null;
  hoveredStudentWireId: string | null;
  hoveredStudentPartId: string | null;
  hoveredButtonPin: number | null;
  hoveredCustomButtonId: string | null;
  hoveredCustomLedId: string | null;
  hoveredCustomPotId: string | null;
  hoveredSlideSwitchId: string | null;
  hoveredMultimeterDialId: string | null;
  hoveredPotPin: AnalogPinName | null;
  hoveredUltrasonic: boolean;
  hoveredSocketId: string | null;
  hoveredPartLabel: string | null;
  hoveredPartPos: THREE.Vector3 | null;
  cursorWorldPos: THREE.Vector3 | null;
  pointerClient: { x: number; y: number } | null;
}

export interface InteractionTargetCallbacks {
  onUnoResetClick: () => void;
  onButtonChange: (pin: number, pressed: boolean) => void;
  onCustomButtonChange?: (customId: string, pressed: boolean) => void;
  onCustomLedToggle?: (customId: string) => void;
  onCustomPotChange?: (customId: string, value: number) => void;
  onSlideSwitchToggle?: (idOrPin: string) => void;
  onMultimeterModeCycle?: (customId: string) => void;
  onPotChange: (analogPin: AnalogPinName, value: number) => void;
  onUltrasonicDistanceChange: (cm: number) => void;
  onWireToggle: (wireId: string) => void;
  onSocketClick?: (socketId: string) => void;
  onSelectStudentPart?: (partId: string | null) => void;
  onDeleteStudentPart?: (partId: string) => void;
  onDeleteStudentWire?: (wireId: string) => void;
  onHoverStateChange: (hover: HoverStatePayload) => void;
}

export interface InteractionManagerHandle {
  setInteractiveTargets: (targets: THREE.Object3D[]) => void;
  setInteractionMode: (mode: WorkbenchMode, tool: BuildTool) => void;
  setVisibleSurfaces: (showBoard: boolean, showBreadboard: boolean) => void;
  setUltrasonicRailBounds: (originZ: number, length: number) => void;
  syncAnalogValue: (pin: AnalogPinName, val: number) => void;
  syncCustomPotValue: (customId: string, val: number) => void;
  dispose: () => void;
}

const _pointerNdc = new THREE.Vector2();
const _planeHit = new THREE.Vector3();
const _unoHit = new THREE.Vector3();
const _bbHit = new THREE.Vector3();
const _offboardHit = new THREE.Vector3();
const _tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _unoHeaderPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -UNO_SOCKET_TOP_Y);
const _bbTopPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BB_TOP_Y);
const _offboardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.7);

/**
 * Throttled raycasting & pointer arbitration manager for both Auto-Wire mode
 * and Interactive Build Mode (Select/Interact, Point-to-Point Wire Tool, Unplug/Delete).
 */
export function createInteractionManager3D(params: {
  domElement: HTMLElement;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  callbacks: InteractionTargetCallbacks;
}): InteractionManagerHandle {
  const { domElement, camera, controls, callbacks } = params;
  const raycaster = new THREE.Raycaster();
  let targets: THREE.Object3D[] = [];
  let workbenchMode: WorkbenchMode = 'autowire';
  let buildTool: BuildTool = 'select';
  let allowUnoSockets = true;
  let allowBbSockets = true;
  let railOriginZ = 2.9;
  let railLength = 4.6;

  const analogValues: Record<AnalogPinName, number> = {
    A0: 512,
    A1: 256,
    A2: 768,
    A3: 0,
    A4: 512,
    A5: 1023,
  };

  const customPotValues: Record<string, number> = {};

  let activeDrag:
    | { kind: 'button'; pin: number }
    | { kind: 'custom_button'; customId: string }
    | { kind: 'pot'; analogPin: AnalogPinName; startX: number; startVal: number }
    | { kind: 'custom_pot'; customId: string; startX: number; startVal: number }
    | { kind: 'ultrasonic' }
    | null = null;

  let pointerDownInfo: {
    x: number;
    y: number;
    hit: THREE.Object3D | null;
    socketId: string | null;
  } | null = null;
  let lastHoverCheck = 0;

  const updateNdc = (e: PointerEvent) => {
    const rect = domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  };

  const pickTarget = (e: PointerEvent): THREE.Object3D | null => {
    if (targets.length === 0) return null;
    updateNdc(e);
    raycaster.setFromCamera(_pointerNdc, camera);
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length > 0 ? hits[0].object : null;
  };

  const pickSocket = (e: PointerEvent): { socketId: string | null; cursorWorld: THREE.Vector3 | null } => {
    updateNdc(e);
    raycaster.setFromCamera(_pointerNdc, camera);
    const hitUno = allowUnoSockets ? raycaster.ray.intersectPlane(_unoHeaderPlane, _unoHit) : null;
    const hitOff = raycaster.ray.intersectPlane(_offboardPlane, _offboardHit);
    const hitBb = allowBbSockets ? raycaster.ray.intersectPlane(_bbTopPlane, _bbHit) : null;
    const nearest = findNearestSocketAtPoint(hitUno, hitBb, hitOff);
    const hitTable = raycaster.ray.intersectPlane(_tablePlane, _planeHit);
    const cursorWorld = nearest
      ? nearest.pos.clone()
      : hitBb
        ? hitBb.clone()
        : hitUno
          ? hitUno.clone()
          : hitTable
            ? hitTable.clone()
            : null;
    return { socketId: nearest?.id ?? null, cursorWorld };
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;

    const hit = pickTarget(e);
    const hitKind = hit?.userData?.interactiveType as string | undefined;
    const chassisSocketId =
      hitKind === 'chassis_socket' && typeof hit?.userData?.socketId === 'string'
        ? hit.userData.socketId
        : null;
    const { socketId: benchSocketId } =
      workbenchMode === 'robotics' ? { socketId: null } : pickSocket(e);
    const socketId = chassisSocketId ?? benchSocketId;
    pointerDownInfo = { x: e.clientX, y: e.clientY, hit, socketId };

    // In Wire or Delete tool in Build or Robotics Mode, never intercept drags as button/pot drags
    if (
      (workbenchMode === 'build' || workbenchMode === 'robotics') &&
      (buildTool === 'wire' || buildTool === 'delete')
    ) {
      return;
    }

    if (!hit) return;

    const kind = hitKind;
    if (kind === 'button') {
      const pin = Number(hit.userData.pin);
      activeDrag = { kind: 'button', pin };
      controls.enabled = false;
      callbacks.onButtonChange(pin, true);
      domElement.setPointerCapture(e.pointerId);
    } else if (kind === 'custom_button') {
      const customId = String(hit.userData.customId);
      activeDrag = { kind: 'custom_button', customId };
      controls.enabled = false;
      if (workbenchMode === 'build') {
        callbacks.onSelectStudentPart?.(customId);
      }
      callbacks.onCustomButtonChange?.(customId, true);
      domElement.setPointerCapture(e.pointerId);
    } else if (kind === 'potentiometer') {
      const analogPin = hit.userData.analogPin as AnalogPinName;
      activeDrag = {
        kind: 'pot',
        analogPin,
        startX: e.clientX,
        startVal: analogValues[analogPin] ?? 512,
      };
      controls.enabled = false;
      domElement.style.cursor = 'ew-resize';
      domElement.setPointerCapture(e.pointerId);
    } else if (kind === 'custom_pot') {
      const customId = String(hit.userData.customId);
      activeDrag = {
        kind: 'custom_pot',
        customId,
        startX: e.clientX,
        startVal: customPotValues[customId] ?? 512,
      };
      controls.enabled = false;
      if (workbenchMode === 'build') {
        callbacks.onSelectStudentPart?.(customId);
      }
      domElement.style.cursor = 'ew-resize';
      domElement.setPointerCapture(e.pointerId);
    } else if (kind === 'ultrasonic_target') {
      activeDrag = { kind: 'ultrasonic' };
      controls.enabled = false;
      domElement.style.cursor = 'ns-resize';
      domElement.setPointerCapture(e.pointerId);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activeDrag) {
      if (activeDrag.kind === 'pot') {
        const dx = e.clientX - activeDrag.startX;
        const nextVal = Math.max(0, Math.min(1023, Math.round(activeDrag.startVal + dx * 5.2)));
        analogValues[activeDrag.analogPin] = nextVal;
        callbacks.onPotChange(activeDrag.analogPin, nextVal);
      } else if (activeDrag.kind === 'custom_pot') {
        const dx = e.clientX - activeDrag.startX;
        const nextVal = Math.max(0, Math.min(1023, Math.round(activeDrag.startVal + dx * 5.2)));
        customPotValues[activeDrag.customId] = nextVal;
        callbacks.onCustomPotChange?.(activeDrag.customId, nextVal);
      } else if (activeDrag.kind === 'ultrasonic') {
        updateNdc(e);
        raycaster.setFromCamera(_pointerNdc, camera);
        if (raycaster.ray.intersectPlane(_tablePlane, _planeHit)) {
          const minZ = railOriginZ + 0.3;
          const maxZ = railOriginZ + railLength - 0.3;
          const norm = Math.max(0, Math.min(1, (_planeHit.z - minZ) / Math.max(0.1, maxZ - minZ)));
          const cm = Math.round(2 + norm * 198);
          callbacks.onUltrasonicDistanceChange(cm);
        }
      }
      return;
    }

    const now = performance.now();
    const isInteractiveEditMode = workbenchMode === 'build' || workbenchMode === 'robotics';
    const minInterval = isInteractiveEditMode && buildTool === 'wire' ? 18 : 35;
    if (now - lastHoverCheck < minInterval) return;
    lastHoverCheck = now;

    const rect = domElement.getBoundingClientRect();
    const pointerClient = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    const hit = pickTarget(e);
    const kind = hit?.userData?.interactiveType as string | undefined;
    const isWireTool = isInteractiveEditMode && buildTool === 'wire';
    const isDeleteTool = isInteractiveEditMode && buildTool === 'delete';

    const hoverReset = !isWireTool && !isDeleteTool && kind === 'uno_reset';
    const hoveredWireId = kind === 'wire' ? String(hit!.userData.wireId) : null;
    const hoveredStudentWireId = kind === 'student_wire' ? String(hit!.userData.wireId) : null;
    const hoveredStudentPartId =
      hit?.userData?.customId ? String(hit.userData.customId) : null;
    const hoveredButtonPin = !isWireTool && kind === 'button' ? Number(hit!.userData.pin) : null;
    const hoveredCustomButtonId =
      !isWireTool && kind === 'custom_button' ? String(hit!.userData.customId) : null;
    const hoveredCustomLedId =
      !isWireTool && kind === 'custom_led' ? String(hit!.userData.customId) : null;
    const hoveredCustomPotId =
      !isWireTool && kind === 'custom_pot' ? String(hit!.userData.customId) : null;
    const hoveredSlideSwitchId =
      !isWireTool &&
      (kind === 'slideswitch' || kind === 'custom_slideswitch' || kind === 'slide_switch')
        ? String(hit!.userData.customId ?? hit!.userData.slideSwitchId ?? `pin:${hit!.userData.pin}`)
        : null;
    const hoveredMultimeterDialId =
      !isWireTool && kind === 'multimeter_dial' && hit?.userData?.customId
        ? String(hit.userData.customId)
        : null;
    const hoveredPotPin =
      !isWireTool && kind === 'potentiometer' ? (hit!.userData.analogPin as AnalogPinName) : null;
    const hoveredUltrasonic = !isWireTool && !isDeleteTool && kind === 'ultrasonic_target';

    const hoveredPartLabel =
      !isWireTool && typeof hit?.userData?.partLabel === 'string' ? hit.userData.partLabel : null;
    const rawLabelPos = hit?.userData?.labelWorldPos as THREE.Vector3 | undefined;
    const hoveredPartPos =
      hoveredPartLabel && rawLabelPos
        ? hoveredUltrasonic
          ? new THREE.Vector3(rawLabelPos.x, 1.55, rawLabelPos.z)
          : rawLabelPos
        : null;

    // Detect hover over any Arduino header socket, Breadboard tie-point hole, Offboard terminal, or Robot Chassis pin
    let hoveredSocketId: string | null = null;
    let cursorWorldPos: THREE.Vector3 | null = null;
    if (workbenchMode === 'robotics') {
      if (kind === 'chassis_socket' && typeof hit?.userData?.socketId === 'string') {
        hoveredSocketId = hit.userData.socketId;
        cursorWorldPos = hit.getWorldPosition(new THREE.Vector3());
      } else {
        updateNdc(e);
        raycaster.setFromCamera(_pointerNdc, camera);
        const hitDeck = raycaster.ray.intersectPlane(_offboardPlane, _offboardHit);
        cursorWorldPos = hitDeck ? hitDeck.clone() : null;
      }
    } else if (
      isWireTool ||
      (!hoveredPotPin && !hoveredCustomPotId && !hoveredUltrasonic && !hoverReset)
    ) {
      const picked = pickSocket(e);
      hoveredSocketId = picked.socketId;
      cursorWorldPos = picked.cursorWorld;
    }

    if (isWireTool) {
      domElement.style.cursor = hoveredSocketId ? 'crosshair' : 'cell';
    } else if (isDeleteTool) {
      domElement.style.cursor =
        hoveredStudentWireId || hoveredStudentPartId ? 'pointer' : 'not-allowed';
    } else if (
      hoverReset ||
      hoveredWireId ||
      hoveredStudentWireId ||
      hoveredSocketId ||
      hoveredButtonPin !== null ||
      hoveredCustomButtonId !== null ||
      hoveredCustomLedId !== null ||
      hoveredSlideSwitchId !== null ||
      hoveredStudentPartId !== null
    ) {
      domElement.style.cursor = 'pointer';
    } else if (hoveredPotPin || hoveredCustomPotId) {
      domElement.style.cursor = 'ew-resize';
    } else if (hoveredUltrasonic) {
      domElement.style.cursor = 'ns-resize';
    } else {
      domElement.style.cursor = 'grab';
    }

    callbacks.onHoverStateChange({
      hoverReset,
      hoveredWireId,
      hoveredStudentWireId,
      hoveredStudentPartId,
      hoveredButtonPin,
      hoveredCustomButtonId,
      hoveredCustomLedId,
      hoveredCustomPotId,
      hoveredSlideSwitchId,
      hoveredMultimeterDialId,
      hoveredPotPin,
      hoveredUltrasonic,
      hoveredSocketId,
      hoveredPartLabel,
      hoveredPartPos,
      cursorWorldPos,
      pointerClient,
    });
  };

  const onPointerLeave = () => {
    callbacks.onHoverStateChange({
      hoverReset: false,
      hoveredWireId: null,
      hoveredStudentWireId: null,
      hoveredStudentPartId: null,
      hoveredButtonPin: null,
      hoveredCustomButtonId: null,
      hoveredCustomLedId: null,
      hoveredCustomPotId: null,
      hoveredSlideSwitchId: null,
      hoveredMultimeterDialId: null,
      hoveredPotPin: null,
      hoveredUltrasonic: false,
      hoveredSocketId: null,
      hoveredPartLabel: null,
      hoveredPartPos: null,
      cursorWorldPos: null,
      pointerClient: null,
    });
  };

  const finishInteraction = (e: PointerEvent, allowClick: boolean) => {
    if (activeDrag) {
      if (activeDrag.kind === 'button') {
        callbacks.onButtonChange(activeDrag.pin, false);
      } else if (activeDrag.kind === 'custom_button') {
        callbacks.onCustomButtonChange?.(activeDrag.customId, false);
      }
      activeDrag = null;
      controls.enabled = true;
      domElement.style.cursor = 'grab';
      try {
        if (domElement.hasPointerCapture(e.pointerId)) {
          domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors when pointer capture already ended
      }
    }

    if (allowClick && pointerDownInfo) {
      const dist = Math.hypot(e.clientX - pointerDownInfo.x, e.clientY - pointerDownInfo.y);
      if (dist <= 7) {
        if (workbenchMode === 'build' || workbenchMode === 'robotics') {
          if (buildTool === 'wire') {
            if (pointerDownInfo.socketId) {
              callbacks.onSocketClick?.(pointerDownInfo.socketId);
            }
          } else if (buildTool === 'delete') {
            const hit = pointerDownInfo.hit;
            const kind = hit?.userData?.interactiveType as string | undefined;
            if (kind === 'student_wire') {
              callbacks.onDeleteStudentWire?.(String(hit!.userData.wireId));
            } else if (hit?.userData?.customId) {
              callbacks.onDeleteStudentPart?.(String(hit.userData.customId));
            }
          } else {
            // Select / Interact tool in Build or Robotics Mode
            const hit = pointerDownInfo.hit;
            const kind = hit?.userData?.interactiveType as string | undefined;
            if (kind === 'uno_reset') {
              callbacks.onUnoResetClick();
            } else if (
              (kind === 'custom_slideswitch' || kind === 'slide_switch') &&
              (hit?.userData?.customId || hit?.userData?.slideSwitchId)
            ) {
              const cid = String(hit.userData.customId ?? hit.userData.slideSwitchId);
              callbacks.onSelectStudentPart?.(cid);
              callbacks.onSlideSwitchToggle?.(cid);
            } else if (kind === 'multimeter_dial' && hit?.userData?.customId) {
              const cid = String(hit.userData.customId);
              callbacks.onSelectStudentPart?.(cid);
              callbacks.onMultimeterModeCycle?.(cid);
            } else if (kind === 'chassis_socket' && pointerDownInfo.socketId) {
              callbacks.onSocketClick?.(pointerDownInfo.socketId);
            } else if (hit?.userData?.customId) {
              callbacks.onSelectStudentPart?.(String(hit.userData.customId));
            } else if (pointerDownInfo.socketId) {
              // Clicking an open socket in Select mode also supports seamless quick-wiring
              callbacks.onSelectStudentPart?.(null);
              callbacks.onSocketClick?.(pointerDownInfo.socketId);
            } else {
              callbacks.onSelectStudentPart?.(null);
            }
          }
        } else if (pointerDownInfo.hit) {
          // Auto-Wire mode original behavior
          const kind = pointerDownInfo.hit.userData?.interactiveType as string | undefined;
          if (kind === 'uno_reset') {
            callbacks.onUnoResetClick();
          } else if (kind === 'wire') {
            callbacks.onWireToggle(String(pointerDownInfo.hit.userData.wireId));
          } else if (kind === 'slideswitch') {
            callbacks.onSlideSwitchToggle?.(`pin:${pointerDownInfo.hit.userData.pin}`);
          } else if (kind === 'custom_led') {
            callbacks.onCustomLedToggle?.(String(pointerDownInfo.hit.userData.customId));
          }
        }
      }
    }
    pointerDownInfo = null;
  };

  const onPointerUp = (e: PointerEvent) => finishInteraction(e, true);
  const onPointerCancel = (e: PointerEvent) => finishInteraction(e, false);

  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerleave', onPointerLeave);
  domElement.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('pointercancel', onPointerCancel);

  return {
    setInteractiveTargets: (next) => {
      targets = next;
    },
    setInteractionMode: (mode, tool) => {
      workbenchMode = mode;
      buildTool = tool;
    },
    setVisibleSurfaces: (showBoard, showBreadboard) => {
      allowUnoSockets = showBoard;
      allowBbSockets = showBreadboard;
    },
    setUltrasonicRailBounds: (originZ, length) => {
      railOriginZ = originZ;
      railLength = length;
    },
    syncAnalogValue: (pin, val) => {
      analogValues[pin] = val;
    },
    syncCustomPotValue: (customId, val) => {
      customPotValues[customId] = val;
    },
    dispose: () => {
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerleave', onPointerLeave);
      domElement.removeEventListener('pointerup', onPointerUp);
      domElement.removeEventListener('pointercancel', onPointerCancel);
    },
  };
}
