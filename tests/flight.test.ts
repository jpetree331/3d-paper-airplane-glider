import { describe, expect, it } from 'vitest';
import { createWorldLayout } from '../src/sim/worldData.ts';
import { createPlaneState, FLIGHT_CONFIG, sampleAirflowAt, stepFlight } from '../src/sim/flight.ts';

describe('Paper Wings flight physics & world layout (Sprint 0)', () => {
  it('glides forward smoothly with gentle sink in still air', () => {
    const layout = { ...createWorldLayout(), airflows: [] };
    const plane = createPlaneState({ x: 3.0, y: 5.0, z: 0 }, 'cozy', 0);
    const startX = plane.pos.x;
    const startY = plane.pos.y;

    for (let i = 0; i < 60; i++) {
      stepFlight(plane, { steer: 0, pitch: 0, boost: false }, layout, 'cozy', 1 / 60);
    }

    expect(plane.pos.x).toBeGreaterThan(startX + 2.8);
    expect(plane.pos.y).toBeLessThan(startY);
    expect(Number.isFinite(plane.airspeed)).toBe(true);
  });

  it('gains altitude inside a brass floor vent updraft', () => {
    const layout = createWorldLayout();
    // Place directly inside Room 0 Brass Floor Vent (x=10.5, z=0)
    const plane = createPlaneState({ x: 10.5, y: 2.0, z: 0 }, 'classic', 0);
    plane.vel.y = 0;

    const air = sampleAirflowAt(plane.pos, layout.airflows);
    expect(air.inUpdraft).toBe(true);
    expect(air.force.y).toBeGreaterThan(8);

    const startY = plane.pos.y;
    for (let i = 0; i < 60; i++) {
      stepFlight(plane, { steer: 0, pitch: 0, boost: false }, layout, 'classic', 1 / 60);
    }
    expect(plane.pos.y).toBeGreaterThan(startY + 0.5);
  });

  it('exchanges dive pitch for airspeed and clamps against stall/NaN', () => {
    const layout = createWorldLayout();
    const plane = createPlaneState({ x: 3.0, y: 6.0, z: 0 }, 'classic', 0);
    const initialSpeed = plane.airspeed;

    // Dive for 0.8s
    for (let i = 0; i < 48; i++) {
      stepFlight(plane, { steer: 0, pitch: -1, boost: false }, layout, 'classic', 1 / 60);
    }
    expect(plane.airspeed).toBeGreaterThan(initialSpeed + 0.6);

    // Extreme dt spike and NaN input must never produce NaN coordinates
    stepFlight(
      plane,
      { steer: Number.NaN, pitch: Number.POSITIVE_INFINITY, boost: false },
      layout,
      'classic',
      99
    );
    expect(Number.isFinite(plane.pos.x)).toBe(true);
    expect(Number.isFinite(plane.pos.y)).toBe(true);
    expect(Number.isFinite(plane.pos.z)).toBe(true);
    expect(plane.airspeed).toBeGreaterThanOrEqual(FLIGHT_CONFIG.classic.minSpeed);
  });

  it('banks smoothly into turns when steering left or right', () => {
    const layout = createWorldLayout();
    const plane = createPlaneState({ x: 3.0, y: 4.5, z: 0 }, 'classic', 0);

    for (let i = 0; i < 30; i++) {
      stepFlight(plane, { steer: 1, pitch: 0, boost: false }, layout, 'classic', 1 / 60);
    }

    expect(plane.roll).toBeGreaterThan(0.3);
    expect(plane.yaw).toBeLessThan(-0.1);
    expect(plane.pos.z).toBeGreaterThan(0.1);
  });

  it('contains 5 contiguous rooms with doorways, vents, and collectibles in every room', () => {
    const layout = createWorldLayout();
    expect(layout.rooms).toHaveLength(5);

    for (let i = 0; i < layout.rooms.length; i++) {
      const room = layout.rooms[i];
      const roomVents = layout.airflows.filter((a) => a.roomIndex === i);
      const roomItems = layout.collectibles.filter((c) => c.roomIndex === i);
      expect(roomVents.length).toBeGreaterThanOrEqual(2);
      expect(roomItems.length).toBeGreaterThanOrEqual(4);
      if (i < layout.rooms.length - 1) {
        expect(room.exitDoorway).not.toBeNull();
        expect(room.maxX).toBe(layout.rooms[i + 1].minX);
      }
    }
  });
});
