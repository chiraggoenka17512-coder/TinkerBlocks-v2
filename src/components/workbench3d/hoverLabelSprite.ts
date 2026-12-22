import * as THREE from 'three';

export interface HoverLabelSpriteHandle {
  sprite: THREE.Sprite;
  update: (label: string | null, worldPos: THREE.Vector3 | null, delta: number) => void;
  dispose: () => void;
}

/**
 * Renders a crisp high-DPI 3D billboard text sprite directly above whichever
 * workbench component is currently hovered (e.g. '220Ω Resistor', 'Red LED').
 */
export function createHoverLabelSprite(maxAnisotropy: number): HoverLabelSpriteHandle {
  const textureCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

  const getLabelTexture = (text: string): { tex: THREE.CanvasTexture; aspect: number } => {
    const cached = textureCache.get(text);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const font = '700 40px "Plus Jakarta Sans", "JetBrains Mono", system-ui, sans-serif';
    ctx.font = font;
    const measured = Math.ceil(ctx.measureText(text).width);
    const canvasW = Math.max(256, Math.min(768, measured + 92));
    const canvasH = 112;

    canvas.width = canvasW;
    canvas.height = canvasH;

    // Re-apply font after canvas resize
    ctx.font = font;
    ctx.clearRect(0, 0, canvasW, canvasH);

    // Rounded pill badge
    const padX = 8;
    const padY = 12;
    const w = canvasW - padX * 2;
    const h = canvasH - padY * 2;
    const r = h / 2;

    ctx.beginPath();
    ctx.moveTo(padX + r, padY);
    ctx.lineTo(padX + w - r, padY);
    ctx.quadraticCurveTo(padX + w, padY, padX + w, padY + r);
    ctx.lineTo(padX + w, padY + h - r);
    ctx.quadraticCurveTo(padX + w, padY + h, padX + w - r, padY + h);
    ctx.lineTo(padX + r, padY + h);
    ctx.quadraticCurveTo(padX, padY + h, padX, padY + h - r);
    ctx.lineTo(padX, padY + r);
    ctx.quadraticCurveTo(padX, padY, padX + r, padY);
    ctx.closePath();

    ctx.fillStyle = 'rgba(11, 19, 27, 0.94)';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvasW / 2, canvasH / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;

    const entry = { tex, aspect: canvasW / canvasH };
    textureCache.set(text, entry);
    return entry;
  };

  const material = new THREE.SpriteMaterial({
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.visible = false;
  sprite.renderOrder = 60;

  let currentLabel: string | null = null;
  let currentOpacity = 0;
  let currentYOffset = 0;
  const targetPos = new THREE.Vector3();

  return {
    sprite,
    update: (label, worldPos, delta) => {
      const active = Boolean(label && worldPos);
      if (active && label && worldPos) {
        if (currentLabel !== label) {
          currentLabel = label;
          const { tex, aspect } = getLabelTexture(label);
          material.map = tex;
          material.needsUpdate = true;
          const baseH = 0.46;
          sprite.scale.set(baseH * aspect, baseH, 1);
        }
        targetPos.copy(worldPos);
      }

      currentOpacity = THREE.MathUtils.damp(currentOpacity, active ? 1 : 0, 18, delta);
      currentYOffset = THREE.MathUtils.damp(currentYOffset, active ? 0.56 : 0.36, 18, delta);

      if (currentOpacity < 0.02) {
        sprite.visible = false;
      } else {
        sprite.visible = true;
        material.opacity = currentOpacity;
        sprite.position.set(targetPos.x, targetPos.y + currentYOffset, targetPos.z);
      }
    },
    dispose: () => {
      textureCache.forEach(({ tex }) => tex.dispose());
      textureCache.clear();
      material.dispose();
    },
  };
}
