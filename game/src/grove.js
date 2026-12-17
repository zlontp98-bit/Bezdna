// Восточная дуга долины, между руинами (26 м) и жилыми полянами (80 м).
// И графика, и коллизии, и петли лиан используют одни мировые координаты.
import { addCyl, addMeshTop } from './solids.js';

export const REGROW = { twig: 120000, bellfruit: 300000 };
export const GRIP_HEIGHT = 2.1;
const BRANCH_LENGTH = 9, LIFT = .48, RIDE_SPEED = 4.8;

export function groveLayout(cx, cz, ground) {
  const trees = [], branches = [], shelves = [], vines = [], nodes = [];
  for (let i = 0; i < 5; i++) {
    const angle = (i - 2) * .54;
    const x = cx + 57 * Math.cos(angle), z = cz + 57 * Math.sin(angle);
    const y = ground(x,z), tree = { x, y, z, seed: 7 + 47*i };
    trees.push(tree);
    // Внешняя сторона свободна от ветвей. Грибные полки ведут к мшистой
    // развилке, позволяя обойти ствол и выбрать любую из двух лиан.
    // На склоне первая ступень считается от земли перед грибом.
    const bottom = ground(x+6.1*Math.cos(angle-1.22), z+6.1*Math.sin(angle-1.22));
    const rise = (y + 6.6 - bottom) / 6;
    for (let j = 0; j < 5; j++) {
      const a = angle + (j-2) * .61;
      shelves.push({ x:x+4.65*Math.cos(a), y:bottom+rise*(j+1), z:z+4.65*Math.sin(a), r:1.32, tree });
    }
    shelves.push({ x, y:y+6.6, z, r:4.15, deck:true, tree });
  }
  function arm(tree, dx, dz, id) {
    const {x,y,z} = tree;
    const point = (r,side=0) => [x+dx*r-dz*side, y+6.6, z+dz*r+dx*side];
    branches.push({ a:point(0), b:point(BRANCH_LENGTH), width:2.9 });
    nodes.push({ id, pos:point(5.35,.93), count:id==='twig'?3:1 });
    const grip = point(7.85);
    grip[1] += GRIP_HEIGHT + LIFT;
    return grip;
  }
  for (let i = 1; i < trees.length; i++) {
    const t = trees[i-1], u = trees[i];
    const d = Math.hypot(u.x-t.x, u.z-t.z), dx = (u.x-t.x)/d, dz = (u.z-t.z)/d;
    const a = arm(t, dx, dz, i<=2?'bellfruit':'twig');
    const b = arm(u,-dx,-dz, i<=2?'twig':'bellfruit');
    vines.push({a,b,dir:[dx,dz],sag:1.24, length:d-2*7.85});
  }
  return {trees, branches, shelves, nodes, vines};
}

export function registerGrove(layout) {
  for (const t of layout.trees) addCyl(t.x,t.z,2.65,t.y+15,t.y-1,true);
  for (const {x,y,z,r,deck} of layout.shelves) addCyl(x,z,r,y,y-(deck?1.15:.28),true,!deck);
  for (const {a,b,width} of layout.branches) {
    const nx = (a[2]-b[2])/BRANCH_LENGTH * width/2, nz = (b[0]-a[0])/BRANCH_LENGTH * width/2;
    const edge = (p,s) => [p[0]+s*nx,p[1],p[2]+s*nz];
    const p = edge(a,-1), q = edge(a,1), r = edge(b,1), s = edge(b,-1);
    addMeshTop([...p,...q,...r,...p,...r,...s], .14, {under:a[1]-1.15,climb:true,roof:true});
  }
}

export function canReachVine(p, end) {
  return Math.abs(end[1] - GRIP_HEIGHT - LIFT - p.y) <= .6 &&
    Math.hypot(end[0] - p.x, end[2] - p.z) <= 1.65;
}

// В точке старта и финиша ноги над веткой. В середине они ниже неё.
// В отличие от прыжка, раньше отпущенная лиана сохраняет скорость по касательной.
export function beginRide(player, vine, reverse) {
  const start = reverse ? vine.b : vine.a;
  const p = player.pos;
  if (!player.grounded || player.down || player.mantle || player.tired || player.ride ||
      !canReachVine(p, start)) return false;
  player.ride = { vine, reverse, t:0, from:[p.x,p.y,p.z] };
  player.vel.set(0,0,0);
  player.grounded = player.sliding = player.canGrab = false;
  player.jumpBuffer = player.airT = 0;
  return true;
}

export function rideStep(player,dt,inp) {
  const ride = player.ride;
  const {vine, reverse, from} = ride, {sag,length} = vine;
  const a = reverse ? vine.b : vine.a, b = reverse ? vine.a : vine.b;
  const t = ride.t = Math.min(1,ride.t + RIDE_SPEED*dt/length);
  const x = a[0]+(b[0]-a[0])*t, z = a[2]+(b[2]-a[2])*t;
  const y = a[1]+(b[1]-a[1])*t - 4*sag*t*(1-t) - GRIP_HEIGHT;
  const u = Math.min(1,t/.09), blend = u*u*(3-2*u);
  const end = Math.max(0,(t-.91)/.09);
  player.pos.set(from[0]+(x-from[0])*blend, from[1]+(y-from[1])*blend-LIFT*end*end, from[2]+(z-from[2])*blend);
  player.facing = Math.atan2(b[0]-a[0], b[2]-a[2]);
  player.fallTop = player.pos.y;
  if (!player.bellGrip) player.spend(6*dt);
  if (t===1) {
    player.ride = null;
    player.grounded = true;
    player.vel.set(0,0,0);
    player.climbCd = .25;
  } else if (ride.release || inp.grab || inp.jump || player.st<=0) {
    player.ride = null;
    player.airT = 1;
    player.climbCd = .3;
    player.jumpBuffer = 0;
    const k = RIDE_SPEED / length;
    player.vel.set((b[0]-a[0])*k, inp.jump ? 6 : (b[1]-a[1]-4*sag*(1-2*t))*k, (b[2]-a[2])*k);
  }
}
