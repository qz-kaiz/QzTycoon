import * as THREE from 'three';

const MIN_PITCH = 0.12;
const MAX_PITCH = 1.25;
const MIN_DIST = 4;
const MAX_DIST = 26;
/** Keep this far in front of whatever blocks the view. */
const COLLISION_PADDING = 0.6;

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
  private readonly target = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private currentDist = 13;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  orbit(dYaw: number, dPitch: number): void {
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, MIN_PITCH, MAX_PITCH);
  }

  zoom(factor: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance * factor, MIN_DIST, MAX_DIST);
  }

  update(dt: number, targetPos: THREE.Vector3): void {
    this.target.lerp(targetPos, 1 - Math.exp(-dt * 12));
    const lookY = this.target.y + 1.3;
    const cp = Math.cos(this.pitch);
    // Camera sits behind the target relative to yaw; yaw=0 looks toward -Z.
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();

    let dist = this.distance;
    if (this.colliders.length > 0) {
      this.ray.set(this.desired.set(this.target.x, lookY, this.target.z), this.dir);
      this.ray.far = this.distance;
      const hit = this.ray.intersectObjects(this.colliders, true)[0];
      if (hit) dist = Math.max(MIN_DIST * 0.5, hit.distance - COLLISION_PADDING);
    }
    // Pull in fast (avoid clipping), ease back out slowly.
    const rate = dist < this.currentDist ? 25 : 4;
    this.currentDist += (dist - this.currentDist) * (1 - Math.exp(-dt * rate));

    this.desired.set(this.target.x, lookY, this.target.z).addScaledVector(this.dir, this.currentDist);
    this.camera.position.copy(this.desired);
    this.camera.lookAt(this.target.x, lookY, this.target.z);
  }

  snapTo(targetPos: THREE.Vector3): void {
    this.target.copy(targetPos);
    this.currentDist = this.distance;
  }
}
