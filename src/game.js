/* Stages, missions and the live HUD. The world reacts through hooks; main.js drives update(). */

const SPEED_STOPPED = 0.35; // m/s, counts as a dead stop

export const STAGES = [
  {
    name: 'First Light',
    brief: 'The line is asleep. Take the platform, slowly, and pick them up.',
    mood: { fog: 0.022, hemi: 1.0, lamp: 1.25 },
    missions: [
      { type: 'pickup', text: 'Board 3 passengers', goal: 3 },
      { type: 'distance', text: 'Cover 120 m', goal: 120 }
    ]
  },
  {
    name: 'The Fog Bank',
    brief: 'Switch to the platform side and ease alongside.',
    mood: { fog: 0.027, hemi: 0.85, lamp: 1.5 },
    missions: [
      { type: 'pickup', text: 'Board 4 passengers', goal: 4 },
      { type: 'lanes', text: 'Change tracks 3 times', goal: 3 },
      { type: 'stop', text: 'Stop dead for 3 s', secs: 3 }
    ]
  },
  {
    name: 'Sleeper Run',
    brief: 'Make up time between stations, then pick the right side.',
    mood: { fog: 0.019, hemi: 1.1, lamp: 1.0 },
    missions: [
      { type: 'pickup', text: 'Board 5 passengers', goal: 5 },
      { type: 'hold', text: 'Hold 9 m/s for 4 s', min: 9, secs: 4 },
      { type: 'sound', text: 'Switch the line drone on' }
    ]
  },
  {
    name: 'Last Lamp',
    brief: 'One lamp left. Fill the coach.',
    mood: { fog: 0.016, hemi: 1.25, lamp: 0.8 },
    missions: [
      { type: 'pickup', text: 'Board 6 passengers', goal: 6 },
      { type: 'distance', text: 'Cover 500 m', goal: 500 }
    ]
  }
];

const OPEN_LINE = {
  name: 'Open Line',
  brief: 'The line is clear. Drive for as long as you like.',
  mood: { fog: 0.014, hemi: 1.3, lamp: 0.7 },
  missions: []
};

const $ = (id) => document.getElementById(id);

export class Game {
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.index = 0;
    this.travel = 0;
    this.stageStart = 0;
    this.missions = [];
    this.waiting = false;
    this.flashCooldown = 0;
    this.toastTimer = 0;
    this.lastBoarded = 0;
    this.lastLaneChanges = 0;

    this.el = {
      count: $('stageCount'),
      name: $('stageName'),
      brief: $('stageBrief'),
      list: $('missionList'),
      speed: $('speedVal'),
      dist: $('distVal'),
      aboard: $('lampVal'),
      lane: $('laneVal'),
      toast: $('toast'),
      card: $('stageCard'),
      cardTitle: $('cardTitle'),
      cardText: $('cardText'),
      next: $('nextBtn'),
      flash: $('flashBtn')
    };

    this.el.next.addEventListener('click', () => this.nextStage());
    this.el.flash.addEventListener('click', () => {
      if (this.flash() && this.hooks.onFlash) this.hooks.onFlash();
    });

    this.enter(0);
  }

  get def() {
    return this.index < STAGES.length ? STAGES[this.index] : OPEN_LINE;
  }

  enter(index) {
    this.index = index;
    const def = this.def;
    this.stageStart = this.travel;
    this.waiting = false;
    this.missions = def.missions.map((m) => ({
      ...m,
      progress: 0,
      held: 0,
      count: 0,
      done: false,
      el: null
    }));

    this.renderStage();
    if (this.hooks.onMood) this.hooks.onMood(def.mood);

    const label = index < STAGES.length ? `Stage ${index + 1} \u00b7 ${def.name}` : def.name;
    this.toast(label);
  }

  renderStage() {
    const def = this.def;
    const endless = this.index >= STAGES.length;

    this.el.count.textContent = endless ? 'ENDLESS' : `STAGE ${this.index + 1} OF ${STAGES.length}`;
    this.el.name.textContent = def.name;
    this.el.brief.textContent = def.brief;
    this.el.list.textContent = '';

    for (const m of this.missions) {
      const li = document.createElement('li');
      li.className = 'mission';

      const tick = document.createElement('span');
      tick.className = 'tick';

      const text = document.createElement('span');
      text.className = 'mtext';
      text.textContent = m.text;

      const bar = document.createElement('span');
      bar.className = 'bar';
      bar.appendChild(document.createElement('i'));

      li.append(tick, text, bar);
      this.el.list.appendChild(li);
      m.el = li;
    }
  }

  update(dt, sim) {
    this.travel = sim.travel;
    this.flashCooldown = Math.max(0, this.flashCooldown - dt);

    if (!this.waiting) {
      const moved = sim.travel - this.stageStart;
      const dBoard = sim.boarded - this.lastBoarded;
      const dLane = sim.laneChanges - this.lastLaneChanges;
      this.lastBoarded = sim.boarded;
      this.lastLaneChanges = sim.laneChanges;

      if (sim.boardedNow > 0) {
        this.toast(`${sim.boardedNow} aboard \u00b7 ${sim.boarded} on the coach`);
      }

      for (const m of this.missions) {
        if (m.done) continue;

        switch (m.type) {
          case 'distance':
            m.progress = moved / m.goal;
            break;
          case 'pickup':
            m.count += dBoard;
            m.progress = m.count / m.goal;
            break;
          case 'lanes':
            m.count += dLane;
            m.progress = m.count / m.goal;
            break;
          case 'hold':
            m.held = sim.speed >= m.min ? m.held + dt : 0;
            m.progress = m.held / m.secs;
            break;
          case 'stop':
            m.held = sim.speed <= SPEED_STOPPED ? m.held + dt : 0;
            m.progress = m.held / m.secs;
            break;
          case 'flash':
            m.progress = m.count / m.goal;
            break;
          case 'sound':
            m.progress = sim.soundOn ? 1 : 0;
            break;
        }

        if (m.progress >= 1) {
          m.progress = 1;
          m.done = true;
          this.toast(`Mission complete \u00b7 ${m.text}`);
        }
      }

      if (this.missions.length && this.missions.every((m) => m.done)) {
        this.waiting = true;
        this.showCard();
      }
    }

    this.paint(sim);
  }

  paint(sim) {
    for (const m of this.missions) {
      m.el.style.setProperty('--p', `${(m.progress * 100).toFixed(1)}%`);
      m.el.classList.toggle('done', m.done);
    }
    this.el.speed.textContent = sim.speed.toFixed(1);
    this.el.dist.textContent = String(Math.round(sim.travel));
    this.el.aboard.textContent = String(sim.boarded);
    this.el.lane.textContent = String(sim.lane + 1);
  }

  flash() {
    if (this.flashCooldown > 0) return false;
    this.flashCooldown = 0.6;
    for (const m of this.missions) {
      if (m.type === 'flash' && !m.done) m.count += 1;
    }
    return true;
  }

  showCard() {
    const next = STAGES[this.index + 1];
    this.el.cardTitle.textContent = `${this.def.name} complete`;
    this.el.cardText.textContent = next
      ? `Next up: ${next.name}. ${next.brief}`
      : `${OPEN_LINE.brief} Every stage is cleared.`;
    this.el.card.classList.add('show');
    if (this.hooks.onComplete) this.hooks.onComplete(this.index);
  }

  nextStage() {
    if (!this.waiting) return;
    this.el.card.classList.remove('show');
    this.enter(this.index + 1);
  }

  toast(text) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
}
