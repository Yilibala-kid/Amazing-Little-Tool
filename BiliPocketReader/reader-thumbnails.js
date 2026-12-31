// Bilibili Toolbox - on-demand thumbnail navigation
(function() {
    'use strict';
    const Toolbox = window.BilibiliToolbox;

    function thumbnailSource(src) {
        try {
            const url = new URL(src);
            if (/(^|\.)hdslb\.com$/i.test(url.hostname)) {
                url.pathname = url.pathname.replace(/@.*$/, '') + '@240w.webp';
            }
            return url.href;
        } catch (_) { return src; }
    }

    function releaseThumbnail(card) {
        const image = card.querySelector('img');
        if (image) Toolbox.releaseImage(image);
    }

    function loadThumbnail(card, src) {
        if (card.querySelector('img')) return;
        const preview = card.querySelector('.comic-thumbnail-preview');
        preview.textContent = '';
        const image = document.createElement('img');
        image.alt = '';
        image.decoding = 'async';
        image.loading = 'lazy';
        image.draggable = false;
        image.onerror = () => {
            Toolbox.releaseImage(image);
            preview.textContent = '预览不可用';
        };
        preview.appendChild(image);
        image.src = thumbnailSource(src);
    }

    const methods = {
        isThumbnailsVisible() {
            return Boolean(this.el.thumbnailPanel?.open);
        },

        createThumbnailPanel() {
            const panel = document.createElement('dialog');
            panel.className = 'comic-thumbnails-panel';
            panel.id = 'comic-thumbnails-panel';
            panel.setAttribute('aria-label', '缩略图导航');
            const dialog = document.createElement('div');
            dialog.className = 'comic-thumbnails-dialog';
            const header = document.createElement('div');
            header.className = 'comic-thumbnails-header';
            const heading = document.createElement('div');
            heading.className = 'comic-thumbnails-heading';
            const title = document.createElement('h2');
            title.textContent = '缩略图导航';
            const thumbnailTotal = document.createElement('span');
            thumbnailTotal.className = 'comic-thumbnails-total';
            heading.append(title, thumbnailTotal);
            const close = document.createElement('button');
            close.type = 'button';
            close.className = 'comic-btn';
            close.textContent = '关闭';
            close.setAttribute('aria-label', '关闭缩略图导航');
            const grid = document.createElement('div');
            grid.className = 'comic-thumbnails-grid';
            const switchView = document.createElement('button');
            switchView.type = 'button';
            switchView.className = 'comic-btn comic-thumbnail-switch';
            // Opening the dialog must not summon the on-screen keyboard.
            switchView.autofocus = true;
            const pageInput = document.createElement('input');
            pageInput.className = 'comic-page-input';
            pageInput.inputMode = 'numeric';
            pageInput.enterKeyHint = 'go';
            pageInput.autocomplete = 'off';
            pageInput.placeholder = '页码';
            pageInput.title = '输入页码后回车跳转';
            pageInput.setAttribute('aria-label', '输入页码');
            header.append(heading, pageInput, switchView, close);
            dialog.append(header, grid);
            panel.appendChild(dialog);
            this.el.reader.appendChild(panel);
            Object.assign(this.el, { thumbnailPanel: panel, thumbnailGrid: grid, thumbnailTotal, pageInput });
            const on = (...args) => this.eventBag.on(...args);
            on(pageInput, 'focus', () => pageInput.select());
            on(pageInput, 'input', () => pageInput.setCustomValidity(''));
            on(pageInput, 'keydown', event => {
                if (event.key !== 'Enter' || event.isComposing) return;
                event.preventDefault();
                const raw = pageInput.value.trim();
                const page = Number(raw);
                if (!/^[1-9]\d*$/.test(raw) || page > this.imgList.length) {
                    pageInput.setCustomValidity(`请输入 1 到 ${this.imgList.length} 之间的页码`);
                    pageInput.reportValidity();
                    return;
                }
                this.hideThumbnails(true);
                this.jumpToImage(page - 1);
            });
            const setFilm = enabled => {
                this.thumbnailFilm = enabled;
                panel.classList.toggle('is-film', enabled);
                switchView.textContent = enabled ? '网格' : '胶片';
                switchView.title = enabled ? '切换到纵向网格' : '切换到横向胶片';
                switchView.appendChild(Toolbox.icon(enabled ? 'grid' : 'film'));
            };
            setFilm(this.thumbnailFilm ?? window.innerWidth >= 768);
            on(switchView, 'click', () => {
                setFilm(!this.thumbnailFilm);
                this.centerThumbnail();
            });
            on(grid, 'wheel', event => {
                if (!this.thumbnailFilm || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
                event.preventDefault();
                const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? grid.clientWidth : 1;
                grid.scrollLeft += event.deltaY * unit * (grid.dir === 'rtl' ? -1 : 1);
            }, { passive: false });
            on(close, 'click', () => this.hideThumbnails(true));
            on(panel, 'cancel', event => {
                event.preventDefault();
                this.hideThumbnails(true);
            });
            on(panel, 'click', event => {
                event.stopPropagation();
                if (event.target === panel) this.hideThumbnails(true);
            });
            // Keep scrolling and gestures inside the navigator out of reader controls.
            for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel', 'pointerdown']) {
                on(panel, type, event => event.stopPropagation(), { passive: true });
            }
            on(grid, 'click', event => {
                const card = event.target.closest('.comic-thumbnail');
                if (!card || !grid.contains(card)) return;
                const index = Number(card.dataset.index);
                this.hideThumbnails(true);
                this.jumpToImage(index);
            });
            on(panel, 'keydown', event => {
                event.stopPropagation();
                const cards = Array.from(grid.children);
                const index = cards.indexOf(document.activeElement);
                let next = null;
                if (index >= 0) {
                    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                        const forward = (event.key === 'ArrowLeft') === (grid.dir === 'rtl');
                        next = Math.max(0, Math.min(cards.length - 1, index + (forward ? 1 : -1)));
                    }
                    if (event.key === 'Home') next = 0;
                    if (event.key === 'End') next = cards.length - 1;
                }
                if (next !== null) {
                    event.preventDefault();
                    cards[next].focus();
                }
            });
        },

        centerThumbnail(focus = false) {
            const grid = this.el.thumbnailGrid;
            const current = grid.children[this.displayedIndex] || grid.firstElementChild;
            if (!current) return;
            if (focus) current.focus({ preventScroll: true });
            grid.scrollLeft = current.offsetLeft - (grid.clientWidth - current.offsetWidth) / 2;
            grid.scrollTop = current.offsetTop - (grid.clientHeight - current.offsetHeight) / 2;
        },

        toggleThumbnails() {
            if (this.isThumbnailsVisible()) { this.hideThumbnails(true); return; }
            if (!this.isOpen || this.isSelectingScreenshot || !this.imgList.length) return;
            this.hideSettingsPanel();
            this.clearPendingTap();
            this.showControls();
            if (!this.el.thumbnailPanel) this.createThumbnailPanel();
            const { thumbnailPanel: panel, thumbnailGrid: grid, thumbnailTotal, pageInput } = this.el;
            thumbnailTotal.textContent = `共${this.imgList.length}页`;
            // Keep indices, focus order and lazy loading in page order in either layout.
            grid.dir = this.isRightToLeft ? 'rtl' : 'ltr';
            pageInput.value = '';
            pageInput.setCustomValidity('');
            pageInput.setAttribute('aria-label', `输入页码，共 ${this.imgList.length} 页`);
            const fragment = document.createDocumentFragment();
            this.imgList.forEach((_src, index) => {
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'comic-thumbnail';
                card.dataset.index = String(index);
                card.setAttribute('aria-label', `第 ${index + 1} 页`);
                const preview = document.createElement('span');
                preview.className = 'comic-thumbnail-preview';
                const label = document.createElement('span');
                label.className = 'comic-thumbnail-number';
                label.textContent = String(index + 1);
                card.append(preview, label);
                fragment.appendChild(card);
            });
            grid.replaceChildren(fragment);
            this.el.reader.classList.add('thumbnails-open');
            panel.showModal();
            this.el.thumbnailsBtn.setAttribute('aria-expanded', 'true');
            this.syncThumbnailSelection();
            this.centerThumbnail(true);
            if (typeof IntersectionObserver === 'function') {
                this.thumbnailObserver = new IntersectionObserver(entries => {
                    if (!this.isThumbnailsVisible()) return;
                    for (const entry of entries) {
                        if (!grid.contains(entry.target)) continue;
                        if (entry.isIntersecting) loadThumbnail(entry.target, this.imgList[Number(entry.target.dataset.index)]);
                        else releaseThumbnail(entry.target);
                    }
                }, { root: grid, rootMargin: '160px 96px' });
                for (const card of grid.children) this.thumbnailObserver.observe(card);
            } else {
                // Native lazy loading is the fallback for browsers without observers.
                for (const card of grid.children) loadThumbnail(card, this.imgList[Number(card.dataset.index)]);
            }
        },

        syncThumbnailSelection() {
            if (!this.isThumbnailsVisible()) return;
            const start = this.displayedIndex;
            for (const card of this.el.thumbnailGrid.children) {
                const index = Number(card.dataset.index);
                const selected = index >= start && index < start + this.activePageCount;
                card.classList.toggle('is-current', selected);
                card.setAttribute('aria-current', selected ? 'page' : 'false');
                card.setAttribute('aria-label', `第 ${index + 1} 页${selected ? '，当前显示' : ''}`);
            }
        },

        hideThumbnails(restoreFocus = false) {
            this.thumbnailObserver?.disconnect();
            this.thumbnailObserver = null;
            if (!this.el.thumbnailPanel) return;
            if (this.el.thumbnailPanel.open) this.el.thumbnailPanel.close();
            this.el.reader.classList.remove('thumbnails-open');
            this.el.thumbnailsBtn.setAttribute('aria-expanded', 'false');
            for (const card of this.el.thumbnailGrid.children) releaseThumbnail(card);
            this.el.thumbnailGrid.replaceChildren();
            if (restoreFocus) {
                this.showControls();
                this.el.thumbnailsBtn.focus({ preventScroll: true });
            }
        }
    };

    Toolbox.readerThumbnails = { attach: reader => Toolbox.attachMethods(reader, methods) };
})();
