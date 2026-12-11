import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RoomSpec, WorldLayout } from '../sim/types.ts';
import type { ProceduralMaterialSet } from './textures.ts';
import type { LightingRig } from '../render/lightingPresets.ts';
import { createPottedLeafPlant } from './foliage.ts';
import { getToasterPopFraction } from '../sim/collision.ts';
import type { OccluderKind, OccluderRegistration } from '../render/occlusion.ts';

interface AnimatedFan {
  blades: THREE.Group;
  speed: number;
}

interface AnimatedToaster {
  toastGroup: THREE.Group;
  hazardIndex: number;
  baseY: number;
}

export class SunlitHouseDiorama {
  public readonly group = new THREE.Group();
  /** House surfaces the camera system fades, cuts away, or keeps the chase camera behind. */
  public readonly occluders: OccluderRegistration[] = [];
  /** Every box made by addBox; untagged ones are merged per material after building. */
  private readonly staticBoxes: THREE.Mesh[] = [];
  private readonly occluderMeshes = new Set<THREE.Mesh>();
  private readonly fans: AnimatedFan[] = [];
  private readonly toasters: AnimatedToaster[] = [];
  private readonly curtains: THREE.Mesh[] = [];
  private readonly deskFanBlades: THREE.Group[] = [];
  private readonly emberMeshes: THREE.Mesh[] = [];
  private readonly clouds: { mesh: THREE.Group; baseX: number; speed: number }[] = [];

  constructor(
    private readonly layout: WorldLayout,
    private readonly mats: ProceduralMaterialSet,
    private readonly lightingRig: LightingRig
  ) {
    this.buildAllRoomShells();
    this.buildStudyFurnishings();
    this.buildLivingRoomFurnishings();
    this.buildKitchenFurnishings();
    this.buildPlayroomFurnishings();
    this.buildConservatoryAndBalcony();
    this.buildExteriorClouds();
    this.mergeStaticBoxes();
  }

  /**
   * Merges static, non-occluder boxes that share a material and shadow flags into one mesh
   * each (audit C5: ~420 house meshes, most of them single boxes). Occluders stay separate
   * so the camera system can fade them one at a time.
   */
  private mergeStaticBoxes(): void {
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const mesh of this.staticBoxes) {
      if (this.occluderMeshes.has(mesh) || mesh.parent !== this.group) continue;
      const mat = mesh.material as THREE.Material;
      const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}|${mesh.userData.noAO ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      list.push(mesh);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const geoms: THREE.BufferGeometry[] = [];
      for (const mesh of list) {
        mesh.updateMatrix();
        geoms.push(mesh.geometry.clone().applyMatrix4(mesh.matrix));
      }
      const merged = mergeGeometries(geoms, false);
      for (const g of geoms) g.dispose();
      if (!merged) continue;
      const first = list[0];
      const mergedMesh = new THREE.Mesh(merged, first.material);
      mergedMesh.castShadow = first.castShadow;
      mergedMesh.receiveShadow = first.receiveShadow;
      if (first.userData.noAO) mergedMesh.userData.noAO = true;
      for (const mesh of list) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
      }
      this.group.add(mergedMesh);
    }
    this.staticBoxes.length = 0;
  }

  /**
   * Adds a static box. NOTE: untagged boxes are merged per material at the end of the
   * constructor (mergeStaticBoxes), so anything you keep a reference to and animate later must
   * be built with `new THREE.Mesh` instead (or tagged as an occluder).
   */
  private addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.group.add(mesh);
    this.staticBoxes.push(mesh);
    return mesh;
  }

  private tag(mesh: THREE.Mesh, kind: OccluderKind): THREE.Mesh {
    this.occluders.push({ mesh, kind });
    this.occluderMeshes.add(mesh);
    return mesh;
  }

  private getWallMaterial(roomIndex: number): THREE.Material {
    switch (roomIndex) {
      case 0:
        return this.mats.studyWallpaper;
      case 1:
        return this.mats.livingWallpaper;
      case 2:
        return this.mats.kitchenWallpaper;
      case 3:
        return this.mats.playroomWallpaper;
      default:
        return this.mats.conservatoryWall;
    }
  }

  private getFloorMaterial(roomIndex: number): THREE.Material {
    if (roomIndex === 2) return this.mats.kitchenTile;
    if (roomIndex === 4) return this.mats.conservatoryTile;
    return this.mats.hardwoodFloor;
  }

  private buildAllRoomShells(): void {
    for (let i = 0; i < this.layout.rooms.length; i++) {
      const r = this.layout.rooms[i];
      const w = r.maxX - r.minX;
      const h = r.ceilingY - r.floorY;
      const depth = r.halfDepthZ * 2;
      const cx = (r.minX + r.maxX) * 0.5;
      const cy = r.floorY + h * 0.5;
      const wallMat = this.getWallMaterial(i);

      // Thick diorama floor slab
      this.tag(this.addBox(w + 0.2, 0.5, depth + 0.6, cx, r.floorY - 0.25, 0, this.getFloorMaterial(i), false, true), 'floor');

      // Architectural ceiling (Conservatory uses glass skylight beams instead of solid plaster)
      if (i < 4) {
        this.tag(this.addBox(w + 0.2, 0.4, depth + 0.4, cx, r.ceilingY + 0.2, 0, this.mats.ceilingPlaster, false, true), 'ceiling');
        // Crown molding along back wall
        this.tag(this.addBox(w, 0.28, 0.25, cx, r.ceilingY - 0.14, -r.halfDepthZ + 0.14, this.mats.trimWood, false, true), 'ceiling');
      }

      // Baseboard trim along back wall
      this.addBox(w, 0.36, 0.2, cx, r.floorY + 0.18, -r.halfDepthZ + 0.12, this.mats.trimWood, false, true);

      // Back wall (-Z) with 2 tall sunlit window cutouts!
      this.buildBackWallWithWindows(r, wallMat);

      // Front wall (+Z) so the chase camera stays indoors; cut away in dollhouse views.
      this.buildFrontWallWithWindows(r, wallMat);

      // Leftmost exterior west wall (Room 0 only)
      if (i === 0) {
        this.tag(this.addBox(0.5, h + 0.5, depth + 0.6, r.minX - 0.25, cy, 0, wallMat, true, true), 'divider');
        this.tag(this.addBox(0.3, 0.36, depth, r.minX + 0.1, r.floorY + 0.18, 0, this.mats.trimWood, false, true), 'divider');
      }

      // Dividing wall with framed Open Arch Doorway to next room
      if (r.exitDoorway) {
        this.buildDividingWallWithDoorway(r, wallMat);
      }
    }
  }

  private buildBackWallWithWindows(r: RoomSpec, wallMat: THREE.Material): void {
    const w = r.maxX - r.minX;
    const h = r.ceilingY - r.floorY;
    const zBack = -r.halfDepthZ - 0.22;
    const winW = 4.2;
    const winBottom = r.floorY + 2.3;
    const winTop = Math.min(r.ceilingY - 1.2, r.floorY + 6.4);
    const winH = winTop - winBottom;

    // Two window centers along the room's back wall
    const w1 = r.minX + w * 0.31;
    const w2 = r.minX + w * 0.72;
    const segments: [number, number][] = [
      [r.minX, w1 - winW * 0.5],
      [w1 + winW * 0.5, w2 - winW * 0.5],
      [w2 + winW * 0.5, r.maxX],
    ];

    // Full-height piers between windows
    for (const [x0, x1] of segments) {
      if (x1 - x0 > 0.2) {
        this.tag(this.addBox(x1 - x0, h, 0.44, (x0 + x1) * 0.5, r.floorY + h * 0.5, zBack, wallMat, true, true), 'back');
      }
    }

    // Sill wall below & header above each window + crisp window muntins + curtains + sunbeam!
    for (const wx of [w1, w2]) {
      const belowH = winBottom - r.floorY;
      this.tag(this.addBox(winW, belowH, 0.44, wx, r.floorY + belowH * 0.5, zBack, wallMat, true, true), 'back');

      const aboveH = r.ceilingY - winTop;
      if (aboveH > 0.1) {
        this.tag(this.addBox(winW, aboveH, 0.44, wx, winTop + aboveH * 0.5, zBack, wallMat, true, true), 'back');
      }

      // Crisp white window casing & muntin crossbars
      this.addBox(winW + 0.32, 0.22, 0.6, wx, winBottom, zBack + 0.08, this.mats.trimWood, true, true);
      this.addBox(winW + 0.32, 0.22, 0.58, wx, winTop, zBack + 0.06, this.mats.trimWood, true, true);
      this.addBox(0.22, winH, 0.56, wx - winW * 0.5, winBottom + winH * 0.5, zBack + 0.06, this.mats.trimWood, true, true);
      this.addBox(0.22, winH, 0.56, wx + winW * 0.5, winBottom + winH * 0.5, zBack + 0.06, this.mats.trimWood, true, true);
      // Inner muntins
      this.addBox(0.11, winH, 0.18, wx, winBottom + winH * 0.5, zBack + 0.02, this.mats.trimWood, false, true);
      this.addBox(winW, 0.11, 0.18, wx, winBottom + winH * 0.52, zBack + 0.02, this.mats.trimWood, false, true);

      // Soft translucent sheer curtain panels flanking window
      for (const side of [-1, 1]) {
        const curtain = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, winH + 0.5, 4, 6),
          this.mats.sheerCurtain
        );
        curtain.position.set(wx + side * (winW * 0.5 - 0.3), winBottom + winH * 0.5 - 0.1, zBack + 0.34);
        curtain.userData.noAO = true;
        this.group.add(curtain);
        this.curtains.push(curtain);
      }

      // Diagonal sunlit volumetric shaft slanting into the room
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfff2cc,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.lightingRig.registerSunbeam(beamMat);
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(winW * 0.86, 8.2), beamMat);
      beam.position.set(wx + 1.0, winBottom + winH * 0.28, -r.halfDepthZ + 3.0);
      beam.rotation.x = -0.62;
      beam.rotation.y = 0.22;
      beam.userData.noAO = true;
      this.group.add(beam);
    }
  }

  /**
   * Front (+Z) wall with two window openings, mirroring the back wall. It casts no shadow so
   * the sun calibrated in lightingPresets.ts still reaches the room exactly as before, and the
   * camera system cuts it away in dollhouse views (Side, Cinematic, title, victory).
   */
  private buildFrontWallWithWindows(r: RoomSpec, wallMat: THREE.Material): void {
    const w = r.maxX - r.minX;
    const h = r.ceilingY - r.floorY;
    const zFront = r.halfDepthZ + 0.22;
    const winW = 4.2;
    const winBottom = r.floorY + 2.3;
    const winTop = Math.min(r.ceilingY - 1.2, r.floorY + 6.4);
    const winH = winTop - winBottom;
    const w1 = r.minX + w * 0.3;
    const w2 = r.minX + w * 0.7;
    const segments: [number, number][] = [
      [r.minX, w1 - winW * 0.5],
      [w1 + winW * 0.5, w2 - winW * 0.5],
      [w2 + winW * 0.5, r.maxX],
    ];
    for (const [x0, x1] of segments) {
      if (x1 - x0 > 0.2) {
        this.tag(this.addBox(x1 - x0, h, 0.44, (x0 + x1) * 0.5, r.floorY + h * 0.5, zFront, wallMat, false, true), 'front');
      }
    }
    for (const wx of [w1, w2]) {
      const belowH = winBottom - r.floorY;
      this.tag(this.addBox(winW, belowH, 0.44, wx, r.floorY + belowH * 0.5, zFront, wallMat, false, true), 'front');
      const aboveH = r.ceilingY - winTop;
      if (aboveH > 0.1) {
        this.tag(this.addBox(winW, aboveH, 0.44, wx, winTop + aboveH * 0.5, zFront, wallMat, false, true), 'front');
      }
      this.tag(this.addBox(winW + 0.32, 0.22, 0.6, wx, winBottom, zFront - 0.08, this.mats.trimWood, false, true), 'front');
      this.tag(this.addBox(winW + 0.32, 0.22, 0.58, wx, winTop, zFront - 0.06, this.mats.trimWood, false, true), 'front');
      this.tag(this.addBox(0.22, winH, 0.56, wx - winW * 0.5, winBottom + winH * 0.5, zFront - 0.06, this.mats.trimWood, false, true), 'front');
      this.tag(this.addBox(0.22, winH, 0.56, wx + winW * 0.5, winBottom + winH * 0.5, zFront - 0.06, this.mats.trimWood, false, true), 'front');
      this.tag(this.addBox(0.11, winH, 0.18, wx, winBottom + winH * 0.5, zFront - 0.02, this.mats.trimWood, false, true), 'front');
      this.tag(this.addBox(winW, 0.11, 0.18, wx, winBottom + winH * 0.52, zFront - 0.02, this.mats.trimWood, false, true), 'front');
    }
    // Baseboard along the front wall
    this.tag(this.addBox(w, 0.36, 0.2, (r.minX + r.maxX) * 0.5, r.floorY + 0.18, r.halfDepthZ - 0.12, this.mats.trimWood, false, true), 'front');
  }

  private buildDividingWallWithDoorway(r: RoomSpec, wallMat: THREE.Material): void {
    const door = r.exitDoorway!;
    const nextRoom = this.layout.rooms[r.index + 1];
    const topY = Math.max(r.ceilingY, nextRoom?.ceilingY ?? r.ceilingY);
    const botY = Math.min(r.floorY, nextRoom?.floorY ?? r.floorY);
    const halfD = Math.max(r.halfDepthZ, nextRoom?.halfDepthZ ?? r.halfDepthZ);
    const x = door.x;
    const thick = 0.52;

    // Back side pier (from -halfD to door.minZ)
    const backSpan = door.minZ - -halfD;
    if (backSpan > 0.2) {
      this.tag(this.addBox(
        thick,
        topY - botY,
        backSpan,
        x,
        (topY + botY) * 0.5,
        -halfD + backSpan * 0.5,
        wallMat,
        true,
        true
      ), 'divider');
    }

    // Front side pier (from door.maxZ to +halfD)
    const frontSpan = halfD - door.maxZ;
    if (frontSpan > 0.2) {
      this.tag(this.addBox(
        thick,
        topY - botY,
        frontSpan,
        x,
        (topY + botY) * 0.5,
        door.maxZ + frontSpan * 0.5,
        wallMat,
        true,
        true
      ), 'divider');
    }

    // Header wall above doorway
    const headerH = topY - door.maxY;
    if (headerH > 0.15) {
      this.tag(this.addBox(
        thick,
        headerH,
        door.maxZ - door.minZ,
        x,
        door.maxY + headerH * 0.5,
        (door.minZ + door.maxZ) * 0.5,
        wallMat,
        true,
        true
      ), 'divider');
    }

    // Lower threshold wall below elevated doorways (e.g. Playroom -> Conservatory!)
    const thresholdH = door.minY - botY;
    if (thresholdH > 0.15) {
      this.tag(this.addBox(
        thick,
        thresholdH,
        door.maxZ - door.minZ,
        x,
        botY + thresholdH * 0.5,
        (door.minZ + door.maxZ) * 0.5,
        wallMat,
        true,
        true
      ), 'divider');
    }

    // Crisp white doorway architrave trim framing the opening clearly!
    const doorH = door.maxY - door.minY;
    const doorW = door.maxZ - door.minZ;
    const doorCz = (door.minZ + door.maxZ) * 0.5;
    this.tag(this.addBox(thick + 0.18, doorH + 0.25, 0.28, x, door.minY + doorH * 0.5, door.minZ, this.mats.trimWood), 'divider');
    this.tag(this.addBox(thick + 0.18, doorH + 0.25, 0.28, x, door.minY + doorH * 0.5, door.maxZ, this.mats.trimWood), 'divider');
    this.tag(this.addBox(thick + 0.22, 0.32, doorW + 0.52, x, door.maxY + 0.1, doorCz, this.mats.trimWood), 'divider');
    this.tag(this.addBox(thick + 0.2, 0.22, doorW + 0.4, x, door.minY, doorCz, this.mats.trimWood), 'divider');
  }

  private addLamp(x: number, y: number, z: number, shadeColor: number, glowColor: number): void {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.26, 0.12, 10),
      this.mats.brassVent
    );
    base.position.set(x, y + 0.06, z);
    base.castShadow = true;
    this.group.add(base);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, 0.65, 8),
      this.mats.brassVent
    );
    stem.position.set(x, y + 0.4, z);
    this.group.add(stem);

    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.42, 0.36, 12, 1, true),
      new THREE.MeshStandardMaterial({
        color: shadeColor,
        roughness: 0.5,
        side: THREE.DoubleSide,
      })
    );
    shade.position.set(x, y + 0.82, z);
    shade.castShadow = true;
    this.group.add(shade);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff7dd,
      emissive: new THREE.Color(glowColor),
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    this.lightingRig.registerEmissive(bulbMat, 1.35, 'lamp');
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), bulbMat);
    bulb.position.set(x, y + 0.72, z);
    this.group.add(bulb);
  }

  private addFramedPainting(x: number, y: number, z: number, w: number, h: number, artColor: number): void {
    this.addBox(w + 0.26, h + 0.26, 0.14, x, y, z, this.mats.walnutFurniture, false, true);
    this.addBox(w, h, 0.08, x, y, z + 0.06, new THREE.MeshStandardMaterial({ color: artColor, roughness: 0.7 }), false, true);
    // Little horizon accent strip inside painting
    this.addBox(
      w * 0.86,
      h * 0.32,
      0.04,
      x,
      y - h * 0.2,
      z + 0.1,
      new THREE.MeshStandardMaterial({ color: 0x6ea675, roughness: 0.8 }),
      false,
      true
    );
  }

  private buildStudyFurnishings(): void {
    // Oak writing desk (matches solid study_desk: x 1..6.5, y 0..2.2, z -3.2..2.8)
    this.addBox(5.5, 0.24, 6.0, 3.75, 2.08, -0.2, this.mats.oakFurniture);
    for (const [lx, lz] of [
      [1.35, -2.8],
      [6.15, -2.8],
      [1.35, 2.4],
      [6.15, 2.4],
    ]) {
      this.addBox(0.32, 2.0, 0.32, lx, 1.0, lz, this.mats.walnutFurniture);
    }
    // Desk blotter & glowing emerald banker's lamp
    this.addBox(2.4, 0.04, 1.8, 3.8, 2.22, 0.1, this.mats.fabricArmchair, false, true);
    this.addLamp(2.3, 2.2, -1.9, 0x2a8059, 0xffd27a);

    // Hardcover book stack (study_bookstack: x 14..16.4, y 0..2.5, z -2.6..-0.2)
    const bookColors = [0xc24c42, 0x3b6ea5, 0x4b8a62, 0xd49b3b, 0x7b528c];
    for (let b = 0; b < 5; b++) {
      const mat = new THREE.MeshStandardMaterial({ color: bookColors[b], roughness: 0.65 });
      const rot = (b % 2 === 0 ? 1 : -1) * 0.06 * b;
      const mesh = this.addBox(2.2 - b * 0.08, 0.46, 2.1 - b * 0.06, 15.2, 0.25 + b * 0.49, -1.4, mat);
      mesh.rotation.y = rot;
    }

    // Bookshelf credenza (study_sideboard: x 18.2..23.6, y 0..2.6, z 2.8..5.8)
    this.addBox(5.4, 2.6, 3.0, 20.9, 1.3, 4.3, this.mats.walnutFurniture);
    this.addBox(5.6, 0.18, 3.16, 20.9, 2.62, 4.3, this.mats.oakFurniture);

    // Potted leaf-card plant in back corner + wall art
    const plant = createPottedLeafPlant({ potMaterial: this.mats.terracottaPot, scale: 1.35, seed: 11 });
    plant.position.set(13.2, 0, -5.2);
    this.group.add(plant);

    this.addFramedPainting(13.2, 5.2, -6.42, 2.8, 2.1, 0x9fd0eb);
  }

  private buildLivingRoomFurnishings(): void {
    // Cozy geometric woven rug
    this.addBox(12.5, 0.05, 8.2, 39.2, 0.03, 0.5, this.mats.wovenRug, false, true);

    // Plush Armchair (living_armchair: x 30..34, y 0..2.5, z -4.2..-0.6)
    this.addBox(3.8, 1.15, 3.4, 32.0, 0.58, -2.4, this.mats.fabricArmchair);
    this.addBox(3.8, 1.35, 0.9, 32.0, 1.82, -3.65, this.mats.fabricArmchair);
    this.addBox(0.7, 0.9, 3.4, 30.35, 1.45, -2.4, this.mats.fabricArmchair);
    this.addBox(0.7, 0.9, 3.4, 33.65, 1.45, -2.4, this.mats.fabricArmchair);

    // Coffee table (living_coffee_table: x 36.2..41.4, y 0..1.5, z -1.6..2.4)
    this.addBox(5.2, 0.22, 4.0, 38.8, 1.39, 0.4, this.mats.oakFurniture);
    for (const [lx, lz] of [
      [36.6, -1.2],
      [41.0, -1.2],
      [36.6, 2.0],
      [41.0, 2.0],
    ]) {
      this.addBox(0.26, 1.3, 0.26, lx, 0.65, lz, this.mats.walnutFurniture);
    }

    // Brick Fireplace Hearth + Chimney + Glowing HDR Embers (living_hearth: x 42.5..48.2, z -6.8..-4.4)
    this.addBox(5.7, 2.8, 2.3, 45.35, 1.4, -5.6, this.mats.brickHearth);
    this.addBox(6.1, 0.26, 2.6, 45.35, 2.9, -5.6, this.mats.walnutFurniture); // Mantlepiece
    this.addBox(3.2, 5.8, 1.7, 45.35, 5.9, -5.9, this.mats.brickHearth); // Chimney breast

    // Glowing fire logs & emissive embers (bloom warmly!)
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xffa042,
      emissive: new THREE.Color(0xff6b1a),
      emissiveIntensity: 2.2,
      roughness: 0.4,
    });
    this.lightingRig.registerEmissive(emberMat, 2.1, 'ember');
    for (let e = 0; e < 5; e++) {
      const ember = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + (e % 2) * 0.14, 0), emberMat);
      ember.position.set(44.4 + e * 0.48, 0.42 + (e % 2) * 0.18, -4.25);
      this.group.add(ember);
      this.emberMeshes.push(ember);
    }

    // Reading Sofa (living_sofa: x 44..50.8, y 0..2.4, z 2.4..5.8)
    this.addBox(6.8, 1.1, 3.2, 47.4, 0.55, 4.1, this.mats.fabricSofa);
    this.addBox(6.8, 1.3, 0.85, 47.4, 1.75, 5.3, this.mats.fabricSofa);
    this.addBox(0.75, 0.95, 3.2, 44.38, 1.42, 4.1, this.mats.fabricSofa);
    this.addBox(0.75, 0.95, 3.2, 50.42, 1.42, 4.1, this.mats.fabricSofa);

    // Spinning 4-blade Wooden Ceiling Fan (matches hazard_fan_living at x=39, y=7.9, z=0)
    this.addCeilingFan(39.0, 9.0, 0, 2.45, 3.1);

    // Twin potted leaf-card plants
    const plant1 = createPottedLeafPlant({ potMaterial: this.mats.terracottaPot, scale: 1.5, seed: 23 });
    plant1.position.set(28.4, 0, -5.4);
    this.group.add(plant1);

    const plant2 = createPottedLeafPlant({ potMaterial: this.mats.terracottaPot, scale: 1.25, seed: 37 });
    plant2.position.set(51.6, 0, -5.2);
    this.group.add(plant2);
  }

  private addCeilingFan(x: number, ceilingY: number, z: number, radius: number, speed: number): void {
    const downrod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8),
      this.mats.brassVent
    );
    downrod.position.set(x, ceilingY - 0.55, z);
    this.group.add(downrod);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.42, 0.34, 12),
      this.mats.brassVent
    );
    hub.position.set(x, ceilingY - 1.1, z);
    hub.castShadow = true;
    this.group.add(hub);

    const blades = new THREE.Group();
    blades.position.set(x, ceilingY - 1.1, z);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(radius, 0.08, 0.52),
        this.mats.walnutFurniture
      );
      const angle = (i * Math.PI) / 2;
      blade.position.set(Math.cos(angle) * (radius * 0.52), 0, Math.sin(angle) * (radius * 0.52));
      blade.rotation.y = -angle;
      blade.rotation.x = 0.14;
      blade.castShadow = true;
      blades.add(blade);
    }
    this.group.add(blades);
    this.fans.push({ blades, speed });
  }

  private buildKitchenFurnishings(): void {
    // Butcher Block Island (kitchen_island: x 60..69.5, y 0..2.4, z -2.4..2.2)
    this.addBox(9.3, 2.1, 4.4, 64.75, 1.05, -0.1, this.mats.trimWood);
    this.addBox(9.6, 0.32, 4.7, 64.75, 2.24, -0.1, this.mats.oakFurniture);

    // Gleaming Copper Kettle on Island (steam_kettle origin x=62.2, y=2.45, z=-0.3)
    const kettleBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 14, 10),
      this.mats.copperMetal
    );
    kettleBody.scale.set(1.05, 0.84, 1.05);
    kettleBody.position.set(62.2, 2.82, -0.3);
    kettleBody.castShadow = true;
    this.group.add(kettleBody);

    const spout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.14, 0.55, 8),
      this.mats.copperMetal
    );
    spout.position.set(62.66, 3.05, -0.3);
    spout.rotation.z = -0.7;
    this.group.add(spout);

    // Classic Glider Chrome Pop-Up Toaster! (hazard_toaster_kitchen at x=67.2, y=2.55, z=0.3)
    const toasterMat = new THREE.MeshStandardMaterial({
      color: 0xd9e1e8,
      roughness: 0.22,
      metalness: 0.85,
    });
    this.addBox(1.3, 0.85, 0.92, 67.2, 2.82, 0.3, toasterMat);
    // Dark toast slots
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x201d1b, roughness: 0.9 });
    this.addBox(0.95, 0.05, 0.16, 67.2, 3.26, 0.15, slotMat, false, false);
    this.addBox(0.95, 0.05, 0.16, 67.2, 3.26, 0.45, slotMat, false, false);

    // Animated golden toast slices!
    const toastGroup = new THREE.Group();
    const crustMat = new THREE.MeshStandardMaterial({ color: 0x9e5c2b, roughness: 0.85 });
    const crumbMat = new THREE.MeshStandardMaterial({ color: 0xe6b56c, roughness: 0.9 });
    for (const tz of [-0.15, 0.15]) {
      const slice = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.1), crustMat);
      slice.position.set(0, 0, tz);
      slice.castShadow = true;
      toastGroup.add(slice);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.58, 0.12), crumbMat);
      inner.position.set(0, -0.02, tz);
      toastGroup.add(inner);
    }
    toastGroup.position.set(67.2, 2.9, 0.3);
    this.group.add(toastGroup);
    const toasterIdx = this.layout.hazards.findIndex((h) => h.id === 'hazard_toaster_kitchen');
    if (toasterIdx >= 0) {
      this.toasters.push({ toastGroup, hazardIndex: toasterIdx, baseY: 2.9 });
    }

    // Back Kitchen Counter (kitchen_counter_back: x 56..77.5, y 0..2.5, z -6.4..-4.3)
    this.addBox(21.5, 2.3, 2.0, 66.75, 1.15, -5.35, this.mats.trimWood);
    this.addBox(21.6, 0.22, 2.15, 66.75, 2.4, -5.35, this.mats.oakFurniture);

    // Breakfast table (kitchen_table: x 72.5..77.6, y 0..2.2, z 1.8..5.4)
    this.addBox(5.1, 0.24, 3.6, 75.05, 2.08, 3.6, this.mats.oakFurniture);
    this.addBox(0.5, 2.0, 0.5, 75.05, 1.0, 3.6, this.mats.trimWood);

    // Hanging copper cookware rack above the back counter (kitchen_pan_rack). Moved out of
    // the kettle-steam column in Sprint 6 so the plane never flies through it (audit B17).
    this.addBox(5.2, 0.12, 0.12, 63.15, 7.6, -3.5, this.mats.walnutFurniture);
    for (let p = 0; p < 3; p++) {
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 12), this.mats.copperMetal);
      pan.rotation.x = Math.PI / 2;
      pan.position.set(61.6 + p * 1.55, 7.1, -3.5);
      pan.castShadow = true;
      this.group.add(pan);
    }
  }

  private buildPlayroomFurnishings(): void {
    // Colorful Wooden Block Castle (playroom_blocks: x 84.5..88.2, y 0..3.1, z -4.4..-1.4)
    const blockPalette = [0xe05d4f, 0xf2ba49, 0x4b94d9, 0x52ad78];
    this.addBox(3.6, 1.2, 2.8, 86.35, 0.6, -2.9, new THREE.MeshStandardMaterial({ color: blockPalette[0], roughness: 0.55 }));
    this.addBox(2.6, 1.1, 2.2, 86.35, 1.75, -2.9, new THREE.MeshStandardMaterial({ color: blockPalette[1], roughness: 0.55 }));
    this.addBox(1.5, 0.85, 1.5, 86.35, 2.68, -2.9, new THREE.MeshStandardMaterial({ color: blockPalette[2], roughness: 0.55 }));

    // Bouncy Toy Drum! (playroom_drum: x 90..94.2, y 0..2.0, z -1.8..2.2)
    const drumShell = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.05, 1.85, 20),
      new THREE.MeshStandardMaterial({ color: 0xd94646, roughness: 0.45 })
    );
    drumShell.position.set(92.1, 0.92, 0.2);
    drumShell.castShadow = true;
    drumShell.receiveShadow = true;
    this.group.add(drumShell);

    const drumRim = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.14, 10, 24),
      this.mats.brassVent
    );
    drumRim.rotation.x = Math.PI / 2;
    drumRim.position.set(92.1, 1.9, 0.2);
    this.group.add(drumRim);

    const drumHead = new THREE.Mesh(
      new THREE.CylinderGeometry(1.96, 1.96, 0.12, 20),
      new THREE.MeshStandardMaterial({ color: 0xfbf4df, roughness: 0.6 })
    );
    drumHead.position.set(92.1, 1.94, 0.2);
    drumHead.receiveShadow = true;
    this.group.add(drumHead);

    // Desk Fan pushing tailwind (desk_fan_playroom origin x=84.0, y=3.5, z=2.4)
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 3.2, 10),
      this.mats.brassVent
    );
    pedestal.position.set(83.6, 1.6, 2.4);
    pedestal.castShadow = true;
    this.group.add(pedestal);

    const cage = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.08, 8, 18),
      this.mats.brassVent
    );
    cage.rotation.y = Math.PI / 2;
    cage.position.set(84.0, 3.5, 2.4);
    this.group.add(cage);

    const dBlades = new THREE.Group();
    dBlades.position.set(83.95, 3.5, 2.4);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 0.22), this.mats.copperMetal);
      b.rotation.x = (i * Math.PI) / 2;
      b.position.y = Math.cos((i * Math.PI) / 2) * 0.28;
      b.position.z = Math.sin((i * Math.PI) / 2) * 0.28;
      dBlades.add(b);
    }
    this.group.add(dBlades);
    this.deskFanBlades.push(dBlades);

    // Loft Landing Platform (playroom_loft_step: x 99.5..105.8, y 0..2.4, z -6.6..6.6)
    this.addBox(6.3, 2.4, 13.2, 102.65, 1.2, 0, this.mats.hardwoodFloor);
    // Decorative wooden stair steps leading up on the back side
    for (let s = 0; s < 5; s++) {
      this.addBox(0.9, 0.48 * (s + 1), 3.6, 95.4 + s * 0.85, 0.24 * (s + 1), -4.6, this.mats.oakFurniture);
    }

    // Playroom ceiling fan (hazard_fan_playroom at x=91.5, y=9.6, z=0)
    this.addCeilingFan(91.5, 10.6, 0, 2.15, -3.5);

    // Warm hanging paper lanterns
    for (const [lx, ly, lz, col] of [
      [85.5, 8.6, 2.6, 0xffcc66],
      [99.0, 8.8, -4.6, 0xff9f68], // moved out of the stairwell updraft (audit B17)
    ]) {
      const lanternMat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: new THREE.Color(col),
        emissiveIntensity: 1.25,
        roughness: 0.7,
      });
      this.lightingRig.registerEmissive(lanternMat, 1.2, 'lamp');
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), lanternMat);
      lantern.position.set(lx, ly, lz);
      this.group.add(lantern);
    }
  }

  private buildConservatoryAndBalcony(): void {
    const r = this.layout.rooms[4];
    const w = r.maxX - r.minX;
    const cx = (r.minX + r.maxX) * 0.5;

    // Arched Glass Conservatory Roof Ribs + Skylight Glass!
    const roofGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, r.halfDepthZ * 2),
      this.mats.glassSkylight
    );
    roofGlass.rotation.x = Math.PI / 2;
    roofGlass.position.set(cx, r.ceilingY, 0);
    roofGlass.userData.noAO = true;
    this.group.add(roofGlass);
    this.tag(roofGlass, 'ceiling');

    for (let rx = r.minX + 2; rx <= r.maxX - 1; rx += 5.2) {
      this.tag(this.addBox(0.28, 0.34, r.halfDepthZ * 2 + 0.2, rx, r.ceilingY - 0.12, 0, this.mats.trimWood), 'ceiling');
    }

    // Potting Benches (conservatory_table_l & conservatory_table_r)
    this.addBox(6.5, 2.2, 3.0, 114.25, 3.5, -4.3, this.mats.oakFurniture);
    this.addBox(7.0, 2.1, 3.0, 120.0, 3.45, 4.3, this.mats.oakFurniture);

    // Warm Flickering Lantern Candle on Potting Bench (hazard_candle_conservatory at x=114.2, y=4.8, z=-3.9)
    const candleWax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.75, 10),
      new THREE.MeshStandardMaterial({ color: 0xfff5dc, roughness: 0.65 })
    );
    candleWax.position.set(114.2, 4.98, -3.9);
    this.group.add(candleWax);

    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xffe680,
      emissive: new THREE.Color(0xff9b26),
      emissiveIntensity: 2.5,
      roughness: 0.2,
    });
    this.lightingRig.registerEmissive(flameMat, 2.4, 'ember');
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 8), flameMat);
    flame.position.set(114.2, 5.56, -3.9);
    this.group.add(flame);
    this.emberMeshes.push(flame);

    // Lush Conservatory Potted Cupped-Leaf Plants!
    const plantPlacements: [number, number, number, number, number][] = [
      [109.2, 2.4, -5.0, 1.5, 41],
      [112.4, 4.6, -4.4, 1.05, 53],
      [118.4, 4.5, 4.3, 1.1, 67],
      [122.4, 4.5, 4.2, 1.0, 79],
      [128.0, 2.4, -5.0, 1.65, 91],
      [128.0, 2.4, 5.0, 1.55, 103],
    ];
    for (const [px, py, pz, sc, sd] of plantPlacements) {
      const p = createPottedLeafPlant({ potMaterial: this.mats.terracottaPot, scale: sc, seed: sd });
      p.position.set(px, py, pz);
      this.group.add(p);
    }

    // Grand Golden Sunlit Attic Balcony Victory Arch (at x=133.4, y=4.2..11.4, z=-3.2..3.2)
    const archMat = new THREE.MeshStandardMaterial({
      color: 0xf4c454,
      emissive: new THREE.Color(0xffb838),
      emissiveIntensity: 1.25,
      roughness: 0.3,
      metalness: 0.55,
    });
    this.lightingRig.registerEmissive(archMat, 1.25, 'pickup');

    // Stone balcony balustrade extending past x=134 into the open sky
    this.addBox(4.8, 0.45, 12.6, 136.0, 2.2, 0, this.mats.conservatoryTile, false, true);
    this.addBox(0.32, 1.4, 12.6, 138.2, 3.1, 0, this.mats.trimWood, true, true);

    // Conservatory end wall: glass panes around the arch opening (matches the sim's east wall,
    // where only the arch lets the plane out).
    const arch = this.layout.victoryArch;
    const endX = r.maxX + 0.1;
    const paneTop = r.ceilingY;
    const sideD = r.halfDepthZ - arch.maxZ;
    for (const sz of [-1, 1]) {
      const pane = this.addBox(0.12, paneTop - r.floorY, sideD, endX, (paneTop + r.floorY) * 0.5, sz * (arch.maxZ + sideD * 0.5), this.mats.glassSkylight, false, false);
      pane.userData.noAO = true;
      this.tag(pane, 'divider');
      this.tag(this.addBox(0.3, paneTop - r.floorY, 0.3, endX, (paneTop + r.floorY) * 0.5, sz * r.halfDepthZ, this.mats.trimWood, true, true), 'divider');
    }
    const sillH = arch.minY - r.floorY;
    if (sillH > 0.1) {
      this.tag(this.addBox(0.4, sillH, arch.maxZ - arch.minZ, endX, r.floorY + sillH * 0.5, 0, this.mats.trimWood, true, true), 'divider');
    }
    const lintelH = paneTop - arch.maxY;
    if (lintelH > 0.1) {
      const lintel = this.addBox(0.12, lintelH, arch.maxZ - arch.minZ, endX, arch.maxY + lintelH * 0.5, 0, this.mats.glassSkylight, false, false);
      lintel.userData.noAO = true;
      this.tag(lintel, 'divider');
    }

    // Golden Arch Pillars & Top Arc
    this.addBox(0.55, 7.2, 0.55, 133.4, 7.6, -3.2, archMat);
    this.addBox(0.55, 7.2, 0.55, 133.4, 7.6, 3.2, archMat);
    const archTop = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.34, 12, 28, Math.PI), archMat);
    archTop.rotation.y = Math.PI / 2;
    archTop.position.set(133.4, 8.2, 0);
    this.group.add(archTop);
  }

  /**
   * Smooth puffy exterior clouds outside windows & beyond the balcony
   * (honoring art-pipeline's cloud lesson: smooth puffs > faceted clouds).
   */
  private buildExteriorClouds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });

    for (let i = 0; i < 16; i++) {
      const cGroup = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const rad = 2.2 + ((i + p * 2) % 3) * 0.95;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(rad, 14, 10), cloudMat);
        puff.position.set((p - 1) * 2.1, (p % 2) * 0.7, ((p * 17) % 3 - 1) * 0.9);
        puff.scale.set(1.25, 0.72, 1.0);
        puff.userData.noAO = true;
        cGroup.add(puff);
      }

      const isBalconyCloud = i >= 10;
      const baseX = isBalconyCloud ? 142 + (i - 10) * 14 : 6 + i * 15;
      const y = isBalconyCloud ? 4 + (i % 4) * 3.5 : 8 + (i % 4) * 2.6;
      const z = isBalconyCloud ? ((i % 5) - 2) * 10 : -24 - (i % 3) * 10;
      cGroup.position.set(baseX, y, z);
      this.group.add(cGroup);
      this.clouds.push({ mesh: cGroup, baseX, speed: 0.4 + (i % 4) * 0.18 });
    }
  }

  public update(elapsedSec: number, dt: number): void {
    // Spin ceiling fans
    for (const fan of this.fans) {
      fan.blades.rotation.y += fan.speed * dt;
    }

    // Spin desk fan
    for (const df of this.deskFanBlades) {
      df.rotation.x += 12.0 * dt;
    }

    // Animate pop-up toasters synchronized exactly with collision sim!
    for (const toaster of this.toasters) {
      const hz = this.layout.hazards[toaster.hazardIndex];
      const pop = getToasterPopFraction(hz, elapsedSec);
      toaster.toastGroup.position.y = toaster.baseY + pop * 3.1;
      toaster.toastGroup.rotation.z = Math.sin(pop * Math.PI) * 0.14;
    }

    // Gentle breeze flutter on sheer curtains
    for (let i = 0; i < this.curtains.length; i++) {
      this.curtains[i].rotation.y = Math.sin(elapsedSec * 1.6 + i * 0.9) * 0.11;
    }

    // Warm fireplace ember & candle flame flicker
    for (let i = 0; i < this.emberMeshes.length; i++) {
      const flicker = 0.92 + Math.sin(elapsedSec * 9.5 + i * 2.1) * 0.12;
      this.emberMeshes[i].scale.setScalar(flicker);
    }

    // Lazy sky clouds drift
    for (const c of this.clouds) {
      c.mesh.position.x = c.baseX + Math.sin(elapsedSec * 0.08 * c.speed) * 4.5;
    }
  }
}
