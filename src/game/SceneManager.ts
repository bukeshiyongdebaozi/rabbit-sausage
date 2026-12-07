import * as THREE from 'three';

export type CameraMode = 'home' | 'edit_fp' | 'squish' | 'wardrobe';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;

  private mode: CameraMode = 'home';
  private readonly desiredPos = new THREE.Vector3(4.5, 5.5, 9.5);
  private readonly desiredLookAt = new THREE.Vector3(0, 1.1, 0);
  private readonly currentLookAt = new THREE.Vector3(0, 1.1, 0);

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = this.createAnimeSkyTexture();
    this.scene.fog = new THREE.Fog(0xdff2ff, 28, 75);

    this.camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / window.innerHeight,
      0.1,
      140
    );
    this.camera.position.copy(this.desiredPos);
    this.camera.lookAt(this.currentLookAt);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // 关闭 ACES 色调映射，直接准确输出二次元 sRGB 明亮色阶
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.setupLights();
    window.addEventListener('resize', this.handleResize);
  }

  private createAnimeSkyTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#7cc8ff');
    grad.addColorStop(0.55, '#c2e6ff');
    grad.addColorStop(0.85, '#ebf6ff');
    grad.addColorStop(1.0, '#fff0f3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xc9e0f5, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff9f0, 1.15);
    sun.position.set(10, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 55;
    const d = 14;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xffdfe6, 0.42);
    fill.position.set(-8, 6, 8);
    this.scene.add(fill);
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public update(
    dt: number,
    target: THREE.Vector3,
    orbitYaw: number,
    orbitPitch: number,
    orbitDist: number,
    fpPos?: THREE.Vector3,
    fpYaw = 0,
    fpPitch = 0
  ): void {
    const safeDt = Math.min(dt, 0.05);

    if (this.mode === 'edit_fp' && fpPos) {
      // MC 第一人称创造模式：零延迟精准跟手视角
      this.camera.position.copy(fpPos);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = fpYaw;
      this.camera.rotation.x = fpPitch;
      this.camera.rotation.z = 0;
      return;
    }

    if (this.mode === 'home') {
      const lookY = target.y + 1.05;
      const horiz = Math.cos(orbitPitch) * orbitDist;
      const vert = Math.sin(orbitPitch) * orbitDist;
      this.desiredPos.set(
        target.x + Math.sin(orbitYaw) * horiz,
        lookY + vert,
        target.z + Math.cos(orbitYaw) * horiz
      );
      this.desiredLookAt.set(target.x, lookY, target.z);
    } else if (this.mode === 'squish') {
      this.desiredPos.set(target.x, target.y + 1.48, target.z + 4.15);
      this.desiredLookAt.set(target.x, target.y + 1.15, target.z);
    } else {
      const isNarrow = window.innerWidth < 768;
      if (isNarrow) {
        this.desiredPos.set(target.x, target.y + 1.9, target.z + 4.9);
        this.desiredLookAt.set(target.x, target.y + 0.8, target.z);
      } else {
        this.desiredPos.set(target.x + 0.85, target.y + 1.65, target.z + 4.4);
        this.desiredLookAt.set(target.x + 0.52, target.y + 1.18, target.z);
      }
    }

    const lerpRate = Math.min(safeDt * 7.5, 1);
    this.camera.position.lerp(this.desiredPos, lerpRate);
    this.currentLookAt.lerp(this.desiredLookAt, lerpRate);
    this.camera.lookAt(this.currentLookAt);
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };
}
