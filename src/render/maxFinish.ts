import * as THREE from 'three';

// A field-centre reflection probe is independent of the player's camera. The
// narrow HDR sources reflect as travelling highlights as the driver turns.
export function maxArenaFinish(scene: THREE.Scene, renderer: THREE.WebGLRenderer, field: THREE.Group) {
  const original = scene.environment;
  let reflection: THREE.WebGLRenderTarget | undefined;
  const side = new THREE.DirectionalLight(0xffd5a4, .52);
  side.position.set(3,-1.9,4);
  const rim = new THREE.DirectionalLight(0xc6dfff,.64);
  rim.position.set(-2,1.9,3.9);
  scene.add(side,rim);
  const surfaces = new Map<THREE.MeshPhysicalMaterial, [number,number]>();
  field.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (/^goal:(red|blue)-L/.test(mesh.name) && mesh.material instanceof THREE.MeshPhysicalMaterial)
      surfaces.set(mesh.material,[mesh.material.clearcoat,mesh.material.clearcoatRoughness]);
  });
  return (enabled:boolean) => {
    side.visible = rim.visible = enabled;
    if (enabled && !reflection) {
      const lights = new THREE.Group();
      const strip = new THREE.BoxGeometry(1.4,.10,.04);
      const warm = new THREE.MeshBasicMaterial({color:new THREE.Color(8,6.8,5.3)});
      const cool = new THREE.MeshBasicMaterial({color:new THREE.Color(5.7,6.9,8)});
      for (const y of [-1.9,1.9]) for (const x of [-2,0,2]) {
        const light = new THREE.Mesh(strip,y < 0 ? warm : cool);
        light.position.set(x,y,3.8); lights.add(light);
      }
      scene.add(lights);
      const match=scene.getObjectByName('match'), visible=match?.visible;
      if(match) match.visible=false;
      const generator = new THREE.PMREMGenerator(renderer);
      try {
        reflection=generator.fromScene(scene,0,.04,35,{size:256,position:new THREE.Vector3(0,0,.45)});
      } finally {
        if(match) match.visible=visible!;
        lights.removeFromParent(); strip.dispose(); warm.dispose(); cool.dispose(); generator.dispose();
      }
    }
    scene.environment = enabled ? reflection!.texture : original;
    scene.environmentIntensity = enabled ? .95 : .53;
    for(const [mat,[coat,rough]] of surfaces) {
      mat.clearcoat = enabled ? Math.min(1,coat+.15) : coat;
      mat.clearcoatRoughness = enabled ? .16 : rough;
    }
  };
}
