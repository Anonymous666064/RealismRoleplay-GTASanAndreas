// assets/worlds/nyc-loader.js - Three.js NYC Integration with Culling
class NYCLoader {
    constructor(scene, player, assetManager) {
        this.scene = scene;
        this.player = player;
        this.assetManager = assetManager;
        this.nycCenter = { x: 451.34, y: -2969.32, z: 0 };
        this.baseURL = "assets/worlds/nyc/";
        this.bridgeTexture = null; 
    }
    async init() {
        console.log("[NYC] Initializing New York City World...");
        await this.loadBridgeAssets();
        this.generateBridge();
        await this.loadNYCAssets();
        console.log("[NYC] World Loaded Successfully.");
    }
    async loadBridgeAssets() {
        const loader = new THREE.TextureLoader();
        return new Promise((resolve) => {
            loader.load("assets/textures/sa_road_asphalt.png", (tex) => {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
                tex.repeat.set(10, 1);
                this.bridgeTexture = tex;
                resolve();
            });
        });
    }
    generateBridge() {
        if (!this.bridgeTexture) return;
        const startPos = { x: 0, y: 0, z: 0 };
        const endPos = this.nycCenter;
        const length = Math.sqrt(Math.pow(endPos.x - startPos.x, 2) + Math.pow(endPos.y - startPos.y, 2));
        const geometry = new THREE.PlaneGeometry(length, 16);
        const material = new THREE.MeshStandardMaterial({ map: this.bridgeTexture, roughness: 0.8 });
        const bridge = new THREE.Mesh(geometry, material);
        bridge.position.set((startPos.x + endPos.x) / 2, (startPos.y + endPos.y) / 2, 5);
        bridge.rotation.z = Math.atan2(endPos.y - startPos.y, endPos.x - startPos.x);
        this.scene.add(bridge);
    }
    async loadNYCAssets() {
        const gltfLoader = new THREE.GLTFLoader();
        try {
            const response = await fetch(this.baseURL + "manifest.json");
            const manifest = await response.json();
            for (const asset of manifest.buildings || []) {
                const url = `${this.baseURL}${asset.file}`;
                const gltf = await new Promise((res, rej) => gltfLoader.load(url, res, undefined, rej));
                const model = gltf.scene.clone();
                model.position.set(this.nycCenter.x + (Math.random() * 400 - 200), this.nycCenter.y + (Math.random() * 400 - 200), this.nycCenter.z);
                model.traverse((child) => { if (child.isMesh) { child.frustumCulled = true; child.geometry.computeBoundingSphere(); } });
                this.scene.add(model);
                if (this.assetManager) this.assetManager.registerAsset(model, "nyc");
            }
        } catch (err) { console.warn("[NYC] Failed to load assets:", err); }
    }
}
window.NYCLoader = NYCLoader;