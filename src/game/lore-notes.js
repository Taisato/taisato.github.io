import { FT } from '../../vendor/three.js';
import { OPEN_OAK } from '../config.js';
import { createLorePaper, disposeLorePaper } from '../world/lore-paper.js';
import { finalLockerNotePosition } from '../world/final-tunnel.js';
import { grandstandWings } from '../world/terrace-layout.js';
import { LoreReader } from '../ui/lore-reader.js';

const NOTES = [
  {
    stage: 0,
    // On the turf just beyond the roots, upright to someone walking from the pitch.
    position: [OPEN_OAK.x + 1.76, .0011, OPEN_OAK.z - .36],
    rotation: [-Math.PI / 2, Math.PI / 2 - .12, 0],
    text: "Ever since i was a child, my dream was to play football. I knew that not many make it, but that only enticed me. It is a goal to a life, but like with most things in life, You only ever get one shot. Don't waste it. "
  },
  {
    stage: 9,
    text: 'Lorem Ipsum',
    placement() {
      const tunnel = grandstandWings(true).flat().find(section => section.tunnel);
      // The top of the printed page points toward the back of the locker.
      const [x, z] = tunnel.out;
      return {
        position: finalLockerNotePosition(tunnel.point),
        rotation: [-Math.PI / 2, Math.atan2(-x, -z), 0]
      };
    }
  }
];

const READ_DISTANCE = 1;
const LEAVE_DISTANCE = 1.15;

function distanceToPlayerSquared(position, head, floorY) {
  // Measure from the player's body so standing, seated and crouched players
  // can read the same sheet. A floor above or below the note stays distinct.
  const dx = head.x - position.x, dz = head.z - position.z;
  const dy = Math.max(0, floorY - position.y, position.y - head.y);
  return dx * dx + dy * dy + dz * dz;
}

export class LoreNotes {
  constructor(scene, camera) {
    this.root = new FT.Group();
    this.root.name = 'Lore notes';
    this.root.visible = false;
    scene.add(this.root);
    this.reader = new LoreReader(camera);
    this.entries = NOTES.map(data => ({data, paper: null}));
    this.stage = null;
    this.reading = null;
  }

  setStage(stage) {
    if (this.stage === stage) return;
    this.stage = stage;
    this.hideReader();
    this.root.clear();
    for (const entry of this.entries) {
      const {data} = entry;
      if (data.stage !== stage) continue;
      if (!entry.paper) {
        const {position, rotation} = data.placement ? data.placement() : data;
        entry.paper = createLorePaper(data.text);
        entry.paper.position.fromArray(position);
        entry.restingY=position[1];
        entry.paper.rotation.set(...rotation, 'YXZ');
      }
      entry.paper.position.y=entry.restingY;
      this.root.add(entry.paper);
    }
    this.root.visible = this.root.children.length > 0;
  }

  settleLockerPaper(surroundings,impact){
    if(this.stage!==9||!surroundings)return;
    const entry=this.entries.find(item=>item.data.stage===9),p=entry.paper.position;
    if(Math.hypot(p.x-impact.x,p.z-impact.z)>1.35)return;
    p.y=surroundings.floorHeight(p.x,p.z,entry.restingY+.003)+.003;
  }

  update(head, floorY, viewCamera) {
    if (!this.root.visible) return;
    if (!this.reading || distanceToPlayerSquared(this.reading.paper.position, head, floorY) > LEAVE_DISTANCE ** 2) {
      let nearest = null, nearestDistance = READ_DISTANCE ** 2;
      for (const entry of this.entries) {
        if (entry.data.stage !== this.stage) continue;
        const distance = distanceToPlayerSquared(entry.paper.position, head, floorY);
        if (distance <= nearestDistance) {
          nearest = entry;
          nearestDistance = distance;
        }
      }
      if (nearest !== this.reading) {
        this.reading = nearest;
        if (nearest) this.reader.show(nearest.data.text);
        else this.reader.hide();
      }
    }
    if (this.reading) this.reader.fitToCamera(viewCamera);
  }

  hideReader() {
    this.reading = null;
    this.reader.hide();
  }

  dispose() {
    this.root.removeFromParent();
    for (const {paper} of this.entries) if (paper) disposeLorePaper(paper);
    this.root.clear();
    this.reader.dispose();
  }
}
