import * as THREE from 'three';

export interface ProceduralMaterialSet {
  hardwoodFloor: THREE.MeshStandardMaterial;
  kitchenTile: THREE.MeshStandardMaterial;
  conservatoryTile: THREE.MeshStandardMaterial;
  studyWallpaper: THREE.MeshStandardMaterial;
  livingWallpaper: THREE.MeshStandardMaterial;
  kitchenWallpaper: THREE.MeshStandardMaterial;
  playroomWallpaper: THREE.MeshStandardMaterial;
  conservatoryWall: THREE.MeshStandardMaterial;
  ceilingPlaster: THREE.MeshStandardMaterial;
  trimWood: THREE.MeshStandardMaterial;
  oakFurniture: THREE.MeshStandardMaterial;
  walnutFurniture: THREE.MeshStandardMaterial;
  brickHearth: THREE.MeshStandardMaterial;
  wovenRug: THREE.MeshStandardMaterial;
  brassVent: THREE.MeshStandardMaterial;
  copperMetal: THREE.MeshStandardMaterial;
  fabricArmchair: THREE.MeshStandardMaterial;
  fabricSofa: THREE.MeshStandardMaterial;
  sheerCurtain: THREE.MeshStandardMaterial;
  terracottaPot: THREE.MeshStandardMaterial;
  glassSkylight: THREE.MeshPhysicalMaterial;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

function createHardwoodMaps(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const [c, ctx] = makeCanvas(512, 512);
  const [b, bctx] = makeCanvas(512, 512);

  const plankH = 64;
  const tones = ['#c88e55', '#be824a', '#cf985f', '#b57942', '#c58b52', '#d29c64'];

  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 190 + ((row * 53) % 70);
    for (let seg = -1; seg <= 2; seg++) {
      const x = seg * 256 + offset - 256;
      const tone = tones[(row * 3 + seg + 6) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x, y, 256, plankH);

      bctx.fillStyle = '#909090';
      bctx.fillRect(x, y, 256, plankH);

      // Subtle wood grain waves
      for (let g = 0; g < 18; g++) {
        const gy = y + 3 + (g * plankH) / 18;
        ctx.strokeStyle = g % 2 === 0 ? 'rgba(84, 46, 18, 0.12)' : 'rgba(255, 224, 178, 0.09)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + 85, gy + (g % 3) - 1, x + 170, gy - (g % 3) + 1, x + 256, gy);
        ctx.stroke();

        bctx.strokeStyle = 'rgba(110,110,110,0.28)';
        bctx.beginPath();
        bctx.moveTo(x, gy);
        bctx.lineTo(x + 256, gy);
        bctx.stroke();
      }

      // Plank seams (recessed in bump)
      ctx.strokeStyle = 'rgba(65, 36, 16, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, 254, plankH - 2);

      bctx.strokeStyle = '#363636';
      bctx.lineWidth = 3;
      bctx.strokeRect(x + 1, y + 1, 254, plankH - 2);
    }
  }

  return {
    map: toTexture(c, 5, 2, true),
    bumpMap: toTexture(b, 5, 2, false),
  };
}

function createCheckeredTileMaps(
  colorA: string,
  colorB: string,
  repX: number,
  repY: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [b, bctx] = makeCanvas(512, 512);
  const tile = 128;

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = col * tile;
      const y = row * tile;
      ctx.fillStyle = (row + col) % 2 === 0 ? colorA : colorB;
      ctx.fillRect(x, y, tile, tile);

      // Subtle ceramic speckle
      for (let i = 0; i < 90; i++) {
        const sx = x + ((i * 37 + row * 19) % (tile - 6)) + 3;
        const sy = y + ((i * 71 + col * 23) % (tile - 6)) + 3;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(60,55,48,0.05)';
        ctx.fillRect(sx, sy, 3, 3);
      }

      // Grout lines
      ctx.strokeStyle = 'rgba(130, 122, 108, 0.5)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);

      bctx.fillStyle = '#9a9a9a';
      bctx.fillRect(x + 4, y + 4, tile - 8, tile - 8);
      bctx.strokeStyle = '#383838';
      bctx.lineWidth = 6;
      bctx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }

  return {
    map: toTexture(c, repX, repY, true),
    bumpMap: toTexture(b, repX, repY, false),
  };
}

function createWallpaperMaps(
  baseHex: string,
  stripeHex: string,
  motifHex?: string
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [b, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Elegant vertical stripes
  ctx.fillStyle = stripeHex;
  for (let x = 0; x < 512; x += 64) {
    ctx.fillRect(x, 0, 22, 512);
    ctx.fillRect(x + 28, 0, 4, 512);
  }

  if (motifHex) {
    ctx.fillStyle = motifHex;
    for (let y = 32; y < 512; y += 96) {
      for (let x = 44; x < 512; x += 64) {
        ctx.beginPath();
        ctx.arc(x, y + ((x / 64) % 2) * 48, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Subtle woven paper texture
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const x = (i * 47) % 256;
    const y = (i * 89) % 256;
    bctx.fillStyle = i % 2 === 0 ? '#8c8c8c' : '#747474';
    bctx.fillRect(x, y, 2, 2);
  }

  return {
    map: toTexture(c, 5, 2, true),
    bumpMap: toTexture(b, 5, 2, false),
  };
}

function createBrickMaps(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [b, bctx] = makeCanvas(512, 512);

  // Warm mortar base
  ctx.fillStyle = '#d5c7b4';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, 512, 512);

  const brickColors = ['#b6593d', '#a64d35', '#c46546', '#9e4730', '#bc5d40'];
  const bh = 56;
  const bw = 120;

  for (let row = 0; row < 9; row++) {
    const y = row * (bh + 8) + 4;
    const shift = (row % 2) * 64;
    for (let col = -1; col <= 4; col++) {
      const x = col * (bw + 8) + shift;
      ctx.fillStyle = brickColors[(row * 5 + col + 10) % brickColors.length];
      ctx.fillRect(x, y, bw, bh);
      // Warm sunlit top bevel
      ctx.fillStyle = 'rgba(255, 226, 196, 0.16)';
      ctx.fillRect(x, y, bw, 6);

      bctx.fillStyle = '#b4b4b4';
      bctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
  }

  return {
    map: toTexture(c, 2, 2, true),
    bumpMap: toTexture(b, 2, 2, false),
  };
}

function createWovenRugMaps(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [b, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#b84a39';
  ctx.fillRect(0, 0, 512, 512);

  // Cream border frame
  ctx.strokeStyle = '#f2e4c9';
  ctx.lineWidth = 26;
  ctx.strokeRect(24, 24, 464, 464);

  // Ochre inner border
  ctx.strokeStyle = '#e5a943';
  ctx.lineWidth = 10;
  ctx.strokeRect(54, 54, 404, 404);

  // Geometric diamonds
  ctx.fillStyle = '#2d516b';
  for (let y = 112; y <= 400; y += 96) {
    for (let x = 112; x <= 400; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, y - 34);
      ctx.lineTo(x + 34, y);
      ctx.lineTo(x, y + 34);
      ctx.lineTo(x - 34, y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f4d58d';
      ctx.beginPath();
      ctx.moveTo(x, y - 16);
      ctx.lineTo(x + 16, y);
      ctx.lineTo(x, y + 16);
      ctx.lineTo(x - 16, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2d516b';
    }
  }

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    bctx.fillStyle = y % 8 === 0 ? '#9c9c9c' : '#6c6c6c';
    bctx.fillRect(0, y, 256, 2);
  }

  return {
    map: toTexture(c, 1, 1, true),
    bumpMap: toTexture(b, 4, 4, false),
  };
}

function createBrassVentMaps(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(256, 256);
  const [b, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = '#c89b3c';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#c8c8c8';
  bctx.fillRect(0, 0, 256, 256);

  // Outer brass bezel
  ctx.strokeStyle = '#9e7525';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 236);

  // Louver slots
  for (let y = 32; y < 224; y += 22) {
    ctx.fillStyle = '#2c2214';
    ctx.fillRect(28, y, 88, 12);
    ctx.fillRect(140, y, 88, 12);

    bctx.fillStyle = '#242424';
    bctx.fillRect(28, y, 88, 12);
    bctx.fillRect(140, y, 88, 12);
  }

  return {
    map: toTexture(c, 1, 1, true),
    bumpMap: toTexture(b, 1, 1, false),
  };
}

export function createProceduralMaterials(): ProceduralMaterialSet {
  const hardwood = createHardwoodMaps();
  const kitchenTile = createCheckeredTileMaps('#f6efe0', '#8bb49c', 6, 3);
  const conservatoryTile = createCheckeredTileMaps('#e4c29a', '#c9936a', 5, 3);

  const studyWall = createWallpaperMaps('#f6ecd6', '#ecdfc1', 'rgba(182,148,92,0.22)');
  const livingWall = createWallpaperMaps('#efe5d0', '#e3d5ba', 'rgba(176,112,72,0.18)');
  const kitchenWall = createWallpaperMaps('#eef4ec', '#ddeadd', 'rgba(98,156,120,0.2)');
  const playroomWall = createWallpaperMaps('#e9f2fa', '#d8e8f7', 'rgba(235,168,68,0.26)');
  const conservatoryWall = createWallpaperMaps('#f5f1e6', '#eae3d2');

  const brick = createBrickMaps();
  const rug = createWovenRugMaps();
  const brass = createBrassVentMaps();

  return {
    hardwoodFloor: new THREE.MeshStandardMaterial({
      map: hardwood.map,
      bumpMap: hardwood.bumpMap,
      bumpScale: 0.03,
      roughness: 0.48,
      metalness: 0.04,
    }),
    kitchenTile: new THREE.MeshStandardMaterial({
      map: kitchenTile.map,
      bumpMap: kitchenTile.bumpMap,
      bumpScale: 0.025,
      roughness: 0.36,
      metalness: 0.05,
    }),
    conservatoryTile: new THREE.MeshStandardMaterial({
      map: conservatoryTile.map,
      bumpMap: conservatoryTile.bumpMap,
      bumpScale: 0.035,
      roughness: 0.62,
      metalness: 0.03,
    }),
    studyWallpaper: new THREE.MeshStandardMaterial({
      map: studyWall.map,
      bumpMap: studyWall.bumpMap,
      bumpScale: 0.015,
      roughness: 0.78,
      metalness: 0.0,
    }),
    livingWallpaper: new THREE.MeshStandardMaterial({
      map: livingWall.map,
      bumpMap: livingWall.bumpMap,
      bumpScale: 0.015,
      roughness: 0.78,
      metalness: 0.0,
    }),
    kitchenWallpaper: new THREE.MeshStandardMaterial({
      map: kitchenWall.map,
      bumpMap: kitchenWall.bumpMap,
      bumpScale: 0.015,
      roughness: 0.72,
      metalness: 0.0,
    }),
    playroomWallpaper: new THREE.MeshStandardMaterial({
      map: playroomWall.map,
      bumpMap: playroomWall.bumpMap,
      bumpScale: 0.015,
      roughness: 0.76,
      metalness: 0.0,
    }),
    conservatoryWall: new THREE.MeshStandardMaterial({
      map: conservatoryWall.map,
      bumpMap: conservatoryWall.bumpMap,
      bumpScale: 0.02,
      roughness: 0.7,
      metalness: 0.0,
    }),
    ceilingPlaster: new THREE.MeshStandardMaterial({
      color: 0xfbf6ea,
      roughness: 0.85,
      metalness: 0.0,
    }),
    trimWood: new THREE.MeshStandardMaterial({
      color: 0xf5ecd8,
      roughness: 0.46,
      metalness: 0.02,
    }),
    oakFurniture: new THREE.MeshStandardMaterial({
      color: 0xb5743f,
      bumpMap: hardwood.bumpMap,
      bumpScale: 0.02,
      roughness: 0.48,
      metalness: 0.05,
    }),
    walnutFurniture: new THREE.MeshStandardMaterial({
      color: 0x6f4328,
      bumpMap: hardwood.bumpMap,
      bumpScale: 0.02,
      roughness: 0.44,
      metalness: 0.06,
    }),
    brickHearth: new THREE.MeshStandardMaterial({
      map: brick.map,
      bumpMap: brick.bumpMap,
      bumpScale: 0.05,
      roughness: 0.82,
      metalness: 0.02,
    }),
    wovenRug: new THREE.MeshStandardMaterial({
      map: rug.map,
      bumpMap: rug.bumpMap,
      bumpScale: 0.035,
      roughness: 0.9,
      metalness: 0.0,
    }),
    brassVent: new THREE.MeshStandardMaterial({
      map: brass.map,
      bumpMap: brass.bumpMap,
      bumpScale: 0.04,
      roughness: 0.34,
      metalness: 0.72,
    }),
    copperMetal: new THREE.MeshStandardMaterial({
      color: 0xd9804a,
      roughness: 0.28,
      metalness: 0.82,
    }),
    fabricArmchair: new THREE.MeshStandardMaterial({
      color: 0x3b7a68,
      roughness: 0.88,
      metalness: 0.0,
    }),
    fabricSofa: new THREE.MeshStandardMaterial({
      color: 0xc96444,
      roughness: 0.86,
      metalness: 0.0,
    }),
    sheerCurtain: new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      roughness: 0.9,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    terracottaPot: new THREE.MeshStandardMaterial({
      color: 0xc86a42,
      roughness: 0.74,
      metalness: 0.02,
    }),
    glassSkylight: new THREE.MeshPhysicalMaterial({
      color: 0xdbf0ff,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.34,
    }),
  };
}
