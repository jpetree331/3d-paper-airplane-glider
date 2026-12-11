import type {
  AirflowVolume,
  Collectible,
  HazardVolume,
  RoomSpec,
  SolidCollider,
  Vec3,
  WorldLayout,
} from './types.ts';

/**
 * Builds the complete 5-room interconnected sunlit miniature house layout.
 * Rooms progress continuously along +X from x=0 to x=130, climbing gracefully
 * in the Playroom Loft and Conservatory to reach the Sunlit Attic Balcony Arch!
 *
 * Coordinate convention:
 * - +X: forward progression through the house
 * - +Y: up
 * - Z: room depth (-halfDepthZ = back wall with sunlit windows, +halfDepthZ = open diorama viewer side)
 */
export function createWorldLayout(): WorldLayout {
  const rooms: RoomSpec[] = [
    {
      index: 0,
      id: 'study',
      name: 'The Sunlit Study',
      subtitle: 'Ride the brass floor vents across the oak desk',
      minX: 0,
      maxX: 26,
      floorY: 0,
      ceilingY: 8.6,
      halfDepthZ: 6.5,
      spawnPos: { x: 2.6, y: 4.3, z: 0 },
      exitDoorway: { x: 26, minY: 1.0, maxY: 6.2, minZ: -2.4, maxZ: 2.4 },
      accentHex: '#e6a84c',
    },
    {
      index: 1,
      id: 'living',
      name: 'Cozy Living Room',
      subtitle: 'Catch the hearth thermal & dodge the ceiling fan',
      minX: 26,
      maxX: 54,
      floorY: 0,
      ceilingY: 9.0,
      halfDepthZ: 7.0,
      spawnPos: { x: 28.0, y: 4.0, z: 0 },
      exitDoorway: { x: 54, minY: 1.0, maxY: 6.4, minZ: -2.5, maxZ: 2.5 },
      accentHex: '#d97b4a',
    },
    {
      index: 2,
      id: 'kitchen',
      name: 'Sunbeam Kitchen',
      subtitle: 'Soar on kettle steam past the pop-up toaster',
      minX: 54,
      maxX: 80,
      floorY: 0,
      ceilingY: 8.8,
      halfDepthZ: 6.5,
      spawnPos: { x: 56.0, y: 4.2, z: 0 },
      exitDoorway: { x: 80, minY: 1.2, maxY: 6.6, minZ: -2.5, maxZ: 2.5 },
      accentHex: '#5fa886',
    },
    {
      index: 3,
      id: 'playroom',
      name: 'Playroom Loft',
      subtitle: 'Bounce on the toy drum & climb the stairwell updraft',
      minX: 80,
      maxX: 106,
      floorY: 0,
      ceilingY: 10.6,
      halfDepthZ: 6.8,
      spawnPos: { x: 82.0, y: 4.4, z: 0 },
      exitDoorway: { x: 106, minY: 3.4, maxY: 9.0, minZ: -2.6, maxZ: 2.6 },
      accentHex: '#5a94d6',
    },
    {
      index: 4,
      id: 'conservatory',
      name: 'Conservatory & Attic Balcony',
      subtitle: 'Catch the grand skylight thermal to the open sky!',
      minX: 106,
      maxX: 134,
      floorY: 2.4,
      ceilingY: 12.2,
      halfDepthZ: 7.0,
      spawnPos: { x: 108.0, y: 6.0, z: 0 },
      exitDoorway: null,
      accentHex: '#f0be4a',
    },
  ];

  const solids: SolidCollider[] = [
    // --- Room 0: Sunlit Study ---
    {
      id: 'study_desk',
      roomIndex: 0,
      kind: 'furniture',
      label: 'Oak Writing Desk',
      bounds: { minX: 1.0, minY: 0, minZ: -3.2, maxX: 6.5, maxY: 2.2, maxZ: 2.8 },
    },
    {
      id: 'study_bookstack',
      roomIndex: 0,
      kind: 'furniture',
      label: 'Hardcover Stack',
      bounds: { minX: 14.0, minY: 0, minZ: -2.6, maxX: 16.4, maxY: 2.5, maxZ: -0.2 },
    },
    {
      id: 'study_sideboard',
      roomIndex: 0,
      kind: 'furniture',
      label: 'Bookshelf Credenza',
      bounds: { minX: 18.2, minY: 0, minZ: 2.8, maxX: 23.6, maxY: 2.6, maxZ: 5.8 },
    },

    // --- Room 1: Cozy Living Room ---
    {
      id: 'living_armchair',
      roomIndex: 1,
      kind: 'furniture',
      label: 'Plush Armchair',
      bounds: { minX: 30.0, minY: 0, minZ: -4.2, maxX: 34.0, maxY: 2.5, maxZ: -0.6 },
    },
    {
      id: 'living_coffee_table',
      roomIndex: 1,
      kind: 'furniture',
      label: 'Coffee Table',
      bounds: { minX: 36.2, minY: 0, minZ: -1.6, maxX: 41.4, maxY: 1.5, maxZ: 2.4 },
    },
    {
      id: 'living_hearth',
      roomIndex: 1,
      kind: 'furniture',
      label: 'Brick Hearth',
      bounds: { minX: 42.5, minY: 0, minZ: -6.8, maxX: 48.2, maxY: 2.8, maxZ: -4.4 },
    },
    {
      id: 'living_chimney',
      roomIndex: 1,
      kind: 'furniture',
      label: 'Brick Chimney',
      bounds: { minX: 43.75, minY: 2.8, minZ: -6.75, maxX: 46.95, maxY: 8.8, maxZ: -5.05 },
    },
    {
      id: 'living_sofa',
      roomIndex: 1,
      kind: 'furniture',
      label: 'Reading Sofa',
      bounds: { minX: 44.0, minY: 0, minZ: 2.4, maxX: 50.8, maxY: 2.4, maxZ: 5.8 },
    },

    // --- Room 2: Sunbeam Kitchen ---
    {
      id: 'kitchen_island',
      roomIndex: 2,
      kind: 'furniture',
      label: 'Butcher Block Island',
      bounds: { minX: 60.0, minY: 0, minZ: -2.4, maxX: 69.5, maxY: 2.4, maxZ: 2.2 },
    },
    {
      id: 'kitchen_counter_back',
      roomIndex: 2,
      kind: 'furniture',
      label: 'Back Counter',
      bounds: { minX: 56.0, minY: 0, minZ: -6.4, maxX: 77.5, maxY: 2.5, maxZ: -4.3 },
    },
    // Table drawn as a top slab on one centre leg (houseBuilder) - collide with exactly that,
    // so the plane can fly under the tabletop (audit B16).
    {
      id: 'kitchen_table',
      roomIndex: 2,
      kind: 'furniture',
      label: 'Breakfast Table',
      bounds: { minX: 72.5, minY: 1.96, minZ: 1.8, maxX: 77.6, maxY: 2.2, maxZ: 5.4 },
    },
    {
      id: 'kitchen_table_leg',
      roomIndex: 2,
      kind: 'furniture',
      label: 'Breakfast Table',
      bounds: { minX: 74.8, minY: 0, minZ: 3.35, maxX: 75.3, maxY: 2.0, maxZ: 3.85 },
    },
    {
      id: 'kitchen_pan_rack',
      roomIndex: 2,
      kind: 'furniture',
      label: 'Copper Pan Rack',
      bounds: { minX: 60.55, minY: 6.6, minZ: -3.8, maxX: 65.75, maxY: 7.7, maxZ: -3.2 },
    },

    // --- Room 3: Playroom Loft ---
    // Block castle is three stacked blocks (houseBuilder); one box per tier (audit B16).
    {
      id: 'playroom_blocks',
      roomIndex: 3,
      kind: 'furniture',
      label: 'Wooden Block Castle',
      bounds: { minX: 84.55, minY: 0, minZ: -4.3, maxX: 88.15, maxY: 1.2, maxZ: -1.5 },
    },
    {
      id: 'playroom_blocks_mid',
      roomIndex: 3,
      kind: 'furniture',
      label: 'Wooden Block Castle',
      bounds: { minX: 85.05, minY: 1.2, minZ: -4.0, maxX: 87.65, maxY: 2.3, maxZ: -1.8 },
    },
    {
      id: 'playroom_blocks_top',
      roomIndex: 3,
      kind: 'furniture',
      label: 'Wooden Block Castle',
      bounds: { minX: 85.6, minY: 2.3, minZ: -3.65, maxX: 87.1, maxY: 3.1, maxZ: -2.15 },
    },
    {
      id: 'playroom_lantern_desk',
      roomIndex: 3,
      kind: 'furniture',
      label: 'Paper Lantern',
      bounds: { minX: 84.95, minY: 8.05, minZ: 2.05, maxX: 86.05, maxY: 9.15, maxZ: 3.15 },
    },
    {
      id: 'playroom_lantern_stairs',
      roomIndex: 3,
      kind: 'furniture',
      label: 'Paper Lantern',
      bounds: { minX: 98.45, minY: 8.25, minZ: -5.15, maxX: 99.55, maxY: 9.35, maxZ: -4.05 },
    },
    {
      id: 'playroom_drum',
      roomIndex: 3,
      kind: 'bouncy',
      label: 'Bouncy Toy Drum',
      bounds: { minX: 90.0, minY: 0, minZ: -1.8, maxX: 94.2, maxY: 2.0, maxZ: 2.2 },
    },
    {
      id: 'playroom_loft_step',
      roomIndex: 3,
      kind: 'furniture',
      label: 'Loft Landing',
      bounds: { minX: 99.5, minY: 0, minZ: -6.6, maxX: 105.8, maxY: 2.4, maxZ: 6.6 },
    },

    // --- Room 4: Conservatory & Attic Balcony ---
    {
      id: 'conservatory_table_l',
      roomIndex: 4,
      kind: 'furniture',
      label: 'Potting Bench',
      bounds: { minX: 111.0, minY: 2.4, minZ: -5.8, maxX: 117.5, maxY: 4.6, maxZ: -2.8 },
    },
    {
      id: 'conservatory_table_r',
      roomIndex: 4,
      kind: 'furniture',
      label: 'Seedling Table',
      bounds: { minX: 116.5, minY: 2.4, minZ: 2.8, maxX: 123.5, maxY: 4.5, maxZ: 5.8 },
    },
  ];

  const airflows: AirflowVolume[] = [
    // Room 0: Brass Floor Vents
    {
      id: 'vent_study_1',
      roomIndex: 0,
      kind: 'updraft',
      label: 'Brass Floor Vent',
      origin: { x: 10.5, y: 0.05, z: 0 },
      bounds: { minX: 8.4, minY: 0, minZ: -2.4, maxX: 12.6, maxY: 7.4, maxZ: 2.4 },
      force: { x: 0.4, y: 12.8, z: 0 },
      active: true,
    },
    {
      id: 'vent_study_2',
      roomIndex: 0,
      kind: 'updraft',
      label: 'Warm Radiator Draft',
      origin: { x: 20.5, y: 0.05, z: -0.6 },
      bounds: { minX: 18.4, minY: 0, minZ: -3.2, maxX: 22.8, maxY: 7.4, maxZ: 2.0 },
      force: { x: 0.6, y: 13.0, z: 0 },
      active: true,
    },

    // Room 1: Living Room Vents, Hearth Thermal & Ceiling Fan Downdraft
    {
      id: 'vent_living_1',
      roomIndex: 1,
      kind: 'updraft',
      label: 'Rug Floor Vent',
      origin: { x: 33.8, y: 0.05, z: 1.5 },
      bounds: { minX: 31.8, minY: 0, minZ: -0.8, maxX: 35.8, maxY: 7.6, maxZ: 3.8 },
      force: { x: 0.5, y: 13.2, z: 0 },
      active: true,
    },
    {
      id: 'thermal_hearth',
      roomIndex: 1,
      kind: 'thermal',
      label: 'Fireplace Thermal',
      origin: { x: 45.4, y: 0.5, z: -2.0 },
      bounds: { minX: 42.4, minY: 0, minZ: -4.4, maxX: 48.6, maxY: 8.2, maxZ: 0.6 },
      force: { x: 0.9, y: 15.2, z: 0.3 },
      active: true,
    },
    {
      id: 'fan_living_down',
      roomIndex: 1,
      kind: 'ceiling_down',
      label: 'Ceiling Fan Wash',
      origin: { x: 39.0, y: 8.2, z: 0 },
      bounds: { minX: 36.4, minY: 3.2, minZ: -2.6, maxX: 41.6, maxY: 8.0, maxZ: 2.6 },
      force: { x: 0, y: -4.2, z: 0 },
      active: true,
    },

    // Room 2: Kitchen Kettle Steam & Floor Vent
    {
      id: 'steam_kettle',
      roomIndex: 2,
      kind: 'thermal',
      label: 'Copper Kettle Steam',
      origin: { x: 62.2, y: 2.45, z: -0.3 },
      bounds: { minX: 59.8, minY: 2.2, minZ: -2.6, maxX: 64.6, maxY: 8.2, maxZ: 2.0 },
      force: { x: 0.8, y: 14.5, z: 0 },
      active: true,
    },
    {
      id: 'vent_kitchen_exit',
      roomIndex: 2,
      kind: 'updraft',
      label: 'Sunbeam Floor Vent',
      origin: { x: 74.5, y: 0.05, z: -1.0 },
      bounds: { minX: 72.3, minY: 0, minZ: -3.2, maxX: 76.7, maxY: 7.8, maxZ: 1.4 },
      force: { x: 0.8, y: 13.8, z: 0 },
      active: true,
    },

    // Room 3: Playroom Desk Fan Push + Grand Stairwell Updraft
    {
      id: 'desk_fan_playroom',
      roomIndex: 3,
      kind: 'fan_push',
      label: 'Desk Fan Tailwind',
      origin: { x: 84.0, y: 3.5, z: 2.4 },
      bounds: { minX: 84.0, minY: 2.2, minZ: 0.2, maxX: 93.0, maxY: 5.8, maxZ: 4.6 },
      force: { x: 5.2, y: 2.4, z: -0.4 },
      active: true,
    },
    {
      id: 'vent_playroom_climb',
      roomIndex: 3,
      kind: 'thermal',
      label: 'Loft Stairwell Updraft',
      origin: { x: 97.4, y: 0.05, z: 0 },
      bounds: { minX: 94.8, minY: 0, minZ: -3.0, maxX: 100.2, maxY: 9.8, maxZ: 3.0 },
      force: { x: 1.0, y: 16.5, z: 0 },
      active: true,
    },
    {
      id: 'vent_playroom_top',
      roomIndex: 3,
      kind: 'updraft',
      label: 'Landing Lift Vent',
      origin: { x: 102.8, y: 2.45, z: 0 },
      bounds: { minX: 100.8, minY: 2.4, minZ: -2.4, maxX: 104.8, maxY: 9.5, maxZ: 2.4 },
      force: { x: 0.9, y: 13.0, z: 0 },
      active: true,
    },

    // Room 4: Conservatory Skylight Thermal Column
    {
      id: 'thermal_conservatory_1',
      roomIndex: 4,
      kind: 'thermal',
      label: 'Sunlit Conservatory Thermal',
      origin: { x: 114.5, y: 2.45, z: 0.2 },
      bounds: { minX: 112.0, minY: 2.4, minZ: -2.6, maxX: 117.2, maxY: 11.2, maxZ: 3.0 },
      force: { x: 1.0, y: 15.6, z: 0 },
      active: true,
    },
    {
      id: 'thermal_conservatory_2',
      roomIndex: 4,
      kind: 'thermal',
      label: 'Balcony Launch Thermal',
      origin: { x: 124.5, y: 2.45, z: 0 },
      bounds: { minX: 121.8, minY: 2.4, minZ: -2.8, maxX: 127.4, maxY: 11.5, maxZ: 2.8 },
      force: { x: 1.8, y: 16.0, z: 0 },
      active: true,
    },
  ];

  const hazards: HazardVolume[] = [
    // Room 1: Spinning Ceiling Fan
    {
      id: 'hazard_fan_living',
      roomIndex: 1,
      kind: 'ceiling_fan',
      origin: { x: 39.0, y: 7.9, z: 0 },
      bounds: { minX: 36.4, minY: 7.4, minZ: -2.6, maxX: 41.6, maxY: 8.4, maxZ: 2.6 },
      period: 2.8,
      phase: 0,
      radius: 2.5,
    },
    // Room 2: Classic Glider Pop-Up Toaster!
    {
      id: 'hazard_toaster_kitchen',
      roomIndex: 2,
      kind: 'toaster',
      origin: { x: 67.2, y: 2.55, z: 0.3 },
      bounds: { minX: 66.3, minY: 2.5, minZ: -0.5, maxX: 68.1, maxY: 6.4, maxZ: 1.1 },
      period: 3.2,
      phase: 0.5,
    },
    // Room 3: Playroom Ceiling Mobile / Fan
    {
      id: 'hazard_fan_playroom',
      roomIndex: 3,
      kind: 'ceiling_fan',
      origin: { x: 91.5, y: 9.6, z: 0 },
      bounds: { minX: 89.2, minY: 9.1, minZ: -2.3, maxX: 93.8, maxY: 10.1, maxZ: 2.3 },
      period: 2.4,
      phase: 1.1,
      radius: 2.2,
    },
    // Room 4: Warm Flickering Lantern Candle on Potting Bench
    {
      id: 'hazard_candle_conservatory',
      roomIndex: 4,
      kind: 'candle',
      origin: { x: 114.2, y: 4.8, z: -3.9 },
      // The drawn flame: a 0.32 x 0.48 cone at y 5.56 on a 0.75 tall candle (audit B16).
      bounds: { minX: 114.0, minY: 5.32, minZ: -4.1, maxX: 114.4, maxY: 5.82, maxZ: -3.7 },
      period: 1.5,
      phase: 0,
    },
  ];

  const collectibles: Collectible[] = [
    // --- Room 0: Sunlit Study (3 Stars, 2 Wind Hoops, 1 Rubber Band) ---
    { id: 'star_0_1', roomIndex: 0, kind: 'star', pos: { x: 7.5, y: 3.9, z: 0 }, radius: 0.7, collected: false },
    { id: 'ring_0_1', roomIndex: 0, kind: 'ring', pos: { x: 10.8, y: 4.7, z: 0 }, radius: 1.25, collected: false, yaw: 0 },
    { id: 'star_0_2', roomIndex: 0, kind: 'star', pos: { x: 15.2, y: 4.4, z: -1.1 }, radius: 0.7, collected: false },
    { id: 'star_0_3', roomIndex: 0, kind: 'star', pos: { x: 18.2, y: 3.8, z: 1.1 }, radius: 0.7, collected: false },
    { id: 'band_0_1', roomIndex: 0, kind: 'rubberband', pos: { x: 20.6, y: 5.0, z: -0.6 }, radius: 0.7, collected: false },
    { id: 'ring_0_2', roomIndex: 0, kind: 'ring', pos: { x: 24.4, y: 4.0, z: 0 }, radius: 1.25, collected: false, yaw: 0 },

    // --- Room 1: Cozy Living Room (3 Stars, 2 Wind Hoops, 1 Rubber Band) ---
    { id: 'star_1_1', roomIndex: 1, kind: 'star', pos: { x: 30.5, y: 4.0, z: 0.8 }, radius: 0.7, collected: false },
    { id: 'ring_1_1', roomIndex: 1, kind: 'ring', pos: { x: 34.0, y: 4.8, z: 1.5 }, radius: 1.25, collected: false, yaw: 0 },
    { id: 'star_1_2', roomIndex: 1, kind: 'star', pos: { x: 38.8, y: 3.8, z: 0.2 }, radius: 0.7, collected: false },
    { id: 'star_1_3', roomIndex: 1, kind: 'star', pos: { x: 45.4, y: 5.6, z: -1.8 }, radius: 0.7, collected: false },
    { id: 'band_1_1', roomIndex: 1, kind: 'rubberband', pos: { x: 47.6, y: 4.7, z: 1.2 }, radius: 0.7, collected: false },
    { id: 'ring_1_2', roomIndex: 1, kind: 'ring', pos: { x: 52.0, y: 4.2, z: 0 }, radius: 1.25, collected: false, yaw: 0 },

    // --- Room 2: Sunbeam Kitchen (3 Stars, 2 Wind Hoops, 1 Rubber Band) ---
    { id: 'star_2_1', roomIndex: 2, kind: 'star', pos: { x: 58.6, y: 4.2, z: 0 }, radius: 0.7, collected: false },
    { id: 'ring_2_1', roomIndex: 2, kind: 'ring', pos: { x: 62.4, y: 5.4, z: -0.3 }, radius: 1.25, collected: false, yaw: 0 },
    { id: 'star_2_2', roomIndex: 2, kind: 'star', pos: { x: 67.2, y: 6.5, z: 0.2 }, radius: 0.7, collected: false },
    { id: 'star_2_3', roomIndex: 2, kind: 'star', pos: { x: 71.0, y: 4.2, z: -1.4 }, radius: 0.7, collected: false },
    { id: 'band_2_1', roomIndex: 2, kind: 'rubberband', pos: { x: 74.5, y: 5.2, z: -0.8 }, radius: 0.7, collected: false },
    { id: 'ring_2_2', roomIndex: 2, kind: 'ring', pos: { x: 78.2, y: 4.4, z: 0 }, radius: 1.25, collected: false, yaw: 0 },

    // --- Room 3: Playroom Loft (3 Stars, 2 Wind Hoops, 1 Rubber Band) ---
    { id: 'star_3_1', roomIndex: 3, kind: 'star', pos: { x: 85.2, y: 4.5, z: 1.8 }, radius: 0.7, collected: false },
    { id: 'ring_3_1', roomIndex: 3, kind: 'ring', pos: { x: 89.5, y: 4.6, z: 1.4 }, radius: 1.25, collected: false, yaw: 0 },
    { id: 'star_3_2', roomIndex: 3, kind: 'star', pos: { x: 92.2, y: 4.8, z: 0.2 }, radius: 0.7, collected: false },
    { id: 'star_3_3', roomIndex: 3, kind: 'star', pos: { x: 97.4, y: 6.8, z: 0 }, radius: 0.7, collected: false },
    { id: 'band_3_1', roomIndex: 3, kind: 'rubberband', pos: { x: 101.8, y: 6.4, z: -0.8 }, radius: 0.7, collected: false },
    { id: 'ring_3_2', roomIndex: 3, kind: 'ring', pos: { x: 104.5, y: 6.2, z: 0 }, radius: 1.25, collected: false, yaw: 0 },

    // --- Room 4: Conservatory & Attic Balcony (3 Stars, 2 Wind Hoops, 1 Rubber Band) ---
    { id: 'star_4_1', roomIndex: 4, kind: 'star', pos: { x: 111.0, y: 6.2, z: 0 }, radius: 0.7, collected: false },
    { id: 'ring_4_1', roomIndex: 4, kind: 'ring', pos: { x: 114.6, y: 7.4, z: 0.2 }, radius: 1.25, collected: false, yaw: 0 },
    { id: 'star_4_2', roomIndex: 4, kind: 'star', pos: { x: 119.0, y: 7.2, z: -1.4 }, radius: 0.7, collected: false },
    { id: 'star_4_3', roomIndex: 4, kind: 'star', pos: { x: 121.4, y: 7.0, z: 1.4 }, radius: 0.7, collected: false },
    { id: 'band_4_1', roomIndex: 4, kind: 'rubberband', pos: { x: 124.5, y: 8.2, z: 0 }, radius: 0.7, collected: false },
    { id: 'ring_4_2', roomIndex: 4, kind: 'ring', pos: { x: 128.5, y: 8.2, z: 0 }, radius: 1.25, collected: false, yaw: 0 },
  ];

  const victoryArch = {
    minX: 131.6,
    minY: 4.2,
    minZ: -3.2,
    maxX: 135.2,
    maxY: 11.4,
    maxZ: 3.2,
  };

  // Smooth wayfinding waypoints for the swirling wind-guide ribbon
  const guideWaypoints: Vec3[] = [
    { x: 4.5, y: 4.1, z: 0 },
    { x: 10.5, y: 4.6, z: 0 },
    { x: 16.0, y: 4.2, z: -0.6 },
    { x: 20.6, y: 4.8, z: -0.4 },
    { x: 26.0, y: 4.0, z: 0 },
    { x: 33.8, y: 4.7, z: 1.3 },
    { x: 39.2, y: 4.1, z: 0.4 },
    { x: 45.4, y: 5.5, z: -1.4 },
    { x: 54.0, y: 4.2, z: 0 },
    { x: 62.2, y: 5.3, z: -0.2 },
    { x: 68.5, y: 5.0, z: -0.8 },
    { x: 74.5, y: 5.0, z: -0.6 },
    { x: 80.0, y: 4.4, z: 0 },
    { x: 88.0, y: 4.6, z: 1.2 },
    { x: 97.4, y: 6.4, z: 0 },
    { x: 106.0, y: 6.2, z: 0 },
    { x: 114.6, y: 7.4, z: 0.2 },
    { x: 124.5, y: 8.1, z: 0 },
    { x: 133.2, y: 8.2, z: 0 },
  ];

  return {
    rooms,
    solids,
    airflows,
    hazards,
    collectibles,
    victoryArch,
    guideWaypoints,
  };
}
