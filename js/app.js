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

    // If sections are long and scrollable, animate elements when they appear
    const observerOptions = {
        threshold: 0.1,
        rootMargin: "0px 0px -50px 0px"
    };

    const scrollObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            }
        });
    }, observerOptions);

    const observeNewElements = (container) => {
        const fadeElements = container.querySelectorAll('.fade-up');
        fadeElements.forEach(el => {
            scrollObserver.observe(el);
        });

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

                    if (targetId === 'main' && typeof window.initParticles === 'function') {
                        window.initParticles();
                    }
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

            if (targetId === 'main' && typeof window.initParticles === 'function') {
                window.initParticles();
            }
        }
    };

    // Function to switch active section
    const navigateTo = async (targetId) => {
        // Fetch the view lazily
        await loadView(targetId);

        const targetSection = document.getElementById(targetId);
        if (!targetSection) return;

        // Reset zoomed bubbles without delay jitter
        document.querySelectorAll('.gate-btn.zoom-active').forEach(btn => {
            btn.classList.add('zoom-resetting');
            btn.classList.remove('zoom-active');
            setTimeout(() => btn.classList.remove('zoom-resetting'), 50);
        });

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

        // Handle profile specific background animation
        if (targetId === 'profile' && typeof window.initCloudChamber === 'function') {
            window.initCloudChamber();
        } else if (typeof window.stopCloudChamber === 'function') {
            window.stopCloudChamber();
        }

        // Handle personal page specific cosmic ray background
        if (targetId === 'personal') {
            if (typeof window.initCosmicRay === 'function') {
                window.initCosmicRay();
            }
        } else {
            if (typeof window.stopCosmicRay === 'function') {
                window.stopCosmicRay();
            }
        }
    };

    // Event Delegation for Nav Links and Data-Target Buttons
    document.body.addEventListener('click', (e) => {
        const link = e.target.closest('a[data-target]');
        if (link) {
            e.preventDefault();
            const targetId = link.getAttribute('data-target');

            if (link.classList.contains('gate-btn')) {
                if (link.classList.contains('zoom-active')) return;
                link.classList.add('zoom-active');

                // Wait shortly for button to slightly expand before changing page
                setTimeout(() => {
                    const newUrl = `#${targetId}`;
                    if (window.location.hash !== newUrl) {
                        window.history.pushState({ section: targetId }, '', newUrl);
                    }
                    navigateTo(targetId);
                }, 200);
            } else {
                // Push state to history
                const newUrl = `#${targetId}`;
                if (window.location.hash !== newUrl) {
                    window.history.pushState({ section: targetId }, '', newUrl);
                }
                navigateTo(targetId);
            }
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
