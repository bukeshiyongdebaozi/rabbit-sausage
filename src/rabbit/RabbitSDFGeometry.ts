import * as THREE from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

/** 圆角线段（胶囊）SDF */
function sdCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
}

/** 圆角锥形胶囊 SDF（用于扁三角小鳍手与厚耳朵） */
function sdRoundCone(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;

  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const x2x = pax * l2 - bax * y;
  const x2y = pay * l2 - bay * y;
  const x2z = paz * l2 - baz * y;
  const x2 = x2x * x2x + x2y * x2y + x2z * x2z;
  const y2 = y * y * l2;
  const z2 = z * z * l2;

  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) {
    return Math.sqrt(x2 + z2) * il2 - r2;
  }
  if (Math.sign(y) * a2 * y2 < k) {
    return Math.sqrt(x2 + y2) * il2 - r1;
  }
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

/**
 * 肥美兔子的一体化 SDF（世界单位：脚底 y ≈ 0，耳尖 y ≈ 2.20，身体最大半宽 rx ≈ 0.455）
 * 严格对照参考图像素实测比例：
 * - 总高 2.20（对应参考图 929px）
 * - 耳朵 y ∈ [1.80, 2.20]，两耳短厚紧挨，略外撇
 * - 身体 y ∈ [0.10, 1.85]，上圆润半球、下柔和蛋形微收
 * - 扁三角小鳍手 y ∈ [1.02, 1.24]，从侧腰向外下方探出
 * - 底部小脚 y ∈ [0.00, 0.14]，紧靠身体底部微微露出
 */
export function evaluateRabbitSDF(x: number, y: number, z: number): number {
  // 1. 身体主干：完全 C² 连续平滑的抱枕/蛋形胶囊（彻底消除分段阶跃凸起）
  const bodyCenterY = clamp(y, 0.52, 1.38);
  // 从中上部 (y=1.38) 向下柔和微收，向上自然收拢成光滑圆顶
  const tDown = clamp((1.38 - y) / 1.28, 0, 1);
  const rxScale = 1.0 - 0.11 * tDown * tDown;
  const rzScale = 0.85 * rxScale;

  const sx = x / rxScale;
  const sz = z / rzScale;
  const dyBody = y - bodyCenterY;
  const dBody = (Math.sqrt(sx * sx + dyBody * dyBody + sz * sz) - 0.455) * 0.92;

  // 2. 两只并在一起、短而厚的耳朵（略微压扁前后）
  const earZ = z * 1.48;
  const dEarL =
    sdRoundCone(x, y, earZ, -0.105, 1.80, 0.0, -0.118, 2.11, 0.0, 0.098, 0.088) / 1.18;
  const dEarR =
    sdRoundCone(x, y, earZ, 0.105, 1.80, 0.0, 0.118, 2.11, 0.0, 0.098, 0.088) / 1.18;
  // 两耳紧密相依，中间保留一道清晰的凹缝
  const dEars = smin(dEarL, dEarR, 0.028);

  // 3. 两侧稍长圆润的小肉手（自然外垂，穿女仆裙/管家服更有型）
  const armZ = (z - 0.02) * 1.45;
  const dArmL =
    sdRoundCone(x, y, armZ, -0.37, 1.21, 0.0, -0.605, 0.985, 0.0, 0.098, 0.054) / 1.22;
  const dArmR =
    sdRoundCone(x, y, armZ, 0.37, 1.21, 0.0, 0.605, 0.985, 0.0, 0.098, 0.054) / 1.22;
  const dArms = Math.min(dArmL, dArmR);

  // 4. 底部一对很小很萌的小脚（几乎贴在一起，刚探出身体底部）
  const dFootL = sdCapsule(x, y, z, -0.118, 0.16, 0.01, -0.132, 0.068, 0.025, 0.066);
  const dFootR = sdCapsule(x, y, z, 0.118, 0.16, 0.01, 0.132, 0.068, 0.025, 0.066);
  const dFeet = Math.min(dFootL, dFootR);

  // 5. 平滑融合成一整块无缝毛绒/果冻体
  let d = smin(dBody, dEars, 0.068);
  d = smin(d, dArms, 0.075);
  d = smin(d, dFeet, 0.048);

  // 6. 耳根正面中心一道极浅的捏褶凹陷（还原毛绒缝线）
  const creaseDist = Math.sqrt(
    (x * 2.2) ** 2 + ((y - 1.835) * 3.0) ** 2 + ((z - 0.16) * 1.4) ** 2
  );
  if (creaseDist < 0.22) {
    const t = 1 - creaseDist / 0.22;
    d += 0.016 * t * t;
  }

  return d;
}

/** 用 SDF 解析中心差分计算高度光滑的表面法线 */
function computeSDFNormal(x: number, y: number, z: number): [number, number, number] {
  const eps = 0.004;
  const nx = evaluateRabbitSDF(x + eps, y, z) - evaluateRabbitSDF(x - eps, y, z);
  const ny = evaluateRabbitSDF(x, y + eps, z) - evaluateRabbitSDF(x, y - eps, z);
  const nz = evaluateRabbitSDF(x, y, z + eps) - evaluateRabbitSDF(x, y, z - eps);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * 一次性用 MarchingCubes 提取肥美兔子一体化无缝网格
 * 并附加平滑 SDF 法线与局部软体摆动权重属性 aPartWeight
 */
export function buildRabbitSDFGeometry(resolution = 68): THREE.BufferGeometry {
  const dummyMat = new THREE.MeshBasicMaterial();
  const mc = new MarchingCubes(resolution, dummyMat, false, false, 120000);
  mc.isolation = 0;

  // 各向同性映射：MarchingCubes 坐标 [-1, 1]^3 -> 世界坐标
  const halfExtent = 1.24;
  const centerY = 1.10;
  const size = resolution;
  const size2 = size * size;
  const field = mc.field;

  for (let iz = 0; iz < size; iz++) {
    const mz = (iz / size) * 2 - 1;
    const wz = mz * halfExtent;
    const zOff = iz * size2;
    for (let iy = 0; iy < size; iy++) {
      const my = (iy / size) * 2 - 1;
      const wy = centerY + my * halfExtent;
      const yzOff = zOff + iy * size;
      for (let ix = 0; ix < size; ix++) {
        const mx = (ix / size) * 2 - 1;
        const wx = mx * halfExtent;
        // 边界强制外部，防止等值面触边破洞
        if (ix === 0 || iy === 0 || iz === 0 || ix === size - 1 || iy === size - 1 || iz === size - 1) {
          field[yzOff + ix] = -1;
        } else {
          field[yzOff + ix] = -evaluateRabbitSDF(wx, wy, wz);
        }
      }
    }
  }

  mc.update();
  const count = mc.count;
  const rawPos = mc.positionArray;

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const partWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    // 变换到世界坐标
    const wx = rawPos[i * 3] * halfExtent;
    const wy = centerY + rawPos[i * 3 + 1] * halfExtent;
    const wz = rawPos[i * 3 + 2] * halfExtent;
    positions[i * 3] = wx;
    positions[i * 3 + 1] = wy;
    positions[i * 3 + 2] = wz;

    // 解析法线（彻底消除体素阶梯感，边缘光与描边极致顺滑）
    const [nx, ny, nz] = computeSDFNormal(wx, wy, wz);
    normals[i * 3] = nx;
    normals[i * 3 + 1] = ny;
    normals[i * 3 + 2] = nz;

    // 软体局部动画权重：
    // x: 手部摆动权重  y: 脚部摆动权重  z: 耳朵摆动权重  w: 左右符号 (-1 / +1)
    const side = wx >= 0 ? 1 : -1;
    const armMaskX = clamp((Math.abs(wx) - 0.39) / 0.14, 0, 1);
    const armMaskY = 1 - clamp(Math.abs(wy - 1.12) / 0.22, 0, 1);
    const armWeight = armMaskX * armMaskY;

    const footWeight = clamp((0.20 - wy) / 0.16, 0, 1);
    const earWeight = clamp((wy - 1.78) / 0.36, 0, 1);

    partWeights[i * 4] = armWeight;
    partWeights[i * 4 + 1] = footWeight;
    partWeights[i * 4 + 2] = earWeight;
    partWeights[i * 4 + 3] = side;
  }

  mc.geometry.dispose();
  dummyMat.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('aPartWeight', new THREE.BufferAttribute(partWeights, 4));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  return geo;
}
