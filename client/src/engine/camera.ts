import * as THREE from 'three';

/** Simple third-person follow camera. Yaw is user-controlled (drag / Q,E); pitch is fixed-ish. */
export class FollowCamera {
  yaw = 0;
  pitch = 0.62;
  distance = 22;
  private readonly target = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  update(dt: number, targetPos: THREE.Vector3): void {
    this.target.lerp(targetPos, 1 - Math.exp(-dt * 10));
    const cp = Math.cos(this.pitch);
    // Camera sits behind the target relative to yaw; yaw=0 looks toward -Z.
    this.desired.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance,
      this.target.y + 1.5 + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance,
    );
    this.camera.position.lerp(this.desired, 1 - Math.exp(-dt * 12));
    this.camera.lookAt(this.target.x, this.target.y + 1.5, this.target.z);
  }

  snapTo(targetPos: THREE.Vector3): void {
    this.target.copy(targetPos);
    this.camera.position.set(targetPos.x, targetPos.y + 12, targetPos.z + 18);
  }
}
