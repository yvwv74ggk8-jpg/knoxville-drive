// Hides whole blocks that stand behind other buildings. After each picture the graphics chip is asked whether any dot of a
// block's outline box would have shown; the answer arrives a picture or two later and decides if the block is drawn.
import * as THREE from 'three';

const cube = new THREE.BoxGeometry(1, 1, 1), ink = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), NEAR = 110, frustum = new THREE.Frustum(), M = new THREE.Matrix4(); // blocks nearer than NEAR metres always stay, because their shadows can reach the view
export class Occlusion {
  constructor() { this.scene = new THREE.Scene(); this.items = []; this.on = true; this.n = 0; this.gl = null; }
  add(item) { // item: { box, hid }
    const m = item.test = new THREE.Mesh(cube, ink); item.big = item.box.clone().expandByScalar(3); item.big.getCenter(m.position); item.big.getSize(m.scale); m.updateMatrix(); m.updateMatrixWorld(); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = m.frustumCulled = false; m.visible = false; item.hid = false; item.wait = false; item.miss = 0; item.k = this.items.length;
    m.onBeforeRender = () => { const gl = this.gl; item.query ||= gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, item.query); }; m.onAfterRender = () => { this.gl.endQuery(this.gl.ANY_SAMPLES_PASSED_CONSERVATIVE); item.wait = true; };
    this.items.push(item); this.scene.add(m);
  }
  update(camera) { // reads the answers that have arrived and picks the blocks to ask about next
    const gl = this.gl, p = camera.position; this.n++; camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const q of this.items) {
      q.test.visible = false; if (q.wait && gl.getQueryParameter(q.query, gl.QUERY_RESULT_AVAILABLE)) { q.wait = false; q.miss = gl.getQueryParameter(q.query, gl.QUERY_RESULT) ? 0 : q.miss + 1; }
      if (!this.on || q.big.distanceToPoint(p) < NEAR || !frustum.intersectsBox(q.big)) { q.miss = 0; q.hid = false; continue; } // out of view: starts shown again when it comes back
      q.hid = q.miss > 1; if (!q.wait && !q.skip && ((q.miss === 1) || (this.n + q.k) % (q.d > 300 ? 8 : q.hid ? 3 : 6) === 0)) q.test.visible = true; // far blocks are cheap to draw, so they are asked about less often
    }
  }
  ask(renderer, camera, target) { if (!this.on) return; this.gl = renderer.getContext(); renderer.setRenderTarget(target); renderer.render(this.scene, camera); }
}
