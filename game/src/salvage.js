import { groundAt, solidAt } from './solids.js';
import { heightAt, waterAt } from './terrain.js';
import { SWING } from './player.js';
import { sfx } from './sound.js';
import { ITEMS } from './inventory.js';
import { SITES } from './workshop.js';
import { SalvageView } from './salvage-view.js';

// Подбираем сухое ровное место рядом с меткой, не на стене, дереве или в проёме.
// На островах центр оставляем свободным для перемещающегося сундука.
function locate([cx, cz, kind, island], stacks, obstacles) {
  const rock = stacks[island];
  for (let k = 0; k < 150; k++) {
    const a = k * 2.4, r = rock ? rock.w * (0.74 - (k % 17) * 0.006) : Math.sqrt(k) * 0.64;
    const x = (rock?.x ?? cx) + Math.cos(a) * r, z = (rock?.z ?? cz) + Math.sin(a) * r;
    const base = rock ? rock.top : heightAt(x, z);
    const y = groundAt(x, z, base + 3);
    if (Math.abs(y - base) > (rock ? 0.8 : 0.24) || waterAt(x, z, y) > y - 0.08) continue;
    if (solidAt(x, y + 0.75, z, 0.5) || obstacles.some(c =>
      c.y1 > y && c.y0 < y + 1.4 && (c.x-x)**2 + (c.z-z)**2 < (c.r+1.1)**2)) continue;
    const h = (dx,dz) => Math.abs(groundAt(x+dx, z+dz, y+1.5) - y);
    if (Math.max(h(.53,0),h(-.53,0),h(0,.53),h(0,-.53)) < .14) return { x, y, z, kind };
  }
  return null;
}

function restore(s, state, now) {
  s.ready = state?.ready || 0;
  s.stage = state?.left ? 'loot' : s.ready > now ? 'empty' : 'barrel';
  s.col.r = s.stage === 'barrel' ? 0.48 : -10;
}

export class Salvage {
  constructor(scene, player, world, toast, stacks, obstacles) {
    this.player = player;
    this.world = world;
    this.t = this.next = 0;
    this.target = null;
    const { sites } = world.snapshot().salvage;
    this.sites = [];
    for (const [index, site] of SITES.entries()) {
      const spot = locate(site, stacks, obstacles);
      if (!spot) continue;
      const {x, y, z} = spot;
      const col = { x, z, y0: y - 0.4, y1: y + 1.24 };
      const s = { ...spot, index, col, hp: 3, hitTime: -100, brokenTime: -100 };
      restore(s, sites[index], world.now());
      player.addCollider(col);
      this.sites.push(s);
    }
    this.view = new SalvageView(scene, this.sites);
    this.view.update(0,player.pos);
    world.on(ev => {
      if (ev.type !== 'salvaged') return;
      const s = this.sites.find(q => q.index === ev.site);
      if (!s) return;
      restore(s, ev.state, world.now());
      if (ev.action === 'break') {
        s.brokenTime = this.t;
        sfx('chest');
      } else {
        const got = Object.entries(ev.got).map(([id, n]) => '+' + n + ' ' + ITEMS[id].icon).join('  ');
        toast(got ? got + (ev.state.left ? ' · Остаток в мешке' : '  ·  Добыча') : 'Рюкзак полон · Мешок останется здесь');
      }
    });
  }

  update(dt, held, tap) {
    this.t += dt;
    const pl = this.player, p = pl.pos, now = this.world.now();
    const previous = this.target;
    this.target = null;
    let nearest = 2.45**2;
    for (const s of this.sites) {
      const d = (p.x-s.x)**2 + (p.z-s.z)**2;
      if (s.stage === 'empty' && s.ready <= now && d > 1) {
        s.hp = 3;
        restore(s,null,now);
      }
      if (s.stage !== 'empty' && d < nearest && Math.abs(p.y-s.y) < 1.35) {
        this.target = s;
        nearest = d;
      }
    }
    const s = this.target;
    if (s && s === previous && held && !pl.climbing) {
      if (s.stage === 'loot') {
        if (tap) this.world.send({ type:'salvage', action:'take', site:s.index });
      } else if (this.t >= this.next) {
        pl.facing = Math.atan2(s.x-p.x,s.z-p.z);
        pl.swingT = SWING;
        s.hitTime = this.t;
        this.next = this.t + SWING;
        sfx('chop');
        if (--s.hp === 0) this.world.send({ type:'salvage', action:'break', site:s.index });
      }
    }
    if (s?.stage === 'empty') this.target = null;
    this.view.update(this.t,p);
  }
}
