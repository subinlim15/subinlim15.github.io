const DuneLArTPC = (() => {
    const NEUTRINO_COUNT = 9;
    const ELECTRON_COUNT = 34;

    let canvas = null;
    let ctx = null;
    let bgCache = null;
    let bgCtx = null;
    let cachedTheme = null;
    let width = 0;
    let height = 0;
    let animationId = null;
    let isRunning = false;

    // Layout geometry (computed on resize — placed cleanly in left & right margins)
    let beamY = 0;
    let targetX = 0;
    let detX = 0;      // Front-left (Cathode) X
    let detY = 0;      // Front-top Y
    let detSize = 0;   // Cube face size
    let depthX = 0;    // 3D oblique X offset (depth z in [0, 1])
    let depthY = 0;    // 3D oblique Y offset (depth z in [0, 1])

    // Simulation state: PROTON -> NEUTRINO -> INTERACT -> DRIFT -> COOLDOWN
    let state = 'PROTON';
    let protonX = 0;
    let targetFlash = 0;
    let interactProgress = 0;

    // 3D coordinates inside cube: x in [detX, detX+detSize], y in [detY, detY+detSize], z in [0, 1]
    let vX = 0, vY = 0, vZ = 0.5;
    let mEndX = 0, mEndY = 0, mEndZ = 0.5;
    let pEndX = 0, pEndY = 0, pEndZ = 0.5;

    let trackAlpha = 0;
    let scintAlpha = 0;
    let scintRadius = 0;
    let cooldownTimer = 0;

    // Helper: 3D cube point -> 2D screen point
    const projX = (x, z) => x + depthX * z;
    const projY = (y, z) => y - depthY * z;

    // Pre-allocated pools (zero per-frame GC allocations)
    const neutrinos = Array.from({ length: NEUTRINO_COUNT }, () => ({
        x: 0, y: 0, vx: 0, vy: 0, targetStopX: 0, isInteracting: false, active: false
    }));

    const electrons = Array.from({ length: ELECTRON_COUNT }, () => ({
        x: 0, y: 0, z: 0.5, spawnT: 0, hitAnode: false, hitGlow: 0, active: false
    }));

    const LIGHT_PALETTE = {
        line: '45, 58, 74',
        cathode: '60, 76, 94',
        anode: '47, 72, 99',
        proton: '33, 37, 41',
        neutrino: '90, 108, 128',
        muon: '185, 62, 52',
        hadron: '130, 42, 34',
        electron: '52, 108, 165',
        scint: '92, 82, 242'
    };

    const DARK_PALETTE = {
        line: '200, 215, 232',
        cathode: '165, 185, 208',
        anode: '140, 178, 218',
        proton: '240, 244, 248',
        neutrino: '165, 185, 205',
        muon: '242, 112, 98',
        hadron: '220, 88, 76',
        electron: '110, 178, 242',
        scint: '122, 116, 255'
    };

    const getTheme = () => document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const getPalette = (theme) => theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

    const rebuildStaticCache = (theme) => {
        if (!bgCache) {
            bgCache = document.createElement('canvas');
            bgCtx = bgCache.getContext('2d');
        }
        bgCache.width = width;
        bgCache.height = height;
        cachedTheme = theme;

        const p = getPalette(theme);
        bgCtx.clearRect(0, 0, width, height);

        // 1. Beryllium Target & Focusing Horn (Left margin, no text)
        const targetW = 12;
        const targetH = 30;
        bgCtx.fillStyle = `rgba(${p.line}, 0.22)`;
        bgCtx.strokeStyle = `rgba(${p.line}, 0.55)`;
        bgCtx.lineWidth = 1.4;
        bgCtx.beginPath();
        bgCtx.roundRect(targetX - targetW / 2, beamY - targetH / 2, targetW, targetH, 3);
        bgCtx.fill();
        bgCtx.stroke();

        // Focusing horn outline right behind target
        bgCtx.strokeStyle = `rgba(${p.line}, 0.28)`;
        bgCtx.lineWidth = 1.1;
        bgCtx.beginPath();
        bgCtx.moveTo(targetX + targetW / 2 + 4, beamY - 10);
        bgCtx.lineTo(targetX + targetW / 2 + 30, beamY - 22);
        bgCtx.moveTo(targetX + targetW / 2 + 4, beamY + 10);
        bgCtx.lineTo(targetX + targetW / 2 + 30, beamY + 22);
        bgCtx.stroke();

        // 2. 3D Wireframe Cube LArTPC Detector (Right margin, edges only)
        const x0 = detX;
        const y0 = detY;
        const s = detSize;
        const bx = x0 + depthX;
        const by = y0 - depthY;

        // Back edges (dashed)
        bgCtx.strokeStyle = `rgba(${p.line}, 0.22)`;
        bgCtx.lineWidth = 1;
        bgCtx.setLineDash([4, 4]);
        bgCtx.beginPath();
        bgCtx.moveTo(bx, by);
        bgCtx.lineTo(bx + s, by);
        bgCtx.lineTo(bx + s, by + s);
        bgCtx.lineTo(bx, by + s);
        bgCtx.closePath();
        bgCtx.moveTo(x0, y0 + s);
        bgCtx.lineTo(bx, by + s);
        bgCtx.stroke();
        bgCtx.setLineDash([]);

        // Anode wire planes (Y vertical + U/V angled induction wires clipped to right face, no fill)
        bgCtx.save();
        bgCtx.beginPath();
        bgCtx.moveTo(x0 + s, y0);
        bgCtx.lineTo(bx + s, by);
        bgCtx.lineTo(bx + s, by + s);
        bgCtx.lineTo(x0 + s, y0 + s);
        bgCtx.closePath();
        bgCtx.clip();

        // Y-plane (vertical collection wires)
        bgCtx.strokeStyle = `rgba(${p.anode}, 0.28)`;
        bgCtx.lineWidth = 0.8;
        bgCtx.beginPath();
        for (let i = 1; i < 8; i++) {
            const t = i / 8;
            const wx = x0 + s + depthX * t;
            const wy = y0 - depthY * t;
            bgCtx.moveTo(wx, wy);
            bgCtx.lineTo(wx, wy + s);
        }
        bgCtx.stroke();

        // U/V-plane (subtle crossed diagonal induction wires)
        bgCtx.strokeStyle = `rgba(${p.anode}, 0.16)`;
        bgCtx.lineWidth = 0.65;
        bgCtx.beginPath();
        const step = s / 6;
        for (let offset = -s; offset <= s + depthY; offset += step) {
            bgCtx.moveTo(x0 + s, y0 + offset);
            bgCtx.lineTo(bx + s, by + offset + s * 0.45);
            bgCtx.moveTo(x0 + s, y0 + offset);
            bgCtx.lineTo(bx + s, by + offset - s * 0.45);
        }
        bgCtx.stroke();
        bgCtx.restore();

        // Visible outer cube edges
        bgCtx.strokeStyle = `rgba(${p.line}, 0.45)`;
        bgCtx.lineWidth = 1.4;
        bgCtx.beginPath();
        bgCtx.rect(x0, y0, s, s);
        bgCtx.moveTo(x0, y0);
        bgCtx.lineTo(bx, by);
        bgCtx.moveTo(x0 + s, y0);
        bgCtx.lineTo(bx + s, by);
        bgCtx.moveTo(x0 + s, y0 + s);
        bgCtx.lineTo(bx + s, by + s);
        bgCtx.moveTo(bx, by);
        bgCtx.lineTo(bx + s, by);
        bgCtx.lineTo(bx + s, by + s);
        bgCtx.stroke();
    };

    const handleResize = () => {
        if (!canvas) return;
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;

        beamY = height * 0.5;

        // Place Be target in the left margin and 3D cube in the right margin
        // so both frame the centered 860px Personal content cleanly
        const sideGutter = Math.max(0, (width - 860) / 2);
        targetX = sideGutter > 120 ? Math.max(54, sideGutter * 0.35) : Math.max(44, width * 0.06);

        const maxCubeWidth = sideGutter > 160 ? sideGutter * 0.72 : Math.min(width * 0.22, 220);
        detSize = Math.min(220, Math.max(125, Math.min(maxCubeWidth, height * 0.3)));
        depthX = detSize * 0.28;
        depthY = detSize * 0.2;

        const rightPad = sideGutter > 160 ? Math.max(24, (sideGutter - (detSize + depthX)) * 0.45) : Math.max(20, width * 0.03);
        detX = width - detSize - depthX - rightPad;
        detY = beamY - detSize / 2 + depthY * 0.5;

        rebuildStaticCache(getTheme());
    };

    const startCycle = () => {
        state = 'PROTON';
        protonX = -30;
        targetFlash = 0;
        trackAlpha = 0;
        scintAlpha = 0;
        scintRadius = 0;
        interactProgress = 0;
    };

    const spawnNeutrinoBunch = () => {
        // Pick a true 3D vertex inside the LArTPC volume near the beam axis
        vX = detX + detSize * (0.18 + Math.random() * 0.22);
        vY = detY + detSize * (0.4 + Math.random() * 0.2);
        vZ = 0.2 + Math.random() * 0.6;

        const screenVx = projX(vX, vZ);
        const screenVy = projY(vY, vZ);
        const baseSpeed = Math.max(7.2, width * 0.0072);
        const interactIdx = Math.floor(NEUTRINO_COUNT / 2);

        for (let i = 0; i < NEUTRINO_COUNT; i++) {
            const n = neutrinos[i];
            const isMain = i === interactIdx;

            // Every neutrino originates directly from the Be target (targetX, beamY)
            n.x = targetX + 6;
            n.y = beamY;
            n.isInteracting = isMain;
            n.active = true;

            if (isMain) {
                const dx = screenVx - n.x;
                const dy = screenVy - n.y;
                const dist = Math.hypot(dx, dy) || 1;
                n.vx = (dx / dist) * baseSpeed;
                n.vy = (dy / dist) * baseSpeed;
                n.targetStopX = screenVx;
            } else {
                // Tightly collimated neutrino beam focused toward the detector center
                const spreadY = (Math.random() - 0.5) * detSize * 0.24;
                const aimX = detX + detSize * 0.5;
                const aimY = beamY + spreadY;
                const dx = aimX - n.x;
                const dy = aimY - n.y;
                const dist = Math.hypot(dx, dy) || 1;
                const spd = baseSpeed * (0.94 + Math.random() * 0.12);
                n.vx = (dx / dist) * spd;
                n.vy = (dy / dist) * spd;
                n.targetStopX = width + 40;
            }
        }
    };

    const initInteraction = () => {
        const rightLimit = detX + detSize - 14;
        const topLimit = detY + 12;
        const bottomLimit = detY + detSize - 12;

        // Muon track in 3D: longer, forward-angled, spanning across Z depth
        const muonAngle = (Math.random() - 0.5) * 0.5;
        const muonLen = detSize * (0.42 + Math.random() * 0.14);
        mEndX = Math.min(rightLimit, vX + Math.cos(muonAngle) * muonLen);
        mEndY = Math.max(topLimit, Math.min(bottomLimit, vY + Math.sin(muonAngle) * muonLen));
        mEndZ = Math.max(0.08, Math.min(0.92, vZ + (Math.random() > 0.5 ? 1 : -1) * (0.28 + Math.random() * 0.25)));

        // Proton track in 3D: shorter, wider angle, spanning opposite Z direction
        const protonSign = muonAngle >= 0 ? -1 : 1;
        const protonAngle = protonSign * (0.55 + Math.random() * 0.45);
        const protonLen = detSize * (0.2 + Math.random() * 0.08);
        pEndX = Math.min(rightLimit - 8, vX + Math.cos(protonAngle) * protonLen);
        pEndY = Math.max(topLimit, Math.min(bottomLimit, vY + Math.sin(protonAngle) * protonLen));
        pEndZ = Math.max(0.08, Math.min(0.92, vZ + (mEndZ >= vZ ? -1 : 1) * (0.2 + Math.random() * 0.22)));

        interactProgress = 0;
        trackAlpha = 1.0;
        scintAlpha = 1.0;
        scintRadius = 10;

        // Seed ionization electrons in 3D along both tracks with spawnT so they drift immediately as tracks form
        const muonCount = 22;
        for (let i = 0; i < ELECTRON_COUNT; i++) {
            const e = electrons[i];
            if (i < muonCount) {
                const t = (i + 0.5) / muonCount;
                e.x = vX + (mEndX - vX) * t;
                e.y = vY + (mEndY - vY) * t;
                e.z = vZ + (mEndZ - vZ) * t;
                e.spawnT = t;
            } else {
                const t = (i - muonCount + 0.5) / (ELECTRON_COUNT - muonCount);
                e.x = vX + (pEndX - vX) * t;
                e.y = vY + (pEndY - vY) * t;
                e.z = vZ + (pEndZ - vZ) * t;
                e.spawnT = t;
            }
            e.hitAnode = false;
            e.hitGlow = 0;
            e.active = false;
        }
    };

    const animate = () => {
        if (!isRunning) return;
        animationId = requestAnimationFrame(animate);

        if (document.hidden) return;

        const theme = getTheme();
        if (theme !== cachedTheme) {
            rebuildStaticCache(theme);
        }
        const p = getPalette(theme);

        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(bgCache, 0, 0);

        // Target impact flash decay
        if (targetFlash > 0) {
            ctx.beginPath();
            ctx.arc(targetX, beamY, (1 - targetFlash) * 26 + 4, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${p.proton}, ${targetFlash * 0.45})`;
            ctx.fill();
            targetFlash = Math.max(0, targetFlash - 0.045);
        }

        if (state === 'PROTON') {
            const protonSpeed = Math.max(6.5, width * 0.0065);
            protonX += protonSpeed;

            ctx.strokeStyle = `rgba(${p.proton}, 0.85)`;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(Math.max(0, protonX - 36), beamY);
            ctx.lineTo(Math.min(targetX, protonX), beamY);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(Math.min(targetX, protonX), beamY, 2.8, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${p.proton}, 0.95)`;
            ctx.fill();

            if (protonX >= targetX) {
                targetFlash = 1.0;
                spawnNeutrinoBunch();
                state = 'NEUTRINO';
            }
        } else if (state === 'NEUTRINO') {
            let triggered = false;
            ctx.strokeStyle = `rgba(${p.neutrino}, 0.55)`;
            ctx.lineWidth = 1.3;
            ctx.setLineDash([4, 4]);

            for (let i = 0; i < NEUTRINO_COUNT; i++) {
                const n = neutrinos[i];
                if (!n.active) continue;
                n.x += n.vx;
                n.y += n.vy;

                // Draw short dashed segment trailing back toward Be target
                const segLen = Math.min(26, Math.hypot(n.x - targetX, n.y - beamY));
                const spd = Math.hypot(n.vx, n.vy) || 1;
                const tailX = n.x - (n.vx / spd) * segLen;
                const tailY = n.y - (n.vy / spd) * segLen;

                ctx.beginPath();
                ctx.moveTo(tailX, tailY);
                ctx.lineTo(n.x, n.y);
                ctx.stroke();

                if (n.isInteracting && n.x >= n.targetStopX) {
                    n.active = false;
                    triggered = true;
                } else if (n.x > width + 30) {
                    n.active = false;
                }
            }
            ctx.setLineDash([]);

            if (triggered) {
                initInteraction();
                state = 'INTERACT';
            }
        } else if (state === 'INTERACT' || state === 'DRIFT') {
            // Remaining non-interacting neutrinos pass cleanly through
            ctx.strokeStyle = `rgba(${p.neutrino}, 0.45)`;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 4]);
            for (let i = 0; i < NEUTRINO_COUNT; i++) {
                const n = neutrinos[i];
                if (!n.active) continue;
                n.x += n.vx;
                n.y += n.vy;
                const spd = Math.hypot(n.vx, n.vy) || 1;
                ctx.beginPath();
                ctx.moveTo(n.x - (n.vx / spd) * 24, n.y - (n.vy / spd) * 24);
                ctx.lineTo(n.x, n.y);
                ctx.stroke();
                if (n.x > width + 30) n.active = false;
            }
            ctx.setLineDash([]);

            if (state === 'INTERACT') {
                interactProgress = Math.min(1, interactProgress + 0.045);
                // Release ionization electrons immediately as the tracks pass their creation point
                for (let i = 0; i < ELECTRON_COUNT; i++) {
                    if (!electrons[i].active && interactProgress >= electrons[i].spawnT) {
                        electrons[i].active = true;
                    }
                }
                if (interactProgress >= 1) {
                    state = 'DRIFT';
                }
            }

            const svX = projX(vX, vZ);
            const svY = projY(vY, vZ);

            const curMX = vX + (mEndX - vX) * interactProgress;
            const curMY = vY + (mEndY - vY) * interactProgress;
            const curMZ = vZ + (mEndZ - vZ) * interactProgress;

            const curPX = vX + (pEndX - vX) * interactProgress;
            const curPY = vY + (pEndY - vY) * interactProgress;
            const curPZ = vZ + (pEndZ - vZ) * interactProgress;

            // 1. Isotropic Scintillation Light emitted along both growing tracks (~425 nm WLS glow)
            if (scintAlpha > 0) {
                scintRadius = Math.min(detSize * 0.78, scintRadius + 5.5);
                scintAlpha = Math.max(0, scintAlpha - 0.014);

                ctx.save();
                ctx.beginPath();
                ctx.moveTo(detX, detY);
                ctx.lineTo(detX + depthX, detY - depthY);
                ctx.lineTo(detX + detSize + depthX, detY - depthY);
                ctx.lineTo(detX + detSize + depthX, detY + detSize - depthY);
                ctx.lineTo(detX + detSize, detY + detSize);
                ctx.lineTo(detX, detY + detSize);
                ctx.closePath();
                ctx.clip();

                // Glow centered along the muon track midpoint and proton track midpoint (isotropic along tracks)
                const mMidX = projX((vX + curMX) * 0.5, (vZ + curMZ) * 0.5);
                const mMidY = projY((vY + curMY) * 0.5, (vZ + curMZ) * 0.5);
                const pMidX = projX((vX + curPX) * 0.5, (vZ + curPZ) * 0.5);
                const pMidY = projY((vY + curPY) * 0.5, (vZ + curPZ) * 0.5);

                const mGrad = ctx.createRadialGradient(mMidX, mMidY, 0, mMidX, mMidY, scintRadius);
                mGrad.addColorStop(0, `rgba(${p.scint}, ${scintAlpha * 0.28})`);
                mGrad.addColorStop(0.5, `rgba(${p.scint}, ${scintAlpha * 0.11})`);
                mGrad.addColorStop(1, `rgba(${p.scint}, 0)`);
                ctx.fillStyle = mGrad;
                ctx.fillRect(detX - 10, detY - depthY - 10, detSize + depthX + 20, detSize + depthY + 20);

                const pGrad = ctx.createRadialGradient(pMidX, pMidY, 0, pMidX, pMidY, scintRadius * 0.85);
                pGrad.addColorStop(0, `rgba(${p.scint}, ${scintAlpha * 0.24})`);
                pGrad.addColorStop(0.5, `rgba(${p.scint}, ${scintAlpha * 0.09})`);
                pGrad.addColorStop(1, `rgba(${p.scint}, 0)`);
                ctx.fillStyle = pGrad;
                ctx.fillRect(detX - 10, detY - depthY - 10, detSize + depthX + 20, detSize + depthY + 20);

                ctx.restore();
            }

            // 2. Muon Track (longer, thinner)
            ctx.beginPath();
            ctx.moveTo(svX, svY);
            ctx.lineTo(projX(curMX, curMZ), projY(curMY, curMZ));
            ctx.strokeStyle = `rgba(${p.muon}, ${trackAlpha * 0.9})`;
            ctx.lineWidth = 2.2;
            ctx.lineCap = 'round';
            ctx.stroke();

            // 3. Proton Track (shorter, thicker)
            ctx.beginPath();
            ctx.moveTo(svX, svY);
            ctx.lineTo(projX(curPX, curPZ), projY(curPY, curPZ));
            ctx.strokeStyle = `rgba(${p.hadron}, ${trackAlpha * 0.9})`;
            ctx.lineWidth = 3.2;
            ctx.lineCap = 'round';
            ctx.stroke();

            // Shared Interaction Vertex
            ctx.beginPath();
            ctx.arc(svX, svY, 3.4, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${p.muon}, ${trackAlpha})`;
            ctx.fill();

            // 4. Ionization Electrons drift immediately as tracks grow AND continue through DRIFT phase
            const driftSpeed = 3.1;
            const anodePlaneX = detX + detSize;
            let anyActive = state === 'INTERACT';

            ctx.fillStyle = `rgba(${p.electron}, 0.88)`;
            ctx.beginPath();
            for (let i = 0; i < ELECTRON_COUNT; i++) {
                const e = electrons[i];
                if (!e.active) continue;

                if (!e.hitAnode) {
                    e.x += driftSpeed;
                    if (e.x >= anodePlaneX) {
                        e.x = anodePlaneX;
                        e.hitAnode = true;
                        e.hitGlow = 1.0;
                    } else {
                        anyActive = true;
                        const ex = projX(e.x, e.z);
                        const ey = projY(e.y, e.z);
                        ctx.moveTo(ex + 2, ey);
                        ctx.arc(ex, ey, 2, 0, Math.PI * 2);
                    }
                }
            }
            ctx.fill();

            // Readout hits distributed across the full 3D Anode wire plane
            for (let i = 0; i < ELECTRON_COUNT; i++) {
                const e = electrons[i];
                if (e.hitAnode && e.hitGlow > 0) {
                    anyActive = true;
                    const hx = projX(anodePlaneX, e.z);
                    const hy = projY(e.y, e.z);
                    ctx.beginPath();
                    ctx.arc(hx, hy, 2.3 + (1 - e.hitGlow) * 2.8, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(${p.electron}, ${e.hitGlow * 0.8})`;
                    ctx.fill();
                    e.hitGlow = Math.max(0, e.hitGlow - 0.018);
                }
            }

            if (state === 'DRIFT' && !anyActive) {
                trackAlpha = Math.max(0, trackAlpha - 0.03);
                if (trackAlpha <= 0) {
                    state = 'COOLDOWN';
                    cooldownTimer = 150;
                }
            }
        } else if (state === 'COOLDOWN') {
            cooldownTimer--;
            if (cooldownTimer <= 0) {
                startCycle();
            }
        }
    };

    return {
        init: () => {
            canvas = document.getElementById('dune-lartpc-canvas');
            if (!canvas) return;
            ctx = canvas.getContext('2d');
            handleResize();
            window.removeEventListener('resize', handleResize);
            window.addEventListener('resize', handleResize);

            if (!isRunning) {
                startCycle();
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

window.initDuneLArTPC = DuneLArTPC.init;
window.stopDuneLArTPC = DuneLArTPC.stop;
