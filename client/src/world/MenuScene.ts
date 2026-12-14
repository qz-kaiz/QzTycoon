import * as THREE from 'three';
import { DINO_BY_ID } from '@qztycoon/shared';
import { PlayerView } from '../entities/PlayerView';
import { DinoRig } from '../entities/dino/DinoModel';
import { block, cyl, mat } from './blocks';
import { glowTexture } from './decor';
import { bakeStatic, isFlaggedStatic } from './bake';

/** A little outcrop in front of the caldera, only present while the desktop menu is up. */
export class MenuScene {
  private readonly dwarf = new PlayerView('', 0xf69832, false);
  private readonly dino = new DinoRig(DINO_BY_ID.get('utahraptor')!, 1);
  private readonly pose = { walk: 0, phase: 0, time: 0, look: 0, hop: 0 };
  private readonly ledge = new THREE.Group();
  private readonly rock;
  private readonly contact = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.3),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x210f19, transparent: true, opacity: 0.92, depthWrite: false }),
  );
  private readonly fill = new THREE.DirectionalLight(0xfff0dc, 1.05);

  constructor(scene: THREE.Scene) {
    this.dwarf.setPickaxe(3);
    this.dino.root.scale.setScalar(1.62 / (this.dino.tagHeight - 0.4));
    this.dino.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.castShadow = true;
    });
    const g = this.ledge;
    g.position.set(-4, 0, 22);
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.set(-0.58, 0.965, 0);
    this.fill.position.set(-2, 3, 6);
    g.add(this.contact);
    g.add(cyl(3.5, 4, 0.66, mat(0x593c45), 0, 0.33, 0, 9));
    g.add(cyl(3.52, 3.58, 0.09, mat(0xff6b20, 1.2), 0, 0.67, 0, 9));
    const top = cyl(3.45, 3.55, 0.24, mat(0x996653), 0, 0.84, 0, 9);
    top.receiveShadow = true;
    g.add(top);
    for (const x of [-2.35, 1.98]) {
      for (let i = -1; i <= 1; i++) {
        const crystal = block(0.24, 0.9 - Math.abs(i) * 0.4, 0.23, mat(i ? 0xf55a24 : 0xffae3f, 0.55), x + i * 0.22, 1.12, -0.65);
        crystal.rotation.z = -i * 0.52;
        g.add(crystal);
      }
    }
    this.rock = bakeStatic(g, isFlaggedStatic);
    if (this.rock) g.add(this.rock.group);
    scene.add(g, this.dwarf.root, this.dino.root, this.fill);
  }

  update(camera: THREE.PerspectiveCamera, dt: number, time: number): void {
    // The form occupies 400 px plus its left margin. Centre the pair in the space beside it.
    const margin = Math.min(180, innerWidth * 0.09);
    const free = (innerWidth - 400 - margin) / innerHeight;
    const distance = Math.max(3.95, 3.45 / free);
    const cx = this.ledge.position.x - (400 + margin) / innerHeight * distance * 0.52;
    camera.position.set(cx + Math.sin(time * 0.28) * 0.1, 2.63, 22 + distance);
    camera.lookAt(cx, 2.13, 22);
    this.dwarf.setPose(this.ledge.position.x - 0.58, 0.96, 22, -0.16 + Math.sin(time * 0.85) * 0.09);
    this.dwarf.update(dt, 0, false);
    this.dino.root.position.set(this.ledge.position.x + 1.13, 0.96, 21.56);
    this.dino.root.rotation.y = -1.04;
    this.pose.time = time;
    this.pose.look = Math.sin(time * 1.45) * 0.32;
    this.dino.pose(this.pose, dt);
  }

  dispose(): void {
    this.contact.geometry.dispose();
    this.contact.material.dispose();
    this.fill.removeFromParent();
    this.dwarf.dispose();
    this.dino.dispose();
    this.rock?.dispose();
    this.ledge.removeFromParent();
  }
}
