import { uwInside } from './underworld.js';
import { valleySite } from './valley-sites.js';
import { SWING } from './player.js';
import { sfx } from './sound.js';
import { ITEMS } from './inventory.js';
import { SITES } from './workshop.js';
import { SalvageView } from './salvage-view.js';

function restore(s, state, now) {
  s.ready = state?.ready || 0;
  s.stage = state?.left ? 'loot' : s.ready > now ? 'empty' : 'barrel';
  s.col.r = s.stage === 'barrel' ? 0.48 : -10;
}

export class Salvage {
  constructor(scene, player, world, toast) {
    this.player = player;
    this.world = world;
    this.t = this.next = 0;
    this.target = null;
    this.scene = scene;
    this.sites = [];
    world.on(ev => {
      if (ev.type !== 'salvaged') return;
      const s = this.sites.find(q => q.index === ev.site);
      if (!s) return;
      restore(s, ev.state, world.now());
      // бот открыл бочку: видим и слышим это только рядом, его добыча — не наша
      const other = ev.by !== undefined && ev.by !== world.me;
      if (other && Math.hypot(player.pos.x - s.x, player.pos.y - s.y, player.pos.z - s.z) > 40) return;
      if (ev.action === 'break') {
        s.brokenTime = this.t;
        sfx('barrelBreak');
      } else if (!other) {
        const got = Object.entries(ev.got).map(([id, n]) => '+' + n + ' ' + ITEMS[id].icon).join('  ');
        toast(got ? got + (ev.state.left ? ' · Остаток в мешке' : '  ·  Добыча') : 'Рюкзак полон · Мешок останется здесь');
      }
    });
  }

  prepare() {
    const { world, player, scene } = this;
    const { sites } = world.snapshot().salvage;
    for (const [index, site] of SITES.entries()) {
      const spot = valleySite(site);
      if (!spot) continue;
      const {x, y, z} = spot;
      const col = { x, z, y0: y - 0.4, y1: y + 1.24 };
      const s = { ...spot, index, col, hp: 3, hitTime: -100, brokenTime: -100 };
      restore(s, sites[index], world.now());
      player.addCollider(col);
      this.sites.push(s);
    }
    this.view = new SalvageView(scene, this.sites);
  }

  // по бочке ударил бот
  shake(index) {
    const s = this.sites.find((q) => q.index === index), p = this.player.pos;
    if (!s || s.stage !== 'barrel') return;
    s.hitTime = this.t;
    if (Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 40) sfx('barrel', 0.7);
  }

  update(dt, held, tap) {
    this.t += dt;
    const pl = this.player, p = pl.pos, now = this.world.now();
    const previous = this.target;
    this.target = null;
    if (!uwInside(p.x, p.z, p.y)) {
      if (this.view) for (const mesh of this.view.batches) mesh.visible = false;
      return;
    }
    if (!this.view) this.prepare();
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
        sfx('barrel', .83);
        if (--s.hp === 0) this.world.send({ type:'salvage', action:'break', site:s.index });
      }
    }
    if (s?.stage === 'empty') this.target = null;
    this.view.update(this.t,p);
  }
}
