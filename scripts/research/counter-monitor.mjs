export function monitor() {
  const keys = new Set();
  addEventListener('keydown', (e) => keys.add(e.code), true);
  addEventListener('keyup', (e) => keys.delete(e.code), true);
  let last = 0,
    prev = '',
    moves = [],
    record = false;
  const snapshot = () => {
    requestAnimationFrame(snapshot);
    const g = window.__game,
      m = g?.missionForProfiling?.(),
      r = m?.runtime;
    if (!r) return;
    const b = r.game;
    if (!record) {
      const body = g.sim.playerBody,
        step = g.sim.step;
      g.sim.step = function (dt, controls) {
        const last = this.playerBody.translation(),
          v = this.collisionPush;
        const result = step.call(this, dt, controls);
        if (
          b.currentArea === 5 &&
          Math.hypot(last.x - this.player.position.x, last.z - this.player.position.z) > 0.0005
        )
          moves.push({
            kind: 'physics',
            input: [controls.x, controls.y],
            motion: controls.animationMotion,
            push: { ...v },
            lastMove: this.lastMove.velocity,
            hits: this.lastMove.hits.length,
            ground: this.player.grounded,
          });
        return result;
      };
      for (const method of ['setTranslation', 'setNextKinematicTranslation']) {
        const fn = body[method];
        body[method] = function (p, ...args) {
          if (b.currentArea === 5) {
            const a = this.translation(),
              delta = Math.hypot(p.x - a.x, p.z - a.z);
            if (delta > 0.0005)
              moves.push({
                method,
                dx: p.x - a.x,
                dz: p.z - a.z,
                source: new Error().stack
                  ?.split('\n')
                  .slice(2, 6)
                  .map((x) => x.replace(/http:.*?\/src\//, '').trim()),
              });
          }
          return fn.call(this, p, ...args);
        };
      }
      record = true;
    }
    if (b.currentArea !== 5) return;
    const s = r.active
      .map(({ thread: t }) => [t.name, t.ip - t.base])
      .filter(([n]) => /INTRO2|JU[NK]|FOOD|FUD|JFUD/.test(n));
    const p = r.world.pedPosition(1),
      state = r.globals.getInt32(352, true),
      clock = g.gameTimeMs();
    const menu = b.menus.inUse.some(Boolean);
    const signature = [
      state,
      menu,
      m.playerControl,
      g.sim.money,
      Math.round(p.x * 100),
      Math.round(p.y * 100),
    ].join('/');
    if (signature === prev && clock - last < 500) return;
    last = clock;
    prev = signature;
    const target = [678, 679, 680].map((i) => r.globals.getFloat32(i * 4, true));
    const collision = g.sim.lastMove.hits.map((id) => {
      const c = g.sim.world.getCollider(id),
        p = c?.translation(),
        model = g.terrainForProfiling()?.sources?.get(id)?.modelName;
      return { id, model, p };
    });
    const nearby = [],
      center = g.sim.playerCollider.translation();
    g.sim.world.collidersWithAabbIntersectingAabb(center, { x: 2, y: 1, z: 2 }, (c) => {
      const body = c.parent();
      if (!body || body.isFixed() || body.handle === g.sim.playerBody.handle) return true;
      const ped = g.pedestrians()?.scanPeds.find((x) => x.body.handle === body.handle);
      nearby.push({
        id: c.handle,
        p: c.translation(),
        v: body.linvel(),
        pedType: ped?.pedType,
        model: ped?.modelRef,
        clerk: m.peds.entity(r.globals.getInt32(40128, true))?.body?.handle === body.handle,
        task: ped?.order?.kind,
        sensor: c.isSensor(),
        kinematic: body.isKinematic(),
      });
      return true;
    });
    window.counterTick({
      nearby,
      collision,
      mini: b.miniGameInProgress,
      clock,
      state,
      menu,
      p,
      target,
      control: m.playerControl,
      keys: [...keys],
      moves: moves.splice(0),
      cash: g.sim.money,
      s,
      heading: g.sim.player.heading,
      ground: g.sim.player.grounded,
      speed: g.sim.player.speed,
      active: r.world.playerHasScriptTask?.(),
      stopped: r.world.pedIsStopped(1),
    });
  };
  requestAnimationFrame(snapshot);
}

// Record each script query, including waits that complete between two samples of the driving bot.
export function monitorVehicleWait() {
  function install() {
    const g = window.__game,
      m = g?.missionForProfiling?.(),
      world = m?.runtime?.world;
    if (!world?.vehicleIsWaitingForWorldCollision) return requestAnimationFrame(install);
    const query = world.vehicleIsWaitingForWorldCollision;
    world.vehicleIsWaitingForWorldCollision = (handle) => {
      const result = query.call(world, handle);
      window.counterTick({
        time: g.gameTimeMs(),
        name: m.runtime.currentThread?.name,
        handle,
        at: world.vehiclePosition(handle),
        control: m.playerControl,
        area: m.runtime.game.currentArea,
        result,
      });
      return result;
    };
  }
  requestAnimationFrame(install);
}
