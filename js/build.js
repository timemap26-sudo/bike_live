// 小型幾何產生器：把很多上了色的方塊、圓柱合併成一個 mesh，一段街景只要幾次 draw call。
import * as THREE from '../vendor/three/three.module.js';

const box = new THREE.BoxGeometry(1, 1, 1);
const cache = new Map();
const shape = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const M = new THREE.Matrix4(), N = new THREE.Matrix3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Color();

export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; this.offset = new THREE.Matrix4(); }
  /** 之後加入的東西都會套用這個位移與旋轉，用來擺放重複物件 */
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.offset.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(s, s, s)); return this;
  }
  add(geo, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz)).premultiply(this.offset);
    N.getNormalMatrix(M);
    const { position, normal, uv } = geo.attributes, base = this.pos.length / 3;
    C.set(color);
    for (let i = 0; i < position.count; i++) {
      V.fromBufferAttribute(position, i).applyMatrix4(M); this.pos.push(V.x, V.y, V.z);
      V.fromBufferAttribute(normal, i).applyMatrix3(N).normalize(); this.nor.push(V.x, V.y, V.z);
      this.col.push(C.r, C.g, C.b);
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < position.count; i++) this.idx.push(base + i);
    return this;
  }
  /** x、z 為中心，y 為底部 */
  box(x, y, z, w, h, d, color, rx, ry, rz) { return this.add(box, x, y + h / 2, z, w, h, d, color, rx, ry, rz); }
  cyl(x, y, z, r, h, color, { top = 1, n = 10, rx, ry, rz } = {}) {
    return this.add(shape(`c${top}/${n}`, () => new THREE.CylinderGeometry(top, 1, 1, n)), x, y + h / 2, z, r, h, r, color, rx, ry, rz);
  }
  ball(x, y, z, r, color, sy = 1, detail = 1) {
    return this.add(shape(`b${detail}`, () => new THREE.IcosahedronGeometry(1, detail)), x, y, z, r, r * sy, r, color);
  }
  /** 三軸半徑不同的橢球，例如衝浪板 */
  egg(x, y, z, rx, ry, rz, color, tilt = 0) {
    return this.add(shape('b2', () => new THREE.IcosahedronGeometry(1, 2)), x, y, z, rx, ry, rz, color, tilt);
  }
  tube(x, y, z, r, thick, color, rx, ry, rz) {
    return this.add(shape(`t${(thick / r).toFixed(2)}`, () => new THREE.TorusGeometry(1, thick / r, 8, 28)), x, y, z, r, r, r, color, rx, ry, rz);
  }
  /** 兩點之間的桿子 */
  rod(a, b, r, color, n = 7) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from), len = dir.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const c = from.add(to).multiplyScalar(0.5);
    return this.add(shape(`c1/${n}`, () => new THREE.CylinderGeometry(1, 1, 1, n)), c.x, c.y, c.z, r, len, r, color, e.x, e.y, e.z);
  }
  quad(a, b, c, d, color, uv = [0, 0, 1, 1]) {
    const [p, q, r, s] = [a, b, c, d].map((v) => new THREE.Vector3(...v).applyMatrix4(this.offset));
    const n = q.clone().sub(p).cross(s.clone().sub(p)).normalize(), base = this.pos.length / 3;
    C.set(color);
    for (const v of [p, q, r, s]) { this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.col.push(C.r, C.g, C.b); }
    this.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }
  get empty() { return !this.idx.length; }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['uv', this.uv, 2]]) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    }
    g.setIndex(this.idx);
    return g;
  }
}
