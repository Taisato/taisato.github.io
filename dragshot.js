// The shoe and ball must travel together before an extra burst from the boot
// can be a dragshot. A tiny gap is normal between successive solver contacts.
class BootDrag {
  constructor() { this.reset(); }

  reset() {
    this.foot = null;
    this.movingTime = this.sharedDistance = this.localTravel = 0;
    this.ready = false;
  }

  isLive(foot, time) {
    return this.foot === foot && time - this.lastContact <= .10 && time - this.lastTravel <= .16;
  }

  canLaunch(foot, time, localDrive, approach) {
    return this.ready && this.isLive(foot, time) && approach > .08 &&
      localDrive >= Math.max(3, this.controlPace + 1.15);
  }

  observe(foot, time, ball, shoe, localSpeed) {
    if (!this.isLive(foot, time)) {
      this.reset();
      this.foot = foot;
      this.lastContact = this.lastTravel = time;
      this.ballX = ball.x; this.ballZ = ball.z;
      this.shoeX = shoe.x; this.shoeZ = shoe.z;
      return;
    }
    // Measure displacements at distinct sample times, independently of the
    // number of solver substeps and of the game's touch-counting window.
    const dt = time - this.lastContact;
    if (dt <= 0) return;
    const dx = ball.x - this.ballX, dz = ball.z - this.ballZ;
    const distance = Math.hypot(dx, dz);
    const shoeAlong = distance > 0 ? ((shoe.x - this.shoeX) * dx + (shoe.z - this.shoeZ) * dz) / distance : 0;
    const shared = Math.min(distance, shoeAlong);
    if (shared > .16 * dt) {
      this.lastTravel = time;
      if (!this.ready && localSpeed < 5) {
        this.movingTime += dt;
        this.sharedDistance += shared;
        this.localTravel += localSpeed * dt;
        if (this.movingTime >= .10 && this.sharedDistance >= .12) {
          this.ready = true;
          this.controlPace = this.localTravel / this.movingTime;
        }
      }
    }
    this.ballX = ball.x; this.ballZ = ball.z;
    this.shoeX = shoe.x; this.shoeZ = shoe.z;
    this.lastContact = time;
  }
}

export { BootDrag };
