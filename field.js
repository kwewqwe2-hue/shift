"use strict";

class MeadowAnimals {
  constructor(random) {
    this.random = random;
    this.animals = [3.3, 9, 15.8, 20.2, 27, 34.9, 40.2, 47, 53.4, 58.4,
      3.4, 19.8, 22.3, 36.9, 39.1, 53.8, 56.0].map((home, i) => ({
        home, position: home, previous: home, direction: random() < .5 ? -1 : 1,
        speed: .55 + random() * .75, turnAt: .35 + random() * 1.5,
        species: i % 3 === 1 ? "hedgehog" : "hare", state: i < 10 ? "alive" : "sheltered",
        emergeAt: i < 10 ? 0 : 12 + random() * 9,
      }));
  }

  move(now, dt) {
    for (const a of this.animals) {
      a.previous = a.position;
      if (a.state === "sheltered" && now >= a.emergeAt) a.state = "alive";
      if (a.state !== "alive") continue;
      if (now >= a.turnAt) {
        const pick = this.random();
        a.direction = pick < .18 ? 0 : pick < .59 ? -1 : 1;
        a.speed = .55 + this.random() * 1.1;
        a.turnAt = now + .55 + this.random() * 1.85;
      }
      const lo = Math.max(.9, a.home - 2.6), hi = Math.min(COURSE.slope - .6, a.home + 2.6);
      a.position += a.direction * a.speed * dt;
      if (a.position <= lo) {
        a.position = lo;
        a.direction = 1;
      }
      if (a.position >= hi) {
        a.position = hi;
        a.direction = -1;
      }
    }
  }

  killInSpan(centre, left, right) {
    for (const a of this.animals) {
      const offset = nearestOnTrack(a.position, centre) - centre;
      if (a.state === "alive" && offset >= left && offset <= right) a.state = "dead";
    }
  }

  gather(game, before) {
    const p = game.player;
    // Passing an animal also counts while jumping a log over its body.
    if (runnerLocked(p, game.elapsed)) return;
    for (const a of this.animals) {
      if (a.state !== "alive" && a.state !== "dead") continue;
      const x = nearestOnTrack(a.position, before);
      const d0 = before - (x + a.previous - a.position), d1 = p.distance - x;
      if (Math.min(d0, d1) > .55 || Math.max(d0, d1) < -.55) continue;
      a.wasAlive = a.state === "alive";
      a.state = "carried";
      p.animals.push(a);
      if (game.heldItem === "stone") game.heldItem = "animal";
    }
  }
}

class SeaWaves {
  constructor(random, duration = ROUND_TIME) {
    this.crests = [];
    let at = .7 + random();
    while (at < duration) {
      const direction = random() < .5 ? -1 : 1;
      this.crests.push({
        id: this.crests.length, birth: at, direction, speed: 4.6 + random() * 2.1,
        width: 1.55 + random() * .6, size: .27 + random() * .27
      });
      at += 2.2 + random() * 1.55;
    }
    this.active = [];
  }

  update(environmentTime, rewinding, windStart = Infinity, windEnd = Infinity) {
    this.active.length = 0;
    const inWind=environmentTime>=windStart && environmentTime<windEnd;
    for (const wave of this.crests) {
      const age = environmentTime - wave.birth;
      if (age < 0) break;
      if (age > (COURSE.farPier-COURSE.sea)/wave.speed) continue;
      const bornInWind=wave.birth>=windStart && wave.birth<windEnd;
      const windySeconds=Math.max(0,Math.min(environmentTime,windEnd)-Math.max(wave.birth,windStart));
      const travelled=wave.speed*(age*wave.direction + (1-wave.direction)*windySeconds);
      const x = (bornInWind || wave.direction>0 ? COURSE.sea : COURSE.farPier) + travelled;
      if (x < COURSE.sea || x > COURSE.farPier) continue;
      this.active.push({ wave, x, direction: inWind ? 1 : rewinding ? -wave.direction : wave.direction });
    }
    if (inWind) {
      const swell=smoothProgress(Math.min(environmentTime-windStart,windEnd-environmentTime)/.65);
      const span=COURSE.farPier-COURSE.sea;
      for(let i=0;i<3 && swell>.05;i++) {
        const travel=(environmentTime-windStart)*5.7+(i+.42)*span/3;
        const x=COURSE.sea+travel%span;
        if(this.active.some(crest=>Math.abs(crest.x-x)<3.4)) continue;
        const wave={id:"wind-"+i+"-"+Math.floor(travel/span),width:1.95,size:(.38+.035*i)*swell};
        this.active.push({wave,x,direction:1});
      }
    }
  }

  at(runner) {
    if (terrainAt(runner.distance) !== "sea") return null;
    const x = trackPosition(runner.distance);
    let nearest = null, distance = Infinity;
    for (const crest of this.active) {
      const gap = Math.abs(x - crest.x);
      if (gap <= crest.wave.width && gap < distance) {
        nearest = crest;
        distance = gap;
      }
    }
    return nearest;
  }

  liftAt(distance) {
    if (terrainAt(distance) !== "sea") return 0;
    const x = trackPosition(distance);
    let lift = 0;
    for (const crest of this.active) {
      const weight = 1 - Math.abs(x - crest.x) / crest.wave.width;
      if (weight > 0) lift = Math.max(lift, crest.wave.size * smoothProgress(weight));
    }
    return lift;
  }

  jump(runner, now) {
    const crest = this.at(runner);
    if (!crest) return;
    if (crest.direction < 0) runner.clearedWave = crest.wave.id;
    else if (this.surfExposed !== false) {
      runner.surfed?.add(crest.wave.id);
      runner.surfUntil = now + 1.45;
    }
  }

  pace(runner, now) {
    if(this.surfExposed===false)return 1;
    if (terrainAt(runner.distance) !== "sea") return 1;
    const crest = this.at(runner);
    const opposed = crest && crest.direction < 0 && crest.wave.id !== runner.clearedWave &&
      runner.height < .08 && runner.verticalSpeed <= 0;
    const swimming=isSwimming(runner);
    let push=1;
    if(LONG_ROUTE && crest?.direction>0 && (swimming||runner.boat)){
      const edge=Math.abs(trackPosition(runner.distance)-crest.x)/crest.wave.width;
      push+=.30*smoothProgress(1-Math.min(1,edge));
    }
    const jumpingBoost=runner.surfUntil>now && (!LONG_ROUTE||!swimming||crest?.direction>0);
    return Math.max(push,jumpingBoost?1.35:1)*(opposed ? .66 : 1);
  }
}
