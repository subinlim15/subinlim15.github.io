const CosmicRayShower = (() => {
    const HISTORY_CAP = 25;
    const MAX_PARTICLES = 160;
    const COLORS = ['#ff4757', '#2ed573', '#1e90ff', '#eccc68', '#888', '#a29bfe'];

    let canvas = null;
    let ctx = null;
    let animationId = null;
    let isPlaying = false;

    const activeParticles = [];
    const freePool = [];

    class Particle {
        constructor() {
            this.x = 0;
            this.y = 0;
            this.vx = 0;
            this.vy = 0;
            this.color = '#fff';
            this.generation = 0;
            this.life = 0;
            this.maxLife = 1;
            this.hx = new Float32Array(HISTORY_CAP);
            this.hy = new Float32Array(HISTORY_CAP);
            this.head = 0;
            this.count = 0;
        }

        reset(x, y, angle, speed, color, generation, life) {
            this.x = x;
            this.y = y;
            this.vx = Math.cos(angle) * speed;
            this.vy = Math.sin(angle) * speed;
            this.color = color;
            this.generation = generation;
            this.life = life;
            this.maxLife = life;
            this.hx[0] = x;
            this.hy[0] = y;
            this.head = 1;
            this.count = 1;
            return this;
        }

        update() {
            this.x += this.vx;
            this.y += this.vy;
            this.life--;
            this.hx[this.head] = this.x;
            this.hy[this.head] = this.y;
            this.head = (this.head + 1) % HISTORY_CAP;
            if (this.count < HISTORY_CAP) this.count++;
        }

        draw(context) {
            if (this.count < 2) return;
            context.beginPath();
            context.strokeStyle = this.color;
            const isNeutral = this.color === '#888';
            if (isNeutral) context.setLineDash([5, 5]);

            context.lineWidth = Math.max(0.7, 2.5 - this.generation * 0.4);
            context.globalAlpha = Math.max(0, this.life / this.maxLife);

            const start = this.count === HISTORY_CAP ? this.head : 0;
            context.moveTo(this.hx[start], this.hy[start]);
            for (let i = 1; i < this.count; i++) {
                const idx = (start + i) % HISTORY_CAP;
                context.lineTo(this.hx[idx], this.hy[idx]);
            }
            context.stroke();
            context.globalAlpha = 1.0;
            if (isNeutral) context.setLineDash([]);
        }
    }

    function acquireParticle(x, y, angle, speed, color, generation, life) {
        if (activeParticles.length >= MAX_PARTICLES) return;
        const p = freePool.length > 0 ? freePool.pop() : new Particle();
        activeParticles.push(p.reset(x, y, angle, speed, color, generation, life));
    }

    function releaseAt(index) {
        const p = activeParticles[index];
        // O(1) swap-and-pop removal
        const last = activeParticles.pop();
        if (index < activeParticles.length) {
            activeParticles[index] = last;
        }
        if (freePool.length < MAX_PARTICLES) {
            freePool.push(p);
        }
    }

    function createPrimaryShower() {
        const x = Math.random() * canvas.width;
        const y = -20;
        const angle = Math.PI / 2 + (Math.random() - 0.5) * 0.3;
        acquireParticle(x, y, angle, 6 + Math.random() * 3, '#fff', 0, 80 + Math.random() * 50);
    }

    function loop() {
        if (!isPlaying) return;
        animationId = requestAnimationFrame(loop);

        if (document.hidden) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (Math.random() < 0.02) {
            createPrimaryShower();
        }

        // Snapshot current count so newly spawned secondaries wait until next frame
        const currentCount = activeParticles.length;
        for (let i = currentCount - 1; i >= 0; i--) {
            const p = activeParticles[i];
            p.update();
            p.draw(ctx);

            if (p.life > 0 && p.generation < 5) {
                if (p.generation === 0 && p.life < p.maxLife - 20 - Math.random() * 30) {
                    const numSecondaries = 5 + Math.floor(Math.random() * 6);
                    const baseAngle = Math.atan2(p.vy, p.vx);
                    const baseSpeed = Math.hypot(p.vx, p.vy);
                    const px = p.x;
                    const py = p.y;
                    const nextGen = p.generation + 1;
                    releaseAt(i);
                    for (let j = 0; j < numSecondaries; j++) {
                        const splitAngle = baseAngle + (Math.random() - 0.5) * 1.2;
                        const color = COLORS[Math.floor(Math.random() * COLORS.length)];
                        acquireParticle(px, py, splitAngle, baseSpeed * (0.6 + Math.random() * 0.4), color, nextGen, 100 + Math.random() * 80);
                    }
                    continue;
                }

                if (p.generation > 0 && Math.random() < 0.015) {
                    const baseAngle = Math.atan2(p.vy, p.vx);
                    const baseSpeed = Math.hypot(p.vx, p.vy) * 0.9;
                    const px = p.x;
                    const py = p.y;
                    const nextGen = p.generation + 1;
                    const remLife = p.life;
                    releaseAt(i);
                    for (let j = 0; j < 2; j++) {
                        const splitAngle = baseAngle + (Math.random() - 0.5) * 0.4;
                        const color = COLORS[Math.floor(Math.random() * COLORS.length)];
                        acquireParticle(px, py, splitAngle, baseSpeed, color, nextGen, remLife);
                    }
                    continue;
                }
            }

            if (p.life <= 0 || p.y > canvas.height + 50 || p.x < -50 || p.x > canvas.width + 50) {
                releaseAt(i);
            }
        }
    }

    function resize() {
        if (!canvas) return;
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }

    return {
        init: () => {
            canvas = document.getElementById('cosmic-ray-canvas');
            if (!canvas) return;
            ctx = canvas.getContext('2d');
            resize();
            window.removeEventListener('resize', resize);
            window.addEventListener('resize', resize);

            if (!isPlaying) {
                isPlaying = true;
                activeParticles.length = 0;
                loop();
            }
        },
        stop: () => {
            isPlaying = false;
            if (animationId) {
                cancelAnimationFrame(animationId);
                animationId = null;
            }
            activeParticles.length = 0;
            freePool.length = 0;
            window.removeEventListener('resize', resize);
        }
    };
})();

window.initCosmicRay = CosmicRayShower.init;
window.stopCosmicRay = CosmicRayShower.stop;
