// patches/performance-patch.js
class OptimizedTextureManager {
    constructor() { this.textures = new Map(); this.maxCacheSize = 50; }
    async loadTexture(url, maxDimension = 512) {
        if (this.textures.has(url)) return this.textures.get(url);
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                let w = img.width, h = img.height;
                if (w > maxDimension || h > maxDimension) {
                    const r = Math.min(maxDimension / w, maxDimension / h);
                    w *= r; h *= r; canvas.width = w; canvas.height = h;
                    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
                } else { canvas.width = w; canvas.height = h; canvas.getContext("2d").drawImage(img, 0, 0); }
                const t = canvas.toDataURL("image/webp", 0.8);
                this.textures.set(url, t);
                if (this.textures.size > this.maxCacheSize) this.textures.delete(this.textures.keys().next().value);
                resolve(t);
            };
            img.onerror = reject; img.src = url;
        });
    }
}
const textureManager = new OptimizedTextureManager();
let lastFrameTime = 0;
function optimizeGameLoop() {
    const now = performance.now();
    if (now - lastFrameTime < 16) { requestAnimationFrame(optimizeGameLoop); return; }
    lastFrameTime = now;
    requestAnimationFrame(optimizeGameLoop);
}
console.log("Performance Patch Loaded");