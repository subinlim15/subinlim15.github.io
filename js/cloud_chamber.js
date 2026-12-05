class CloudChamber {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.particles = [];
        this.animationFrame = null;
        this.isActive = false;
        this.lastDecayTime = 0;
        this.mouseX = -1000;
        this.mouseY = -1000;
        this.listenersBound = false;

        // Bind handlers once to avoid per-frame closures and allow clean removal
        this._boundLoop = this.updateAndDraw.bind(this);
        this._boundTrackMouse = (e) => {
            if (!this.isActive) return;
            this.mouseX = e.clientX || (e.touches && e.touches[0].clientX) || -1000;
            this.mouseY = e.clientY || (e.touches && e.touches[0].clientY) || -1000;
        };
        this._boundResetMouse = () => {
            this.mouseX = -1000;
            this.mouseY = -1000;
        };
        this._boundResize = () => {
            if (this.isActive) this.resize();
        };

        this.init();
    }

    init() {
        this.canvas = document.getElementById('cloud-chamber-canvas');
        if (!this.canvas) return;

        this.ctx = this.canvas.getContext('2d');
        this.resize();
        this.mouseX = -1000;
        this.mouseY = -1000;

        if (!this.listenersBound) {
            window.addEventListener('mousemove', this._boundTrackMouse, { passive: true });
            window.addEventListener('touchmove', this._boundTrackMouse, { passive: true });
            window.addEventListener('mouseleave', this._boundResetMouse);
            window.addEventListener('touchend', this._boundResetMouse);
            window.addEventListener('resize', this._boundResize);
            this.listenersBound = true;
        }

        this.start();
    }

    resize() {
        if (!this.canvas) return;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }

    spawnParticle() {
        if (!this.canvas) return;

        const isCosmic = Math.random() > 0.7;
        const x = Math.random() * this.canvas.width;
        const y = Math.random() * this.canvas.height;
        const angle = Math.random() * Math.PI * 2;
        const speed = isCosmic ? 4 + Math.random() * 1.5 : 0.6 + Math.random() * 0.9;
        const charge = Math.random() > 0.5 ? 1 : -1;
        const maxLength = Math.ceil(isCosmic ? 25 + Math.random() * 25 : 10 + Math.random() * 15);

        const hx = new Float32Array(maxLength);
        const hy = new Float32Array(maxLength);
        hx[0] = x;
        hy[0] = y;

        this.particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            charge,
            life: 1.0,
            decayRate: isCosmic ? 0.009 : 0.02 + Math.random() * 0.02,
            hx,
            hy,
            len: 1,
            isFlying: true,
            maxLength
        });
    }

    updateAndDraw() {
        if (!this.isActive) return;
        this.animationFrame = requestAnimationFrame(this._boundLoop);

        if (document.hidden || !this.ctx) return;

        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        const now = Date.now();
        const canSpawn = !this.lastDecayTime || (now - this.lastDecayTime >= 1000);
        if (canSpawn && Math.random() < 0.15 && this.particles.length < 5) {
            this.spawnParticle();
        }

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const rgb = isDark ? '180, 200, 255' : '80, 100, 140';
        const alphaScale = isDark ? 0.4 : 0.8;
        const hasMouse = this.mouseX > -1000 && this.mouseY > -1000;

        this.ctx.lineWidth = 1.5;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';

        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];

            if (p.isFlying) {
                if (hasMouse) {
                    const dx = this.mouseX - p.x;
                    const dy = this.mouseY - p.y;
                    const dist2 = dx * dx + dy * dy;
                    const r3 = Math.pow(dist2 + 3600, 1.5); // zDepth = 60 -> 3600
                    const bStrength = 100000 / r3;

                    const curveForce = p.charge * bStrength;
                    const cosF = Math.cos(curveForce);
                    const sinF = Math.sin(curveForce);
                    const newVx = p.vx * cosF - p.vy * sinF;
                    const newVy = p.vx * sinF + p.vy * cosF;

                    const radiationLoss = Math.max(0.6, 1 - 0.15 * bStrength * bStrength);
                    p.vx = newVx * radiationLoss;
                    p.vy = newVy * radiationLoss;
                }

                p.x += p.vx;
                p.y += p.vy;
                p.hx[p.len] = p.x;
                p.hy[p.len] = p.y;
                p.len++;

                if (
                    p.len >= p.maxLength ||
                    p.x < -50 || p.x > this.canvas.width + 50 ||
                    p.y < -50 || p.y > this.canvas.height + 50
                ) {
                    p.isFlying = false;
                }
            } else {
                p.life -= p.decayRate;
            }

            if (p.len > 1) {
                this.ctx.beginPath();
                this.ctx.moveTo(p.hx[0], p.hy[0]);
                for (let j = 1; j < p.len; j++) {
                    this.ctx.lineTo(p.hx[j], p.hy[j]);
                }
                const alpha = p.life > 0 ? p.life : 0;
                this.ctx.strokeStyle = `rgba(${rgb}, ${alpha * alphaScale})`;
                this.ctx.stroke();
            }

            if (p.life <= 0) {
                this.particles.splice(i, 1);
                this.lastDecayTime = now;
            }
        }
    }

    start() {
        if (this.isActive) return;
        this.isActive = true;
        this.updateAndDraw();
    }

    stop() {
        this.isActive = false;
        if (this.animationFrame) {
            cancelAnimationFrame(this.animationFrame);
            this.animationFrame = null;
        }
        this.particles.length = 0;
        if (this.listenersBound) {
            window.removeEventListener('mousemove', this._boundTrackMouse);
            window.removeEventListener('touchmove', this._boundTrackMouse);
            window.removeEventListener('mouseleave', this._boundResetMouse);
            window.removeEventListener('touchend', this._boundResetMouse);
            window.removeEventListener('resize', this._boundResize);
            this.listenersBound = false;
        }
    }
}

// Global hook
window.initCloudChamber = () => {
    if (window.cloudChamberInstance) {
        window.cloudChamberInstance.stop();
        window.cloudChamberInstance.init();
    } else {
        window.cloudChamberInstance = new CloudChamber();
    }
};

window.stopCloudChamber = () => {
    if (window.cloudChamberInstance) {
        window.cloudChamberInstance.stop();
    }
};
