const ParticleDetector = (() => {
    const HISTORY_CAP = 40;
    const BUNCH_COUNT = 40;
    const MAX_TRACKS = 100;

    let canvas = null;
    let ctx = null;
    let heroSection = null;
    let navbarEl = null;

    // Offscreen cache for static detector geometry (redrawn only on resize / theme change)
    let detectorCache = null;
    let detectorCtx = null;
    let cachedTheme = null;
    let width = 0;
    let height = 0;
    let navHeight = 80;
    let cx = 0;
    let cy = 0;
    let maxRadius = 0;

    let animationId = null;
    let isRunning = false;

    let state = 'BEAM'; // BEAM -> COLLISION -> COOLDOWN
    let beamProgress = 0;
    let cooldownTimer = 0;
    let activeTrackCount = 0;

    // Pre-allocated Track pool using TypedArray ring buffers (zero per-frame GC allocations)
    class Track {
        constructor() {
            this.x = 0;
            this.y = 0;
            this.angle = 0;
            this.momentum = 0;
            this.charge = 1;
            this.isNeutral = false;
            this.curvature = 0;
            this.life = 0;
            this.decay = 0;
            this.thickness = 1;
            this.hx = new Float32Array(HISTORY_CAP);
            this.hy = new Float32Array(HISTORY_CAP);
            this.head = 0;
            this.count = 0;
        }

        reset(x, y) {
            this.x = x;
            this.y = y;
            this.angle = Math.random() * Math.PI * 2;
            this.momentum = Math.random() * 7 + 2;
            this.charge = Math.random() > 0.5 ? 1 : -1;
            this.isNeutral = Math.random() > 0.7;

            const bend = 0.05 / (this.momentum * 0.5);
            this.curvature = this.isNeutral ? 0 : bend * this.charge;

            this.life = 1.0;
            this.decay = (Math.random() * 0.015 + 0.004) / (this.momentum * 0.2);
            this.thickness = Math.random() > 0.8 ? 2.5 : 1;

            this.hx[0] = x;
            this.hy[0] = y;
            this.head = 1;
            this.count = 1;
        }

        update(centerX, centerY, radiusSq) {
            const dx = this.x - centerX;
            const dy = this.y - centerY;
            if (dx * dx + dy * dy <= radiusSq) {
                this.angle += this.curvature;
            }
            this.x += Math.cos(this.angle) * this.momentum;
            this.y += Math.sin(this.angle) * this.momentum;

            this.hx[this.head] = this.x;
            this.hy[this.head] = this.y;
            this.head = (this.head + 1) % HISTORY_CAP;
            if (this.count < HISTORY_CAP) this.count++;

            this.life -= this.decay;
        }

        draw(context, colors) {
            if (this.count < 2) return;
            context.beginPath();
            const start = this.count === HISTORY_CAP ? this.head : 0;
            context.moveTo(this.hx[start], this.hy[start]);
            for (let i = 1; i < this.count; i++) {
                const idx = (start + i) % HISTORY_CAP;
                context.lineTo(this.hx[idx], this.hy[idx]);
            }

            const alpha = this.life > 0 ? this.life : 0;
            context.strokeStyle = `rgba(${colors.track}, ${alpha * 0.6})`;
            if (this.isNeutral) context.setLineDash([4, 4]);
            context.lineWidth = this.thickness;
            context.stroke();
            if (this.isNeutral) context.setLineDash([]);

            context.beginPath();
            context.arc(this.x, this.y, this.thickness * 1.5, 0, Math.PI * 2);
            context.fillStyle = `rgba(${colors.beam}, ${alpha})`;
            context.fill();
        }
    }

    const trackPool = Array.from({ length: MAX_TRACKS }, () => new Track());

    // Pre-allocated bunch arrays (reused in place across cycles)
    const leftBunch = Array.from({ length: BUNCH_COUNT }, () => ({ ox: 0, oy: 0, speed: 1 }));
    const rightBunch = Array.from({ length: BUNCH_COUNT }, () => ({ ox: 0, oy: 0, speed: 1 }));

    const initBunches = () => {
        for (let i = 0; i < BUNCH_COUNT; i++) {
            leftBunch[i].ox = (Math.random() - 0.5) * 60;
            leftBunch[i].oy = (Math.random() - 0.5) * 2;
            leftBunch[i].speed = Math.random() * 0.05 + 0.95;

            rightBunch[i].ox = (Math.random() - 0.5) * 60;
            rightBunch[i].oy = (Math.random() - 0.5) * 2;
            rightBunch[i].speed = Math.random() * 0.05 + 0.95;
        }
    };

    const LIGHT_COLORS = { detector: '0, 0, 0', beam: '33, 37, 41', track: '80, 80, 80' };
    const DARK_COLORS = { detector: '255, 255, 255', beam: '255, 255, 255', track: '200, 200, 200' };

    const getTheme = () => document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const getThemeColors = (theme) => theme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

    const rebuildDetectorCache = (theme) => {
        if (!detectorCache) {
            detectorCache = document.createElement('canvas');
            detectorCtx = detectorCache.getContext('2d');
        }
        detectorCache.width = width;
        detectorCache.height = height;
        cachedTheme = theme;

        const colors = getThemeColors(theme);
        detectorCtx.clearRect(0, 0, width, height);
        detectorCtx.lineWidth = 1;
        detectorCtx.strokeStyle = `rgba(${colors.detector}, 0.1)`;

        const layers = [maxRadius * 0.15, maxRadius * 0.35, maxRadius * 0.65, maxRadius];
        for (let l = 0; l < layers.length; l++) {
            const r = layers[l];
            detectorCtx.beginPath();
            for (let i = 0; i <= 8; i++) {
                const angle = i * Math.PI / 4 + Math.PI / 8;
                const x = cx + Math.cos(angle) * r;
                const y = cy + Math.sin(angle) * r;
                if (i === 0) detectorCtx.moveTo(x, y);
                else detectorCtx.lineTo(x, y);
            }
            detectorCtx.stroke();

            detectorCtx.beginPath();
            detectorCtx.arc(cx, cy, r, 0, Math.PI * 2);
            detectorCtx.stroke();
        }

        detectorCtx.beginPath();
        for (let i = 0; i < 8; i++) {
            const angle = i * Math.PI / 4 + Math.PI / 8;
            detectorCtx.moveTo(cx, cy);
            detectorCtx.lineTo(cx + Math.cos(angle) * layers[3], cy + Math.sin(angle) * layers[3]);
        }
        detectorCtx.stroke();
    };

    const handleResize = () => {
        if (!canvas || !heroSection) return;
        width = canvas.width = heroSection.clientWidth || window.innerWidth;
        height = canvas.height = heroSection.clientHeight || window.innerHeight;
        navHeight = navbarEl ? navbarEl.offsetHeight : 80;
        const availableHeight = height - navHeight;
        const radiusFactor = width < 768 ? 0.38 : 0.42;
        cx = width / 2;
        cy = navHeight + availableHeight / 2;
        maxRadius = Math.min(width, availableHeight) * radiusFactor;
        rebuildDetectorCache(getTheme());
    };

    const drawBunch = (bunch, dir, baseDist, colors) => {
        // Batched tail strokes (2 segments for soft fade) + batched particle heads (0 gradient allocations!)
        const halfTail = 10 * dir;
        const fullTail = 20 * dir;

        ctx.lineWidth = 1.5;

        // Outer softer half of tail
        ctx.beginPath();
        for (let i = 0; i < BUNCH_COUNT; i++) {
            const p = bunch[i];
            const px = cx + dir * baseDist * p.speed + p.ox;
            const py = cy + p.oy;
            ctx.moveTo(px + fullTail, py);
            ctx.lineTo(px + halfTail, py);
        }
        ctx.strokeStyle = `rgba(${colors.beam}, 0.25)`;
        ctx.stroke();

        // Inner brighter half of tail
        ctx.beginPath();
        for (let i = 0; i < BUNCH_COUNT; i++) {
            const p = bunch[i];
            const px = cx + dir * baseDist * p.speed + p.ox;
            const py = cy + p.oy;
            ctx.moveTo(px + halfTail, py);
            ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `rgba(${colors.beam}, 0.7)`;
        ctx.stroke();

        // Particle heads batched into a single path
        ctx.beginPath();
        for (let i = 0; i < BUNCH_COUNT; i++) {
            const p = bunch[i];
            const px = cx + dir * baseDist * p.speed + p.ox;
            const py = cy + p.oy;
            ctx.moveTo(px + 1.2, py);
            ctx.arc(px, py, 1.2, 0, Math.PI * 2);
        }
        ctx.fillStyle = `rgba(${colors.beam}, 0.9)`;
        ctx.fill();
    };

    const animate = () => {
        if (!isRunning) return;
        animationId = requestAnimationFrame(animate);

        if (document.hidden) return;

        const theme = getTheme();
        if (theme !== cachedTheme) {
            rebuildDetectorCache(theme);
        }
        const colors = getThemeColors(theme);

        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(detectorCache, 0, 0);

        if (state === 'BEAM') {
            const beamSpeedPx = Math.max(10, width * 0.009);
            beamProgress += beamSpeedPx / (width / 2);
            const baseDist = (1 - beamProgress) * (width / 2);

            drawBunch(leftBunch, -1, baseDist, colors);
            drawBunch(rightBunch, 1, baseDist, colors);

            if (beamProgress >= 1) {
                state = 'COLLISION';
                activeTrackCount = Math.floor(Math.random() * 60) + 40;
                for (let i = 0; i < activeTrackCount; i++) {
                    trackPool[i].reset(cx, cy);
                }
            }
        } else if (state === 'COLLISION') {
            let alive = false;
            const radiusSq = maxRadius * maxRadius;

            if (activeTrackCount > 0 && trackPool[0].life > 0.9) {
                ctx.beginPath();
                ctx.arc(cx, cy, (1 - trackPool[0].life) * 100, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(${colors.beam}, ${trackPool[0].life - 0.5})`;
                ctx.fill();
            }

            for (let i = 0; i < activeTrackCount; i++) {
                const t = trackPool[i];
                if (t.life > 0) {
                    t.update(cx, cy, radiusSq);
                    t.draw(ctx, colors);
                    alive = true;
                }
            }

            if (!alive) {
                state = 'COOLDOWN';
                cooldownTimer = 420; // frame delay before next beam injection (~half collision frequency)
            }
        } else if (state === 'COOLDOWN') {
            cooldownTimer--;
            if (cooldownTimer <= 0) {
                state = 'BEAM';
                beamProgress = 0;
                initBunches();
            }
        }
    };

    return {
        init: () => {
            heroSection = document.querySelector('#main');
            if (!heroSection) return;
            navbarEl = document.querySelector('.navbar');

            canvas = document.getElementById('particle-canvas');
            if (!canvas) {
                canvas = document.createElement('canvas');
                canvas.id = 'particle-canvas';
                canvas.classList.add('particle-canvas');
                heroSection.insertBefore(canvas, heroSection.firstChild);
                const heroContent = heroSection.querySelector('.hero');
                if (heroContent) {
                    heroContent.style.position = 'relative';
                    heroContent.style.zIndex = '1';
                }
            }

            ctx = canvas.getContext('2d');
            handleResize();

            window.removeEventListener('resize', handleResize);
            window.addEventListener('resize', handleResize);

            if (!isRunning) {
                state = 'BEAM';
                beamProgress = 0;
                initBunches();
                isRunning = true;
                animate();
            }
        },
        stop: () => {
            isRunning = false;
            if (animationId) {
                cancelAnimationFrame(animationId);
                animationId = null;
            }
            window.removeEventListener('resize', handleResize);
        }
    };
})();

window.initParticles = ParticleDetector.init;
window.stopParticles = ParticleDetector.stop;
