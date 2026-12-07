import * as THREE from 'three';

/** 参考图实测精准鲑鱼粉 RGB(249, 177, 170) */
export const RABBIT_SALMON_PINK = 0xf9b1aa;
export const RABBIT_OUTLINE_COLOR = 0x7c4347;

export interface JellySharedUniforms {
  uLightDir: { value: THREE.Vector3 };
  uBaseColor: { value: THREE.Color };
  uShadowColor: { value: THREE.Color };
  uHighlightColor: { value: THREE.Color };
  uRimColor: { value: THREE.Color };
  uRunPhase: { value: number };
  uRunAmp: { value: number };
  uEarWiggle: { value: number };
  uJiggle: { value: THREE.Vector3 };
  uPokePos: { value: THREE.Vector3 };
  uPokeStrength: { value: number };
  uPokeTime: { value: number };
  uGrabPos: { value: THREE.Vector3 };
  uGrabDelta: { value: THREE.Vector3 };
  uWhipBend: { value: THREE.Vector2 };
  uWhipStretch: { value: number };
}

export function createSharedJellyUniforms(): JellySharedUniforms {
  return {
    // 略偏高斜上光照，让果冻椭圆高光落在额头斜上方与后脑勺，完全避开五官区域
    uLightDir: { value: new THREE.Vector3(0.46, 0.98, 0.34).normalize() },
    uBaseColor: { value: new THREE.Color(RABBIT_SALMON_PINK) },
    uShadowColor: { value: new THREE.Color(0xe68482) },
    uHighlightColor: { value: new THREE.Color(0xffd2cc) },
    uRimColor: { value: new THREE.Color(0xfff0ee) },
    uRunPhase: { value: 0 },
    uRunAmp: { value: 0 },
    uEarWiggle: { value: 0 },
    uJiggle: { value: new THREE.Vector3(0, 0, 0) },
    uPokePos: { value: new THREE.Vector3(0, 1.1, 0.4) },
    uPokeStrength: { value: 0 },
    uPokeTime: { value: 0 },
    uGrabPos: { value: new THREE.Vector3(0, 1.1, 0.4) },
    uGrabDelta: { value: new THREE.Vector3(0, 0, 0) },
    uWhipBend: { value: new THREE.Vector2(0, 0) },
    uWhipStretch: { value: 0 },
  };
}

/** 共享的软体果冻顶点形变 GLSL（内核、果冻外壳、描边三层完全同步） */
const JELLY_DEFORM_GLSL = /* glsl */ `
  attribute vec4 aPartWeight;
  uniform float uRunPhase;
  uniform float uRunAmp;
  uniform float uEarWiggle;
  uniform vec3 uJiggle;
  uniform vec3 uPokePos;
  uniform float uPokeStrength;
  uniform float uPokeTime;
  uniform vec3 uGrabPos;
  uniform vec3 uGrabDelta;
  uniform vec2 uWhipBend;
  uniform float uWhipStretch;

  vec3 deformRabbitVertex(vec3 pos, vec3 norm) {
    vec3 p = pos;
    float armW = aPartWeight.x;
    float footW = aPartWeight.y;
    float earW = aPartWeight.z;
    float side = aPartWeight.w;

    // 1. 走动/潜行时无缝软体四肢与耳朵摆动
    float swing = sin(uRunPhase);
    p.z += footW * swing * side * 0.16 * uRunAmp;
    p.y += footW * max(0.0, -swing * side) * 0.07 * uRunAmp;
    p.z -= armW * swing * side * 0.13 * uRunAmp;
    p.y += armW * sin(uRunPhase * 2.0) * 0.028 * uRunAmp;

    // 2. 耳朵互动抖动
    p.x += earW * sin(uEarWiggle * 26.0) * 0.055 * min(uEarWiggle, 1.0) * side;
    p.z -= earW * abs(swing) * 0.035 * uRunAmp;

    // 3. 甩动兔肠：柔性脊柱二次弯曲 + 离心拉长（大幅度超级Q弹香肠甩动！）
    float hNorm = clamp(p.y / 2.2, 0.0, 1.0);
    float bend = hNorm * hNorm;
    p.y *= (1.0 + uWhipStretch);
    float slim = 1.0 / sqrt(max(0.38, 1.0 + uWhipStretch));
    p.x *= slim;
    p.z *= slim;
    p.x += (uJiggle.x + uWhipBend.x) * bend;
    p.z += (uJiggle.z + uWhipBend.y) * bend;
    p.y += uJiggle.y * hNorm;
    // 大幅弯曲时平滑弧形下沉（限制上限防止穿地）
    float bendMag = length(uWhipBend);
    p.y -= min(bendMag * bendMag * 0.14, 0.52) * bend;

    // 4. 捏捏模式：任意部位局部高斯抓捏拉扯（像揉捏硅胶/软糖）
    float grabLen = length(uGrabDelta);
    if (grabLen > 0.001) {
      float gd = distance(pos, uGrabPos);
      float influence = exp(-gd * gd * 3.8);
      p += uGrabDelta * influence;
    }

    // 5. 被戳波纹凹陷（以戳击点为中心扩散衰减的果冻涟漪）
    if (uPokeStrength > 0.001) {
      float d = distance(pos, uPokePos);
      float wave = -cos(d * 13.0 - uPokeTime * 18.0) * exp(-d * 3.2);
      p += norm * (wave * uPokeStrength * 0.085);
    }

    return p;
  }
`;

/**
 * 1. 不透明内核材质：
 *    - 二次元柔和 3 档卡通色阶（亮粉 / 精准鲑鱼粉 / 暖珊瑚暗部，绝不发灰）
 *    - 伪次表面暖红包裹透光
 *    - 正面平面投影五官（严格控制 39% 身体宽度、顶部往下 18% 位置）
 */
export function createJellyCoreMaterial(
  shared: JellySharedUniforms,
  faceTexture: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uFaceMap: { value: faceTexture },
    },
    vertexShader: /* glsl */ `
      ${JELLY_DEFORM_GLSL}
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying vec3 vLocalNormal;

      void main() {
        vLocalPos = position;
        vLocalNormal = normalize(normal);

        vec3 deformed = deformRabbitVertex(position, vLocalNormal);
        vec4 worldPos = modelMatrix * vec4(deformed, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * vLocalNormal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uBaseColor;
      uniform vec3 uShadowColor;
      uniform vec3 uHighlightColor;
      uniform vec3 uRimColor;
      uniform sampler2D uFaceMap;

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying vec3 vLocalNormal;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);

        // 包裹卡通光照（柔和不生硬，绝不发灰）
        float ndotl = dot(N, L);
        float wrap = ndotl * 0.5 + 0.5;

        // 2~3 档二次元卡通色阶
        float shadowStep = smoothstep(0.30, 0.44, wrap);
        float litStep = smoothstep(0.76, 0.88, wrap);

        vec3 col = mix(uShadowColor, uBaseColor, shadowStep);
        col = mix(col, uHighlightColor, litStep * 0.42);

        // 轻微背光透红（内部软糖暖感）
        float sss = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 2.5) * (1.0 - shadowStep) * 0.18;
        col += vec3(1.0, 0.48, 0.46) * sss;

        // 柔和内部边缘提亮
        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
        col = mix(col, uRimColor, fresnel * 0.22);

        // 正面平面投影五官（严格对齐实测数据：五官宽 ≈ 39% 身体宽，中心 y ≈ 1.54）
        if (vLocalPos.z > 0.08 && vLocalNormal.z > 0.18) {
          float faceBoxW = 0.785;
          float faceBoxH = 0.785;
          float faceCenterY = 1.535;
          vec2 faceUV = vec2(
            (vLocalPos.x / faceBoxW) + 0.5,
            ((vLocalPos.y - faceCenterY) / faceBoxH) + 0.5
          );
          if (faceUV.x >= 0.0 && faceUV.x <= 1.0 && faceUV.y >= 0.0 && faceUV.y <= 1.0) {
            vec4 faceSample = texture2D(uFaceMap, faceUV);
            col = mix(col, faceSample.rgb, faceSample.a);
          }
        }

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 2. 表层透光果冻外壳材质：
 *    - 沿法线微扩 0.022 形成晶莹薄壳
 *    - 正对镜头几乎全透（不糊五官），越靠近边缘越亮越不透（菲涅尔果冻膜）
 *    - 清晰的二次元椭圆果冻高光斑
 */
export function createJellyShellMaterial(shared: JellySharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uShellThickness: { value: 0.02 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${JELLY_DEFORM_GLSL}
      uniform float uShellThickness;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vec3 n = normalize(normal);
        vLocalPos = position;
        vec3 deformed = deformRabbitVertex(position, n) + n * uShellThickness;
        vec4 worldPos = modelMatrix * vec4(deformed, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * n);
        vViewDir = normalize(cameraPosition - worldPos.xyz);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uRimColor;
      uniform vec3 uBaseColor;

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        // 菲涅尔边缘透光：中心几乎全透，边缘泛晶莹果冻光泽
        float fresnel = pow(1.0 - ndotv, 2.35);

        // 清晰的动漫椭圆果冻高光（正面五官区域柔和衰减，绝不糊住眼睛）
        float specRaw = pow(clamp(dot(N, H), 0.0, 1.0), 46.0);
        float specBand = smoothstep(0.34, 0.46, specRaw);
        float faceDist = length(vec2((vLocalPos.x) * 1.15, (vLocalPos.y - 1.54) * 1.25));
        float faceProtect = vLocalPos.z > 0.1 ? smoothstep(0.24, 0.42, faceDist) : 1.0;
        specBand *= faceProtect;

        // 顶部柔和环境反光
        float topGlow = smoothstep(0.60, 0.94, N.y) * 0.24;

        // 边缘透光色（亮蜜桃果冻粉 -> 边缘纯白光）
        vec3 jellyEdgeCol = mix(uBaseColor * 1.15 + vec3(0.08, 0.02, 0.04), uRimColor, smoothstep(0.25, 0.85, fresnel));
        vec3 finalCol = mix(jellyEdgeCol, vec3(1.0, 0.99, 0.99), clamp(specBand * 0.92 + topGlow, 0.0, 1.0));

        float alpha = clamp(fresnel * 0.60 + specBand * 0.56 + topGlow * 0.30, 0.0, 0.85);
        if (alpha < 0.015) discard;

        gl_FragColor = vec4(finalCol, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 3. 柔和暖粉褐细描边（反向外壳法，与果冻形变完全同步）
 */
export function createJellyOutlineMaterial(shared: JellySharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uOutlineWidth: { value: 0.026 },
      uOutlineColor: { value: new THREE.Color(RABBIT_OUTLINE_COLOR) },
    },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      ${JELLY_DEFORM_GLSL}
      uniform float uOutlineWidth;

      void main() {
        vec3 n = normalize(normal);
        vec3 deformed = deformRabbitVertex(position, n) + n * uOutlineWidth;
        vec4 worldPos = modelMatrix * vec4(deformed, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uOutlineColor;

      void main() {
        gl_FragColor = vec4(uOutlineColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 给尾巴、饰品和跑酷道具使用的统一二次元果冻材质（卡通色阶 + 菲涅尔边缘透光 + 动漫高光）
 */
export function createSimpleJellyToonMaterial(colorHex: number, shadowHex?: number): THREE.ShaderMaterial {
  const base = new THREE.Color(colorHex);
  const shadow = shadowHex
    ? new THREE.Color(shadowHex)
    : base.clone().offsetHSL(-0.015, 0.08, -0.14);
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightDir: { value: new THREE.Vector3(0.46, 0.98, 0.34).normalize() },
      uBaseColor: { value: base },
      uShadowColor: { value: shadow },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normalize(normal));
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uBaseColor;
      uniform vec3 uShadowColor;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float wrap = dot(N, L) * 0.5 + 0.5;
        float stepLit = smoothstep(0.32, 0.48, wrap);
        vec3 col = mix(uShadowColor, uBaseColor, stepLit);

        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
        float spec = smoothstep(0.36, 0.48, pow(clamp(dot(N, H), 0.0, 1.0), 38.0));
        col = mix(col, vec3(1.0, 0.97, 0.97), fresnel * 0.34 + spec * 0.46);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * 给任意卡通网格添加柔和的二次元反向外壳描边（用于静态道具、树、金币等）
 */
export function addToonOutline(
  mesh: THREE.Mesh,
  thickness = 0.014,
  colorHex = RABBIT_OUTLINE_COLOR
): void {
  const outlineMat = new THREE.ShaderMaterial({
    uniforms: {
      uWidth: { value: thickness },
      uColor: { value: new THREE.Color(colorHex) },
    },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      uniform float uWidth;
      void main() {
        vec3 pos = position + normalize(normal) * uWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.renderOrder = 1;
  mesh.add(outline);
}

/**
 * 共享软体形变场函数（供衣服、饰品、尾巴使用，在兔子局部坐标系下执行与身体完全一致的
 * 抓捏拉扯、甩动兔肠弯曲拉伸、弹簧晃动与被戳波纹，实现像素级贴身蒙皮效果！）
 */
const ACCESSORY_DEFORM_GLSL = /* glsl */ `
  uniform float uRunPhase;
  uniform float uRunAmp;
  uniform vec3 uJiggle;
  uniform vec3 uPokePos;
  uniform float uPokeStrength;
  uniform float uPokeTime;
  uniform vec3 uGrabPos;
  uniform vec3 uGrabDelta;
  uniform vec2 uWhipBend;
  uniform float uWhipStretch;
  uniform mat4 uBodyInvMatrix;
  uniform mat4 uBodyMatrix;

  vec3 deformAccessoryWorld(vec3 worldPos, vec3 worldNorm) {
    // 1. 转回兔子 bodyPivot 局部坐标
    vec3 pBody = (uBodyInvMatrix * vec4(worldPos, 1.0)).xyz;
    vec3 nBody = normalize(mat3(uBodyInvMatrix) * worldNorm);
    vec3 origBody = pBody;

    // 1.5 手臂摆动同步（袖子与兔手共享完全相同的权重与摆动公式，走路时严丝合缝！）
    float side = origBody.x >= 0.0 ? 1.0 : -1.0;
    float armMaskX = clamp((abs(origBody.x) - 0.39) / 0.14, 0.0, 1.0);
    float armMaskY = 1.0 - clamp(abs(origBody.y - 1.12) / 0.24, 0.0, 1.0);
    float armW = armMaskX * armMaskY;
    float swing = sin(uRunPhase);
    pBody.z -= armW * swing * side * 0.13 * uRunAmp;
    pBody.y += armW * sin(uRunPhase * 2.0) * 0.028 * uRunAmp;

    // 2. 与身体完全一致的甩动兔肠弯曲 + 离心拉伸
    float hNorm = clamp(pBody.y / 2.2, 0.0, 1.0);
    float bend = hNorm * hNorm;
    pBody.y *= (1.0 + uWhipStretch);
    float slim = 1.0 / sqrt(max(0.38, 1.0 + uWhipStretch));
    pBody.x *= slim;
    pBody.z *= slim;
    pBody.x += (uJiggle.x + uWhipBend.x) * bend;
    pBody.z += (uJiggle.z + uWhipBend.y) * bend;
    pBody.y += uJiggle.y * hNorm;
    float bendMag = length(uWhipBend);
    pBody.y -= min(bendMag * bendMag * 0.14, 0.52) * bend;

    // 3. 捏捏模式：与身体完全一致的高斯局部抓捏拉扯
    float grabLen = length(uGrabDelta);
    if (grabLen > 0.001) {
      float gd = distance(origBody, uGrabPos);
      float influence = exp(-gd * gd * 3.8);
      pBody += uGrabDelta * influence;
    }

    // 4. 被戳波纹同步凹陷
    if (uPokeStrength > 0.001) {
      float d = distance(origBody, uPokePos);
      float wave = -cos(d * 13.0 - uPokeTime * 18.0) * exp(-d * 3.2);
      pBody += nBody * (wave * uPokeStrength * 0.085);
    }

    // 5. 变回世界坐标
    return (uBodyMatrix * vec4(pBody, 1.0)).xyz;
  }
`;

export interface AccessoryDeformMatrices {
  uBodyMatrix: { value: THREE.Matrix4 };
  uBodyInvMatrix: { value: THREE.Matrix4 };
}

/**
 * 贴身软体果冻材质：衣服、领结、眼镜、帽子、尾巴随兔子抓捏/甩动 100% 同步变形
 * 支持可选纹理贴图（如病号服蓝白竖条纹）
 */
export function createDeformableAccessoryMaterial(
  shared: JellySharedUniforms,
  matrices: AccessoryDeformMatrices,
  colorHex: number,
  shadowHex?: number,
  map?: THREE.Texture
): THREE.ShaderMaterial {
  const base = new THREE.Color(colorHex);
  const shadow = shadowHex
    ? new THREE.Color(shadowHex)
    : base.clone().offsetHSL(-0.015, 0.08, -0.14);

  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      ...matrices,
      uAccBaseColor: { value: base },
      uAccShadowColor: { value: shadow },
      uHasMap: { value: map ? 1.0 : 0.0 },
      uAccMap: { value: map ?? null },
    },
    vertexShader: /* glsl */ `
      ${ACCESSORY_DEFORM_GLSL}
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec4 wPos = modelMatrix * vec4(position, 1.0);
        vec3 wNorm = normalize(mat3(modelMatrix) * normalize(normal));
        vec3 deformedWorld = deformAccessoryWorld(wPos.xyz, wNorm);

        vWorldNormal = wNorm;
        vViewDir = normalize(cameraPosition - deformedWorld);
        gl_Position = projectionMatrix * viewMatrix * vec4(deformedWorld, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uAccBaseColor;
      uniform vec3 uAccShadowColor;
      uniform float uHasMap;
      uniform sampler2D uAccMap;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        vec3 baseCol = uAccBaseColor;
        vec3 shadowCol = uAccShadowColor;
        if (uHasMap > 0.5) {
          vec3 tex = texture2D(uAccMap, vUv).rgb;
          baseCol *= tex;
          shadowCol = baseCol * vec3(0.84, 0.86, 0.92);
        }

        float wrap = dot(N, L) * 0.5 + 0.5;
        float stepLit = smoothstep(0.32, 0.48, wrap);
        vec3 col = mix(shadowCol, baseCol, stepLit);

        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
        float spec = smoothstep(0.36, 0.48, pow(clamp(dot(N, H), 0.0, 1.0), 38.0));
        col = mix(col, vec3(1.0, 0.97, 0.97), fresnel * 0.28 + spec * 0.38);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** 与贴身软体饰品同步变形的细描边 */
export function addDeformableToonOutline(
  mesh: THREE.Mesh,
  shared: JellySharedUniforms,
  matrices: AccessoryDeformMatrices,
  thickness = 0.013,
  colorHex = RABBIT_OUTLINE_COLOR
): void {
  const outlineMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      ...matrices,
      uWidth: { value: thickness },
      uColor: { value: new THREE.Color(colorHex) },
    },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      ${ACCESSORY_DEFORM_GLSL}
      uniform float uWidth;
      void main() {
        vec3 n = normalize(normal);
        vec4 wPos = modelMatrix * vec4(position + n * uWidth, 1.0);
        vec3 wNorm = normalize(mat3(modelMatrix) * n);
        vec3 deformedWorld = deformAccessoryWorld(wPos.xyz, wNorm);
        gl_Position = projectionMatrix * viewMatrix * vec4(deformedWorld, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.renderOrder = 1;
  mesh.add(outline);
}
