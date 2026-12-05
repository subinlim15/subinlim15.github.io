document.addEventListener('DOMContentLoaded', () => {
    /* --- Theme Toggle --- */
    const themeToggleBtn = document.getElementById('theme-toggle');
    const htmlElement = document.documentElement;

    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
        htmlElement.setAttribute('data-theme', savedTheme);
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        htmlElement.setAttribute('data-theme', 'dark');
    } else {
        htmlElement.setAttribute('data-theme', 'light');
    }

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            let currentTheme = htmlElement.getAttribute('data-theme');
            let newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            htmlElement.setAttribute('data-theme', newTheme);
            localStorage.setItem('theme', newTheme);
        });
    }

    /* --- Mobile Hamburger Menu --- */
    const hamburger = document.querySelector('.hamburger');
    const navLinks = document.querySelector('.nav-links');

    if (hamburger && navLinks) {
        hamburger.addEventListener('click', () => {
            navLinks.classList.toggle('nav-active');
            hamburger.classList.toggle('toggle');
        });
    }

    // Close mobile menu when clicking a link
    if (navLinks) {
        navLinks.querySelectorAll('a').forEach(link => {
            link.addEventListener('click', () => {
                if (navLinks.classList.contains('nav-active')) {
                    navLinks.classList.remove('nav-active');
                    if (hamburger) hamburger.classList.remove('toggle');
                }
            });
        });
    }


    /* --- Single Page Application Routing & View Fetching --- */
    const sections = document.querySelectorAll('.page-section');
    const loadedViews = {};
    let heroClockInterval = null;
    const dateFormatter = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    });
    const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
        weekday: 'long'
    });

    const stopHeroClock = () => {
        if (heroClockInterval) {
            clearInterval(heroClockInterval);
            heroClockInterval = null;
        }
    };

    const startHeroClock = () => {
        const clockEl = document.getElementById('hero-clock');
        if (!clockEl) return;

        // Build reusable DOM nodes once to avoid DOM churn
        if (!clockEl.dataset.initialized) {
            clockEl.innerHTML =
                '<span class="clock-date"></span>' +
                '<span class="clock-sep" aria-hidden="true">·</span>' +
                '<span class="clock-weekday"></span>' +
                '<span class="clock-sep" aria-hidden="true">·</span>' +
                '<span class="clock-time">' +
                '<span class="clock-digit clock-digit-major"><span class="digit-curr"></span><span class="digit-next"></span></span>' +
                '<span class="clock-digit clock-digit-major"><span class="digit-curr"></span><span class="digit-next"></span></span>' +
                '<span class="clock-colon">:</span>' +
                '<span class="clock-digit clock-digit-major"><span class="digit-curr"></span><span class="digit-next"></span></span>' +
                '<span class="clock-digit clock-digit-major"><span class="digit-curr"></span><span class="digit-next"></span></span>' +
                '<span class="clock-colon">:</span>' +
                '<span class="clock-digit"><span class="digit-curr"></span><span class="digit-next"></span></span>' +
                '<span class="clock-digit"><span class="digit-curr"></span><span class="digit-next"></span></span>' +
                '</span>';
            clockEl.dataset.initialized = '1';
        }

        const dateEl = clockEl.querySelector('.clock-date');
        const weekdayEl = clockEl.querySelector('.clock-weekday');
        const digitSlots = clockEl.querySelectorAll('.clock-digit');
        let prevDate = '';
        let prevWeekday = '';
        let prevDigits = '';

        const updateClock = (animate) => {
            if (document.hidden) return;
            const now = new Date();
            const dateStr = dateFormatter.format(now);
            if (dateStr !== prevDate) {
                dateEl.textContent = dateStr;
                prevDate = dateStr;
            }
            const weekdayStr = weekdayFormatter.format(now);
            if (weekdayStr !== prevWeekday) {
                weekdayEl.textContent = weekdayStr;
                prevWeekday = weekdayStr;
            }

            const pad = (n) => (n < 10 ? '0' + n : '' + n);
            const digits = pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());

            for (let i = 0; i < 6; i++) {
                const ch = digits[i];
                if (ch === prevDigits[i]) continue;

                const slot = digitSlots[i];
                const curr = slot.firstElementChild;
                const next = slot.lastElementChild;
                const isMajor = i < 4; // hour or minute digit
                const durationMs = isMajor ? 580 : 340;

                if (!animate || !prevDigits) {
                    slot.classList.remove('rolling');
                    curr.textContent = ch;
                    next.textContent = ch;
                } else {
                    if (slot._rollTimer) clearTimeout(slot._rollTimer);
                    slot.classList.remove('rolling');
                    next.textContent = ch;
                    // Force reflow once only on changed digit(s) to start smooth roll
                    void slot.offsetHeight;
                    slot.classList.add('rolling');
                    slot._rollTimer = setTimeout(() => {
                        curr.textContent = ch;
                        slot.classList.remove('rolling');
                        slot._rollTimer = null;
                    }, durationMs);
                }
            }
            prevDigits = digits;
        };

        stopHeroClock();
        updateClock(false);
        heroClockInterval = setInterval(() => updateClock(true), 1000);
    };

    const observeNewElements = (container) => {
        const fadeElements = container.querySelectorAll('.fade-up');
        requestAnimationFrame(() => {
            fadeElements.forEach(el => {
                el.classList.add('visible');
            });
        });

        // Personal Page Monthly Calendar
        const calendarEl = container.querySelector('#personal-calendar');
        if (calendarEl) {
            const monthLabelEl = calendarEl.querySelector('#calendar-month-label');
            const daysEl = calendarEl.querySelector('#calendar-days');
            const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
            const today = new Date();
            let viewYear = today.getFullYear();
            let viewMonth = today.getMonth();

            const renderCalendar = () => {
                const now = new Date();
                const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
                const startWeekday = firstDayOfMonth.getDay();
                const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
                const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

                monthLabelEl.textContent = monthFormatter.format(firstDayOfMonth);

                const frag = document.createDocumentFragment();
                const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

                for (let i = 0; i < totalCells; i++) {
                    const cell = document.createElement('div');
                    cell.className = 'calendar-day';
                    const col = i % 7;
                    if (col === 0) cell.classList.add('sun');
                    if (col === 6) cell.classList.add('sat');

                    const dayNum = i - startWeekday + 1;
                    if (dayNum <= 0) {
                        cell.textContent = daysInPrevMonth + dayNum;
                        cell.classList.add('other-month');
                    } else if (dayNum > daysInMonth) {
                        cell.textContent = dayNum - daysInMonth;
                        cell.classList.add('other-month');
                    } else {
                        cell.textContent = dayNum;
                        if (
                            viewYear === now.getFullYear() &&
                            viewMonth === now.getMonth() &&
                            dayNum === now.getDate()
                        ) {
                            cell.classList.add('is-today');
                        }
                    }
                    frag.appendChild(cell);
                }

                daysEl.replaceChildren(frag);
            };

            calendarEl.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-cal-action]');
                if (!btn) return;
                const action = btn.getAttribute('data-cal-action');
                if (action === 'prev') {
                    viewMonth--;
                    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
                } else if (action === 'next') {
                    viewMonth++;
                    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
                } else if (action === 'today') {
                    const now = new Date();
                    viewYear = now.getFullYear();
                    viewMonth = now.getMonth();
                }
                renderCalendar();
            });

            renderCalendar();
        }

        // TOC Scroll Spy Logic & Sidebar Mini Profile Visibility
        const blocks = Array.from(container.querySelectorAll('.profile-card, .profile-info'));
        if (blocks.length > 0) {
            const introCard = container.querySelector('#introduction');
            const sidebarProfile = container.querySelector('#sidebar-profile');

            if (sidebarProfile) {
                sidebarProfile.addEventListener('transitionend', (e) => {
                    if (e.target === sidebarProfile && e.propertyName === 'grid-template-rows') {
                        if (sidebarProfile.classList.contains('is-visible')) {
                            sidebarProfile.classList.add('is-settled');
                        }
                    }
                });
            }

            const handleScroll = () => {
                // Toggle compact sidebar profile when #introduction scrolls out of view
                if (introCard && sidebarProfile) {
                    const introRect = introCard.getBoundingClientRect();
                    const isProfileActive = introRect.width > 0 || introRect.height > 0;
                    const shouldShow = isProfileActive && introRect.bottom < 100;

                    if (shouldShow && !sidebarProfile.classList.contains('is-visible')) {
                        sidebarProfile.classList.add('is-visible');
                        sidebarProfile.setAttribute('aria-hidden', 'false');
                    } else if (!shouldShow && sidebarProfile.classList.contains('is-visible')) {
                        sidebarProfile.classList.remove('is-settled', 'is-visible');
                        sidebarProfile.setAttribute('aria-hidden', 'true');
                        const sidebarTooltip = sidebarProfile.querySelector('.email-tooltip.show');
                        if (sidebarTooltip) sidebarTooltip.classList.remove('show');
                    }
                }

                let currentId = null;
                // Use a fixed offset from the top to determine which section is currently active.
                // Since our titles have 'scroll-margin-top: 100px;', active sections typically sit right below 100px.
                const scanLine = 150;

                // For very top of page, force the first block
                if (window.scrollY < 50) {
                    currentId = blocks[0].id || 'introduction';
                } else {
                    let bestBlock = null;
                    let minDistance = Infinity;

                    blocks.forEach(block => {
                        const rect = block.getBoundingClientRect();
                        const top = rect.top;
                        const bottom = rect.bottom;

                        // Check if the scanLine falls inside this block
                        if (top <= scanLine && bottom >= scanLine) {
                            bestBlock = block;
                        }
                    });

                    // If NO block contains the scanLine (e.g. gaps between blocks), find the closest one below it
                    if (!bestBlock) {
                        blocks.forEach(block => {
                            const rect = block.getBoundingClientRect();
                            if (rect.top > scanLine && rect.top < minDistance) {
                                minDistance = rect.top;
                                bestBlock = block;
                            }
                        });
                    }

                    if (bestBlock) {
                        currentId = bestBlock.id;
                        if (!currentId) {
                            const h3 = bestBlock.querySelector('.timeline-section-title');
                            if (h3) currentId = h3.id;
                        }
                        if (!currentId && bestBlock.classList.contains('profile-card')) {
                            currentId = 'introduction';
                        }
                    }
                }

                if (currentId) {
                    const links = document.querySelectorAll('.profile-toc a');
                    links.forEach(a => a.classList.remove('active-toc'));
                    const activeLink = document.querySelector(`.profile-toc a[data-scroll="${currentId}"]`);
                    if (activeLink) activeLink.classList.add('active-toc');
                }
            };

            // Use passive scroll listener for better performance
            window.addEventListener('scroll', handleScroll, { passive: true });

            // To clean up later when navigating, we would normally remove this,
            // but since views are simply hidden/shown it's fine. 
            // Better to attach one global scroll listener or trigger it initially.
            setTimeout(handleScroll, 100);
        }
    };

    // Function to load external HTML view
    const loadView = async (targetId) => {
        const section = document.getElementById(targetId);
        if (section && !loadedViews[targetId]) {
            try {
                const response = await fetch(`./views/${targetId}.html`, { cache: "no-store" });
                if (response.ok) {
                    const html = await response.text();
                    section.innerHTML = html;
                    loadedViews[targetId] = true;
                    // Observe new loaded elements
                    observeNewElements(section);
                }
            } catch (error) {
                console.error(`Error loading view ${targetId}:`, error);
            }
        } else if (section && loadedViews[targetId]) {
            // Un-trigger and re-trigger animations if already loaded
            const animatedElem = section.querySelectorAll('.fade-up.visible');
            animatedElem.forEach(el => el.classList.remove('visible'));

            setTimeout(() => {
                const elToAnimate = section.querySelectorAll('.fade-up');
                elToAnimate.forEach(el => el.classList.add('visible'));
            }, 50);
        }
    };

    // Function to switch active section
    const navigateTo = async (targetId) => {
        // Fetch the view lazily
        await loadView(targetId);

        const targetSection = document.getElementById(targetId);
        if (!targetSection) return;

        // Simply hide old, show new
        sections.forEach(sec => sec.classList.remove('active'));
        targetSection.classList.add('active');
        window.scrollTo({ top: 0, behavior: 'instant' });

        // Update info tooltip content based on the active page
        const bgInfos = document.querySelectorAll('.bg-info');
        bgInfos.forEach(info => info.classList.remove('active'));
        const targetBgInfo = document.querySelector(`.bg-info-${targetId}`);
        if (targetBgInfo) {
            targetBgInfo.classList.add('active');
        }

        // Handle main page specific particle detector & clock lifecycle
        if (targetId === 'main') {
            startHeroClock();
            if (typeof window.initParticles === 'function') {
                window.initParticles();
            }
        } else {
            stopHeroClock();
            if (typeof window.stopParticles === 'function') {
                window.stopParticles();
            }
        }

        // Handle profile specific background animation
        if (targetId === 'profile' && typeof window.initCloudChamber === 'function') {
            window.initCloudChamber();
        } else if (typeof window.stopCloudChamber === 'function') {
            window.stopCloudChamber();
        }

        // Handle research page specific cosmic ray background
        if (targetId === 'research') {
            if (typeof window.initCosmicRay === 'function') {
                window.initCosmicRay();
            }
        } else {
            if (typeof window.stopCosmicRay === 'function') {
                window.stopCosmicRay();
            }
        }

        // Handle personal page specific DUNE / SBND LArTPC background
        if (targetId === 'personal') {
            if (typeof window.initDuneLArTPC === 'function') {
                window.initDuneLArTPC();
            }
        } else {
            if (typeof window.stopDuneLArTPC === 'function') {
                window.stopDuneLArTPC();
            }
        }
    };

    // Event Delegation for Nav Links and Data-Target Buttons
    document.body.addEventListener('click', (e) => {
        const link = e.target.closest('a[data-target]');
        if (link) {
            e.preventDefault();
            const targetId = link.getAttribute('data-target');

            // Push state to history
            const newUrl = `#${targetId}`;
            if (window.location.hash !== newUrl) {
                window.history.pushState({ section: targetId }, '', newUrl);
            }
            navigateTo(targetId);
        }

        // Handle Table of Contents (TOC) smooth scrolling
        const scrollBtn = e.target.closest('[data-scroll]');
        if (scrollBtn) {
            e.preventDefault();
            const targetId = scrollBtn.getAttribute('data-scroll');

            if (targetId === 'introduction' || targetId === 'top') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                const targetEl = document.getElementById(targetId);
                if (targetEl) {
                    targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }
        }
    });

    // Close email tooltips when clicking outside
    document.addEventListener('click', (e) => {
        document.querySelectorAll('.email-tooltip.show').forEach(tooltip => {
            const wrapper = tooltip.closest('.email-wrapper');
            if (!wrapper || !wrapper.contains(e.target)) {
                tooltip.classList.remove('show');
            }
        });
    });

    // Handle back/forward navigation
    window.addEventListener('popstate', (e) => {
        let hash = window.location.hash.substring(1);
        if (!hash) hash = 'main';
        navigateTo(hash);
    });

    // Initial load route handling
    let initialHash = window.location.hash.substring(1);
    if (!initialHash || !document.getElementById(initialHash)) {
        initialHash = 'main';
        window.history.replaceState({ section: initialHash }, '', `#${initialHash}`);
    }
    navigateTo(initialHash);
});
