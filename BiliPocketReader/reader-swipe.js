// Direct-manipulation page turns. Image zoom stays on the inner container;
// only these viewport-sized stages move during a swipe.
(function() {
    'use strict';
    const Toolbox = window.BilibiliToolbox;
    const AXIS_SLOP = 10;
    const DRAG_THRESHOLD = 24;
    const TURN_DISTANCE = 80; // CSS pixels, independent of viewport width/density
    const BLEND_DISTANCE = 240;
    const FLICK_SPEED = 0.5; // CSS pixels per millisecond
    const now = () => performance.now();
    const animationMode = reader => Toolbox.animations.normalizeAnimationMode(reader.animationMode);
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function releaseDecision(offset, velocity) {
        const sign = Math.sign(offset);
        const reversing = Math.abs(velocity) >= FLICK_SPEED && Math.sign(velocity) !== sign;
        return sign && !reversing && (Math.abs(offset) >= TURN_DISTANCE
            || (Math.abs(offset) >= 32 && Math.abs(velocity) >= FLICK_SPEED));
    }

    class ReaderSwipe {
        constructor(reader) {
            this.reader = reader;
            this.epoch = 0;
            this.motion = 0;
            this.slots = new Map();
            this.offset = 0;
            this.frame = null;
            this.players = [];
            this.prepareTimer = null;
            this.preparing = false;
            this.gesture = null;
        }

        ensureStage() {
            const r = this.reader;
            if (!r.el.pageStage) {
                const stage = document.createElement('div');
                stage.className = 'comic-page-stage comic-page-current';
                r.el.imgContainer.before(stage);
                stage.appendChild(r.el.imgContainer);
                r.el.pageStage = stage;
            }
            return r.el.pageStage;
        }

        setStageStyle(property, value) {
            if (this.reader.el.pageStage) this.reader.el.pageStage.style[property] = value;
            for (const { stage } of this.slots.values()) if (stage) stage.style[property] = value;
        }

        get hasVisuals() {
            return this.reader.transitionEnabled !== false || this.programmatic;
        }

        cancelMotion() {
            ++this.motion;
            for (const player of this.players) {
                player.onfinish = null;
                player.cancel();
            }
            this.players.length = 0;
            if (this.frame !== null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.animating = this.waiting = false;
        }

        reset(suppressTouch = true) {
            if (this.gesture && suppressTouch) this.reader.suppressRemainingTouch = true;
            ++this.epoch;
            this.cancelMotion();
            clearTimeout(this.prepareTimer);
            this.prepareTimer = null;
            this.preparing = false;
            this.gesture = null;
            this.offset = 0;
            this.visualSign = 0;
            this.programmatic = false;
            if (this.reader.el.pageStage) Object.assign(this.reader.el.pageStage.style,
                { transform: '', opacity: '', transition: '', willChange: '' });
            for (const slot of this.slots.values()) {
                slot.stage?.querySelectorAll('img').forEach(img => img.remove());
                slot.stage?.remove();
            }
            this.slots.clear();
        }

        schedule(delay = 120) {
            const r = this.reader;
            if (!r.isTouchDevice || !r.isOpen || !r.el.imgContainer?.firstChild) return;
            if (this.preparing || [-1, 1].every(direction =>
                !r.canTurnPage(direction) || this.slots.has(direction))) return;
            clearTimeout(this.prepareTimer);
            const epoch = this.epoch;
            this.prepareTimer = setTimeout(() => {
                this.prepareTimer = null;
                if (epoch !== this.epoch || !r.isOpen) return;
                this.preparing = true;
                // Decode the next group first, then the predecessor, yielding to
                // foreground rendering rather than decoding four originals at once.
                this.prepare(1).then(() => {
                    if (epoch === this.epoch) return this.prepare(-1);
                }).finally(() => {
                    if (epoch !== this.epoch) return;
                    this.preparing = false;
                });
            }, delay);
        }

        prepare(direction) {
            const r = this.reader;
            if (!r.isOpen || !r.canTurnPage(direction)) return Promise.resolve(null);
            const cached = this.slots.get(direction);
            if (cached) return cached.promise;
            const epoch = this.epoch;
            const slot = this.createSlot(direction);
            const { hint } = slot;
            slot.promise = (async () => {
                const target = direction < 0 ? await r.getPreviousPageGroupIndex()
                    : r.getNextPageGroupIndex();
                if (epoch !== this.epoch) return null;
                const result = await Toolbox.readerPageGroups.loadVisibleImages({
                    currentIndex: target, imgList: r.imgList, viewMode: r.effectiveViewMode,
                    loadImage: src => epoch === this.epoch ? r.loadImage(src) : Promise.resolve(null),
                    isWideImage: img => r.isWideImage(img)
                });
                if (epoch !== this.epoch || !result) return null;
                return this.fillSlot(slot, result, target, epoch);
            })().catch(() => null).then(ready => {
                if (!ready && epoch === this.epoch && hint) hint.textContent = '图片加载失败';
                return ready;
            });
            return slot.promise;
        }

        createSlot(direction) {
            const slot = { stage: null, hint: null, result: null };
            this.slots.set(direction, slot);
            if (!this.hasVisuals) return slot;
            const stage = document.createElement('div');
            stage.className = 'comic-page-stage comic-page-neighbor';
            stage.setAttribute('aria-hidden', 'true');
            const hint = document.createElement('span');
            hint.className = 'comic-page-loading';
            hint.textContent = '图片加载中…';
            stage.appendChild(hint);
            this.ensureStage().before(stage);
            Object.assign(slot, { stage, hint });
            this.write(this.offset);
            return slot;
        }

        async prepareDisplayImages(images, preserveParents = true) {
            // Previews preserve visible nodes; direct commits only clone repeats
            // within the destination spread, so one node can occupy both pages.
            const used = new Set(), clones = [];
            const prepared = images.map(img => {
                const duplicate = (preserveParents && img.parentElement) || used.has(img);
                used.add(img);
                if (!duplicate) return img;
                const clone = img.cloneNode(false);
                clones.push(clone);
                return clone;
            });
            await Promise.all(clones.map(img => img.decode().catch(() => {})));
            return prepared;
        }

        async fillSlot(slot, result, target, epoch) {
            const r = this.reader;
            if (!slot.stage) {
                slot.result = { ...result, index: target };
                return slot;
            }
            result.images = await this.prepareDisplayImages(result.images);
            if (epoch !== this.epoch) return null;
            const content = document.createElement('div');
            content.className = 'comic-swipe-images';
            content.style.flexDirection = r.isRightToLeft ? 'row-reverse' : 'row';
            const { sizes } = r.getImageDisplayLayout(result.images);
            result.images.forEach((img, i) => r.setupImg(img, sizes[i]));
            content.append(...result.images);
            slot.stage.replaceChildren(content);
            slot.result = { ...result, index: target };
            return slot;
        }

        async play(result, index, step, token) {
            const r = this.reader;
            const epoch = this.epoch;
            this.programmatic = true;
            this.width = r.viewportRect?.width || r.el.reader.clientWidth;
            const direction = Math.sign(step || index - r.displayedIndex) || 1;
            const slot = this.createSlot(direction);
            slot.promise = this.fillSlot(slot, result, index, epoch);
            await slot.promise;
            if (epoch !== this.epoch || token !== r.pageFlipToken || !r.isOpen) return;
            const side = direction * (r.isRightToLeft ? 1 : -1);
            this.animateTo(side * this.width, 0, () => this.commit(slot));
        }

        async commit(slot) {
            const r = this.reader;
            const result = slot.result;
            if (!slot.stage && new Set(result.images).size !== result.images.length) {
                const epoch = this.epoch;
                const motion = this.motion;
                const images = await this.prepareDisplayImages(result.images, false);
                if (epoch !== this.epoch || motion !== this.motion || !r.isOpen) return;
                result.images = images;
            }
            if (!slot.stage) {
                const step = result.index - r.displayedIndex;
                r.currentIndex = result.index;
                return r.render(true, step, result);
            }
            r.currentIndex = result.index;
            if (!this.programmatic) ++r.pageFlipToken;
            // Detach the preview before committing; commitImages schedules its
            // replacement once, with the new cache protections in place.
            this.reset();
            r.commitImages(result.images, 'immediate');
        }

        direction(offset) {
            return (offset > 0) !== this.reader.isRightToLeft ? -1 : 1;
        }

        get travelDistance() {
            return animationMode(this.reader) === 'parallel' ? this.width : BLEND_DISTANCE;
        }

        write(offset) {
            this.offset = offset;
            const stage = this.reader.el.pageStage;
            if (!stage) return;
            if (!this.hasVisuals) {
                stage.style.opacity = '1';
                stage.style.transform = 'none';
                for (const { stage: neighbor } of this.slots.values()) if (neighbor) neighbor.style.visibility = 'hidden';
                return;
            }
            const width = this.width || this.reader.viewportRect?.width || this.reader.el.reader.clientWidth;
            const mode = animationMode(this.reader);
            if (offset) this.visualSign = Math.sign(offset);
            const sign = this.visualSign || 0;
            const selected = this.direction(sign);
            // At article boundaries every style uses the same resistant nudge.
            const blend = mode !== 'parallel' && this.slots.has(selected);
            const progress = Math.min(1, Math.abs(offset) / this.travelDistance);
            // The two opacity ranges never overlap: halfway through the turn,
            // both stages are transparent and the selected reader background shows.
            const outgoing = Math.min(1, progress * 2);
            const incoming = Math.max(0, progress * 2 - 1);
            const shift = Toolbox.animations.FADE_SHIFT_DISTANCE;
            const active = this.gesture?.axis === 'x' || this.animating || this.waiting;
            stage.style.opacity = String(blend ? 1 - outgoing : 1);
            stage.style.transform = !blend ? `translate3d(${offset}px,0,0)`
                : mode === 'smooth' ? `translate3d(${sign * shift * outgoing}px,0,0) scale(${1 - 0.05 * outgoing})`
                : 'translate3d(0px,0,0)';
            for (const [direction, slot] of this.slots) {
                slot.stage.style.visibility = active && (!blend || (direction === selected && (progress > 0 || this.animating))) ? 'visible' : 'hidden';
                if (blend && direction !== selected) continue;
                const side = direction * (this.reader.isRightToLeft ? -1 : 1);
                slot.stage.style.opacity = String(blend ? incoming : 1);
                slot.stage.style.transform = !blend ? `translate3d(${offset + side * width}px,0,0)`
                    : mode === 'smooth' ? `translate3d(${-sign * shift * (1 - incoming)}px,0,0) scale(${0.95 + 0.05 * incoming})`
                    : 'translate3d(0px,0,0)';
            }
        }

        stopMotion(freeze = false) {
            if (freeze && this.animating) {
                const styles = getComputedStyle(this.reader.el.pageStage);
                if (animationMode(this.reader) === 'parallel' || !this.slots.has(this.direction(this.visualSign || this.offset))) {
                    this.offset = styles.transform === 'none' ? 0 : new DOMMatrixReadOnly(styles.transform).m41;
                } else {
                    const opacity = Number(styles.opacity);
                    const slot = this.slots.get(this.direction(this.visualSign));
                    const progress = opacity > 0 ? (1 - opacity) / 2
                        : (1 + Number(getComputedStyle(slot.stage).opacity)) / 2;
                    this.offset = this.visualSign * this.travelDistance * progress;
                }
            }
            this.cancelMotion();
            this.setStageStyle('transition', 'none');
            this.write(this.offset);
        }

        start(e) {
            const r = this.reader;
            if (this.programmatic) {
                r.currentIndex = r.displayedIndex;
                ++r.pageFlipToken;
                if (r.transitionEnabled === false) this.reset(false);
                else this.programmatic = false;
            }
            if (!r.el.imgContainer?.firstChild || r.currentIndex !== r.displayedIndex) return;
            if (r.transitionEnabled !== false) this.ensureStage();
            this.stopMotion(true);
            this.width = r.viewportRect?.width || r.el.reader.clientWidth;
            const touch = e.touches[0];
            const interrupted = Math.abs(this.offset) > 1;
            this.gesture = { x: touch.clientX, y: touch.clientY, origin: this.offset,
                distance: this.offset, offset: this.offset,
                deadZone: interrupted ? 0 : DRAG_THRESHOLD, axis: interrupted ? 'x' : null,
                samples: [{ x: touch.clientX, time: now() }] };
            // Keep the caught neighbor visible even while the finger is still.
            if (interrupted) this.write(this.offset);
            this.schedule(0);
        }

        move(e) {
            const g = this.gesture;
            if (!g) return false;
            const r = this.reader;
            const touch = e.touches[0];
            let dx = touch.clientX - g.x;
            const dy = touch.clientY - g.y;
            if (!g.axis) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_SLOP) return true;
                if (Math.abs(dy) > Math.abs(dx) * 1.2) g.axis = 'y';
                else if (Math.abs(dx) > Math.abs(dy) * 1.2) {
                    if (r.scale > 1.01) {
                        const scale = r.getRenderScale();
                        const limits = r.getPanLimits();
                        const nextX = r.initX + dx / scale;
                        const clampedX = r.clampPanValue(nextX, limits.maxX);
                        const excess = (nextX - clampedX) * scale;
                        if (Math.abs(excess) < AXIS_SLOP) return false;
                        r.translateX = clampedX;
                        r.translateY = r.clampPanValue(r.initY + dy / scale, limits.maxY);
                        r.applyTransform();
                        g.x = touch.clientX - excess;
                        dx = touch.clientX - g.x;
                    }
                    g.axis = 'x';
                    r.clearPendingTap();
                    r.cancelPreload();
                    r.setTransformTransition('none');
                    if (r.transitionEnabled !== false) this.setStageStyle('willChange', 'transform, opacity');
                } else return true;
            }
            if (g.axis === 'y') return r.scale <= 1.01;
            e.preventDefault();
            const distance = g.origin + dx;
            g.distance = distance;
            const raw = Math.sign(distance) * Math.max(0, Math.abs(distance) - g.deadZone) || 0;
            const direction = this.direction(raw);
            const canTurn = r.canTurnPage(direction);
            if (canTurn && !this.slots.has(direction)) this.prepare(direction);
            const offset = canTurn ? clamp(raw, -this.travelDistance, this.travelDistance)
                : Math.sign(raw) * 72 * (1 - Math.exp(-Math.abs(raw) / 180));
            const time = now();
            g.samples.push({ x: touch.clientX, time });
            g.samples = g.samples.filter(sample => time - sample.time <= 100);
            g.offset = offset;
            if (r.transitionEnabled === false) {
                this.offset = offset;
                return true;
            }
            if (this.frame === null) this.frame = requestAnimationFrame(() => {
                this.frame = null;
                this.write(g.offset);
            });
            return true;
        }

        animateTo(target, velocity, done) {
            this.stopMotion();
            const start = this.offset;
            const distance = Math.abs(target - start);
            const stage = this.reader.el.pageStage;
            if (!this.hasVisuals || !distance || !stage?.animate ||
                matchMedia('(prefers-reduced-motion: reduce)').matches) {
                this.write(target);
                done();
                return;
            }

            const sign = Math.sign(start || target);
            const neighbor = this.slots.get(this.direction(sign))?.stage;
            const blend = animationMode(this.reader) !== 'parallel' && neighbor;
            const middle = sign * BLEND_DISTANCE / 2;
            const crosses = blend && (start - middle) * (target - middle) < 0;
            const speed = 1 + Math.min(.35, Math.abs(velocity) * .15);
            const { FADE_ANIMATION_DURATION, FADE_SETTLE_DURATION, EXIT_EASING, ENTER_EASING } = Toolbox.animations;
            const motion = this.motion;
            this.animating = true;
            this.visualSign = sign;

            // Reuse the drag geometry for both tracks. Only read inline values,
            // so the browser can composite the entire release without a layout
            // flush, JS timers or a second animation at the midpoint.
            const tracks = [stage, neighbor].filter(Boolean).map(element => ({ element, frames: [] }));
            const sample = (position, offset, easing = 'linear') => {
                this.write(position);
                for (const { element, frames } of tracks) {
                    const { opacity, transform } = element.style;
                    frames.push({ opacity, transform, offset, easing });
                }
            };

            let duration;
            if (crosses) {
                const exit = Math.max(30, FADE_ANIMATION_DURATION * Math.abs(start - middle) / Math.abs(middle) / speed);
                const hold = 17;
                duration = exit + hold + FADE_SETTLE_DURATION / speed;
                sample(start, 0, EXIT_EASING);
                sample(middle, exit / duration);
                sample(middle, (exit + hold) / duration, ENTER_EASING);
            } else {
                const fraction = Math.min(1, distance / (blend ? Math.abs(middle) : this.width));
                const full = blend ? FADE_SETTLE_DURATION : 220;
                duration = Math.max(80, full * Math.sqrt(fraction) / speed);
                sample(start, 0, this.programmatic ? 'cubic-bezier(.3,0,.25,1)' : ENTER_EASING);
            }
            sample(target, 1);
            for (const { element, frames } of tracks) {
                this.players.push(element.animate(frames, { duration, fill: 'both' }));
            }
            this.players[0].onfinish = () => {
                if (motion !== this.motion) return;
                this.cancelMotion();
                done();
            };
        }

        end(e) {
            const g = this.gesture;
            if (!g) return false;
            if (e.type === 'touchcancel') {
                this.gesture = null;
                this.animateTo(0, 0, () => this.rest());
                return true;
            }
            if (g.axis !== 'x') {
                this.gesture = null;
                return g.axis === 'y' && this.reader.scale <= 1.01;
            }
            const finalTouch = e.changedTouches?.[0];
            if (finalTouch && finalTouch.clientX !== g.samples[g.samples.length - 1]?.x) {
                this.move({ touches: [finalTouch], preventDefault() {} });
            }
            e.preventDefault();
            if (this.frame !== null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.write(g.offset);
            const samples = g.samples.filter(sample => now() - sample.time <= 100);
            const first = samples[0], last = samples[samples.length - 1];
            const velocity = samples.length > 1 && last.time > first.time ? (last.x - first.x) / (last.time - first.time) : 0;
            const direction = this.direction(this.offset);
            const commit = this.reader.canTurnPage(direction) && releaseDecision(g.distance, velocity);
            this.gesture = null;
            this.reader.clearPendingTap();
            if (commit) void this.finishTurn(direction, velocity);
            else this.animateTo(0, velocity, () => this.rest());
            return true;
        }

        async finishTurn(direction, velocity) {
            let slot = this.slots.get(direction);
            if (!slot?.result) {
                const epoch = this.epoch, motion = this.motion;
                this.waiting = true;
                this.write(this.offset);
                slot = await this.prepare(direction);
                if (epoch !== this.epoch || motion !== this.motion || this.gesture) return;
            }
            if (!slot) {
                this.reader.showReaderMessage('图片加载失败，请重试', true);
                this.animateTo(0, 0, () => { this.reset(); this.schedule(); });
            } else if (!slot.stage) {
                await this.commit(slot);
            } else {
                this.animateTo(Math.sign(this.offset) * this.travelDistance, velocity, () => this.commit(slot));
            }
        }

        rest() {
            this.stopMotion();
            this.write(0);
            this.setStageStyle('willChange', '');
            this.reader.preloadImages();
        }
    }

    Toolbox.ReaderSwipe = ReaderSwipe;
    Toolbox.swipeReleaseDecision = releaseDecision;
})();
