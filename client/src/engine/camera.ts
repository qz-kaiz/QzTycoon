import * as THREE from 'three';

const MIN_PITCH = 0.12;
const MAX_PITCH = 1.25;
const MIN_DIST = 4;
const MAX_DIST = 26;
/** Keep this far in front of whatever blocks the view. */
const COLLISION_PADDING = 0.6;
/** Extra height and distance of the riding view. */
const RIDE_LOOK_UP = 0.9;
const RIDE_BACK = 3.5;

/**
 * Third-person orbit camera. Yaw/pitch come from mouse drag (and Q/E), distance from the wheel.
 * If a collider sits between the player and the camera, the camera moves in front of it.
 */
export class FollowCamera {
  yaw = 0;
  pitch = 0.5;
  distance = 13;
  /** Meshes the camera may not pass through (the volcano, big props). */
  colliders: THREE.Object3D[] = [];
  /** A round room the camera must stay inside (the crater): it gets steeper instead of leaving the circle. */
  bounds: { x: number; z: number; r: number } | null = null;
  /** Lowest pitch allowed right now (a steeper view inside the crater). */
  minPitch = MIN_PITCH;
  /** Longest distance allowed right now. */
  maxDist = MAX_DIST;
  private readonly target = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private currentDist = 13;
  /** 0..1 blend toward the riding view (a bit higher and farther back). */
  private rideTarget = 0;
  private ride = 0;
  private shakeLeft = 0;
  private shakeTotal = 0.3;
  private shakeMag = 0;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  orbit(dYaw: number, dPitch: number): void {
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, this.minPitch, MAX_PITCH);
  }

  zoom(factor: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance * factor, MIN_DIST, this.maxDist);
  }

  /** Riding: look from higher up and further back. */
  setRiding(on: boolean): void {
    this.rideTarget = on ? 1 : 0;
  }

  /** A short camera shake (`magnitude` in blocks, `seconds` long); a bigger one wins over a running one. */
  /** False when the player turned on "Reduce camera shake". */
  shakeEnabled = true;

  shake(magnitude: number, seconds = 0.3): void {
    if (!this.shakeEnabled) return;
    if (magnitude < this.shakeMag * (this.shakeLeft / this.shakeTotal)) return;
    this.shakeMag = magnitude;
    this.shakeLeft = this.shakeTotal = seconds;
  }

  update(dt: number, targetPos: THREE.Vector3): void {
    this.target.lerp(targetPos, 1 - Math.exp(-dt * 12));
    this.ride += (this.rideTarget - this.ride) * (1 - Math.exp(-dt * 4));
    const lookY = this.target.y + 1.3 + this.ride * RIDE_LOOK_UP;
    const baseDist = Math.min(this.distance, this.maxDist) + this.ride * RIDE_BACK;
    let pitch = Math.max(this.pitch, this.minPitch);
    if (this.bounds) pitch = Math.max(pitch, this.boundedPitch(baseDist, pitch));
    const cp = Math.cos(pitch);
    // Camera sits behind the target relative to yaw; yaw=0 looks toward -Z.
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(pitch), Math.cos(this.yaw) * cp).normalize();

    let dist = baseDist;
    if (this.colliders.length > 0) {
      this.ray.set(this.desired.set(this.target.x, lookY, this.target.z), this.dir);
      this.ray.far = baseDist;
      const hit = this.ray.intersectObjects(this.colliders, true)[0];
      if (hit) dist = Math.max(MIN_DIST * 0.5, hit.distance - COLLISION_PADDING);
    }
    // Pull in fast (avoid clipping), ease back out slowly.
    const rate = dist < this.currentDist ? 25 : 4;
    this.currentDist += (dist - this.currentDist) * (1 - Math.exp(-dt * rate));

    this.desired.set(this.target.x, lookY, this.target.z).addScaledVector(this.dir, this.currentDist);
    this.camera.position.copy(this.desired);
    this.camera.lookAt(this.target.x, lookY, this.target.z);
    if (this.shakeLeft > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      const k = this.shakeLeft / this.shakeTotal;
      const m = this.shakeMag * k * k;
      this.camera.position.x += (Math.random() - 0.5) * 2 * m;
      this.camera.position.y += (Math.random() - 0.5) * 2 * m;
      this.camera.position.z += (Math.random() - 0.5) * 2 * m;
    }
  }

  /** The pitch at which the camera, `dist` away, stays inside `bounds` (steeper when the player is near the wall). */
  private boundedPitch(dist: number, pitch: number): number {
    const b = this.bounds!;
    const hx = Math.sin(this.yaw);
    const hz = Math.cos(this.yaw);
    const px = this.target.x - b.x;
    const pz = this.target.z - b.z;
    // Largest t >= 0 with |p + t * h| = r (h is a unit vector): the horizontal room behind the player.
    const dot = px * hx + pz * hz;
    const c = px * px + pz * pz - b.r * b.r;
    const room = Math.max(0, -dot + Math.sqrt(Math.max(0, dot * dot - c)));
    if (room >= dist * Math.cos(pitch)) return pitch;
    return Math.min(1.3, Math.acos(Math.min(1, room / dist)));
  }

  snapTo(targetPos: THREE.Vector3): void {
    this.target.copy(targetPos);
    this.currentDist = this.distance;
  }
}
