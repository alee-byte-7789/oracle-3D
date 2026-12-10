// MapLibre custom 3D layer that draws every vehicle as a real three.js model.
// Shares MapLibre's WebGL context and depth buffer, so buildings and terrain occlude cars correctly.
// Scene units: metres, +X east, +Y north, +Z up, origin re-centred on the camera every frame
// (keeps float precision high at street level).

import * as THREE from "three";
import * as maplibregl from "maplibre-gl";
import { createModel } from "./models3d";

export const VEHICLE_LAYER_ID = "vehicles-3d";

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class VehicleLayer {
  constructor(map) {
    this.id = VEHICLE_LAYER_ID;
    this.type = "custom";
    this.renderingMode = "3d";
    this.map = map;
    this.items = new Map();
    this.night = true;
    this.visible = true;
    this.scene = new THREE.Scene();
    this.fxScene = new THREE.Scene(); // ground light (beacon glow, headlight pools), drawn under the cars
    this.camera = new THREE.Camera();
    this.hemi = new THREE.HemisphereLight(0xdfe9ff, 0x2a2d33, 1.4);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.8);
    this.sun.position.set(-0.5, -0.7, 1.4);
    this.scene.add(this.hemi, this.sun);
    this.glowTex = glowTexture();
    this.glowGeo = new THREE.PlaneGeometry(1, 1);
    this.ringGeo = new THREE.RingGeometry(0.62, 0.78, 48);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.9, depthWrite: false });
    this._m = new THREE.Matrix4();
    this._l = new THREE.Matrix4();
    this.setTheme("night");
  }

  // ------------------------------------------------------------------ MapLibre hooks
  onAdd(map, gl) {
    this.map = map;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      this.renderer.autoClear = false;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
  }

  onRemove() {}

  /** Re-attach after a style swap (theme change). */
  attach() {
    if (this.map.getLayer(this.id)) return;
    this.map.addLayer(this);
  }

  render(gl, args) {
    if (!this.visible || !this.items.size || !this.renderer) return;
    const map = this.map;
    const center = map.getCenter();
    const o = maplibregl.MercatorCoordinate.fromLngLat(center, 0);
    const s = o.meterInMercatorCoordinateUnits();
    const terrain = map.getTerrain?.();
    const now = performance.now();
    const scale = this._exaggeration();
    const zoom = map.getZoom();
    const flashOn = Math.floor(now / 140) % 2;
    const strobe = Math.floor(now / 70) % 6 < 2;

    for (const it of this.items.values()) {
      const mc = maplibregl.MercatorCoordinate.fromLngLat(it.lngLat, 0);
      const elev = terrain ? map.queryTerrainElevation(it.lngLat) || 0 : 0;
      it.group.position.set((mc.x - o.x) / s, -(mc.y - o.y) / s, elev);
      it.group.rotation.z = (-it.bearing * Math.PI) / 180;
      it.group.scale.setScalar(scale * it.scale);
      it.group.visible = it.visible && !(it.parked && zoom < 14.2); // parked units only up close
      it.fx.position.copy(it.group.position);
      it.fx.rotation.z = it.group.rotation.z;
      it.fx.scale.copy(it.group.scale);
      it.fx.visible = it.visible;
      it.ring.visible = it.selected;
      // emergency lights
      const live = it.flashing;
      for (const f of it.group.userData.flashers) {
        const on = live && (f.userData.flash === flashOn) !== strobe;
        f.material.emissiveIntensity = live ? (on ? 5 : 0.25) : 0.35;
      }
      if (it.glow) {
        it.glow.visible = live;
        if (live) it.glow.material.color.setHex(flashOn ? it.glowColors[0] : it.glowColors[1]);
      }
      if (it.beam) it.beam.visible = this.night && !it.parked;
    }

    this._m.fromArray(args.defaultProjectionData.mainMatrix);
    this._l.makeTranslation(o.x, o.y, o.z).scale(new THREE.Vector3(s, -s, s));
    this.camera.projectionMatrix.copy(this._m).multiply(this._l);
    this.renderer.resetState();
    this.renderer.render(this.fxScene, this.camera);
    this.renderer.render(this.scene, this.camera);
    if ([...this.items.values()].some((i) => i.flashing)) map.triggerRepaint();
  }

  // ------------------------------------------------------------------ public API
  /** Size multiplier so vehicles stay readable when zoomed out (1 = true size). */
  _exaggeration() {
    const z = this.map.getZoom();
    return Math.min(10, Math.max(1, 2 ** (19.1 - z)));
  }

  add(id, type, { lngLat, bearing = 0, flashing = false, parked = false, glow = null, scale = 1 } = {}) {
    this.remove(id);
    const group = createModel(type);
    const { L, W } = group.userData.dims;
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    ring.scale.setScalar(Math.max(L, W) * 0.85);
    ring.position.z = 0.05;
    ring.visible = false;
    group.add(ring);
    const fx = new THREE.Group();
    let glowMesh = null;
    if (glow) {
      glowMesh = new THREE.Mesh(
        this.glowGeo,
        new THREE.MeshBasicMaterial({ map: this.glowTex, color: glow[0], transparent: true, opacity: 0.75, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })
      );
      glowMesh.scale.set(L * 2.4, L * 2.4, 1);
      glowMesh.position.z = 0.06;
      fx.add(glowMesh);
    }
    // headlight pool on the road ahead (night only)
    const beam = new THREE.Mesh(
      this.glowGeo,
      new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0xfff1c4, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })
    );
    beam.scale.set(W * 2.6, W * 4.2, 1);
    beam.position.set(0, L / 2 + W * 1.9, 0.05);
    fx.add(beam);
    this.scene.add(group);
    this.fxScene.add(fx);
    this.items.set(id, { id, type, group, fx, ring, glow: glowMesh, glowColors: glow || [], beam, lngLat: lngLat || [0, 0], bearing, flashing, parked, selected: false, visible: true, scale });
    this.map.triggerRepaint();
  }

  update(id, props) {
    const it = this.items.get(id);
    if (!it) return;
    Object.assign(it, props);
  }

  has(id) {
    return this.items.has(id);
  }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    this.scene.remove(it.group);
    this.fxScene.remove(it.fx);
    it.group.userData.flashers.forEach((f) => f.material.dispose());
    it.glow?.material.dispose();
    it.beam?.material.dispose();
    this.items.delete(id);
    this.map.triggerRepaint();
  }

  clear(prefix = "") {
    for (const id of [...this.items.keys()]) if (String(id).startsWith(prefix)) this.remove(id);
  }

  setVisible(on) {
    this.visible = on;
    this.map.triggerRepaint();
  }

  setTheme(theme) {
    this.night = theme !== "day";
    if (this.night) {
      this.hemi.color.setHex(0xd6e0ff);
      this.hemi.groundColor.setHex(0x30343d);
      this.hemi.intensity = 2.1;
      this.sun.color.setHex(0xdfe6ff);
      this.sun.intensity = 1.5;
    } else {
      this.hemi.color.setHex(0xffffff);
      this.hemi.groundColor.setHex(0x6b6f76);
      this.hemi.intensity = 1.7;
      this.sun.color.setHex(0xfff3e0);
      this.sun.intensity = 2.3;
    }
    this.map?.triggerRepaint();
  }
}
