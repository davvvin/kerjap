class AnimEngine {
    constructor(applyStateCallback) {
        this.steps = [];
        this.currentStep = -1;
        this.autoTimer = null;
        this.applyStateCallback = applyStateCallback;

        document.addEventListener('change', (e) => {
            if (e.target && e.target.id === 'chkStepByStep') {
                this.syncStepButtons();
            } else if (e.target && e.target.id === 'speedSelect' && this.autoTimer) {
                // Restart interval smoothly at new speed
                clearInterval(this.autoTimer);
                this.autoTimer = setInterval(() => this.next(), this.getAutoDelay());
            }
        });

        // Keyboard shortcuts for stepping (ignored when typing in inputs/editor)
        document.addEventListener('keydown', (e) => {
            if (this.steps.length <= 1) return;
            const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
            if (e.target && e.target.closest && e.target.closest('.CodeMirror')) return;

            if (e.key === 'ArrowRight') {
                e.preventDefault();
                this.next();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                this.prev();
            } else if (e.key === ' ') {
                e.preventDefault();
                this.toggleAuto();
            }
        });
    }

    getAutoDelay() {
        const sel = document.getElementById('speedSelect');
        const ms = sel ? parseInt(sel.value, 10) : 1000;
        return (!isNaN(ms) && ms >= 100) ? ms : 1000;
    }

    syncStepButtons() {
        const btnPrev = document.getElementById('btnPrev');
        const btnNext = document.getElementById('btnNext');
        const chkStepByStep = document.getElementById('chkStepByStep');
        const isStepMode = chkStepByStep ? chkStepByStep.checked : false;
        const hasMultiStep = this.steps.length > 1;

        if (btnPrev) {
            const disabled = this.currentStep <= 0;
            btnPrev.disabled = disabled;
            btnPrev.classList.toggle('step-active', isStepMode && hasMultiStep && !disabled);
        }
        if (btnNext) {
            const disabled = this.currentStep >= this.steps.length - 1;
            btnNext.disabled = disabled;
            btnNext.classList.toggle('step-active', isStepMode && hasMultiStep && !disabled);
        }
    }

    loadSteps(stepsObj) {
        const chkStepByStep = document.getElementById('chkStepByStep');
        const isStepByStep = chkStepByStep ? chkStepByStep.checked : true;
        
        if (isStepByStep || stepsObj.length <= 1) {
            this.steps = stepsObj;
        } else {
            let finalStep = { ...stepsObj[stepsObj.length - 1] };
            finalStep.line = ""; // hapus highlight spesifik untuk tampilan instan
            finalStep.pgLine = null;
            this.steps = [finalStep];
        }

        this.currentStep = -1;
        this.stopAuto();

        // Clear any existing line highlight on new run
        if (typeof pgHighlightLine === 'function') pgHighlightLine(null);
        
        const btnPrev = document.getElementById('btnPrev');
        const btnNext = document.getElementById('btnNext');
        const btnAuto = document.getElementById('btnAuto');

        if (btnPrev) btnPrev.disabled = true;
        
        const hasNext = this.steps.length > 1;
        if (btnNext) btnNext.disabled = !hasNext;
        if (btnAuto) btnAuto.disabled = !hasNext;
        if (btnAuto) btnAuto.textContent = '▶ Auto';

        // Clear step-active from both on load; applyStep will re-set after first step
        if (btnPrev) btnPrev.classList.remove('step-active');
        if (btnNext) btnNext.classList.remove('step-active');

        const counter = document.getElementById('stepCounter');
        if (counter) {
            if (this.steps.length > 1) {
                counter.style.display = 'inline-block';
                counter.textContent = `1 / ${this.steps.length}`;
            } else {
                counter.style.display = 'none';
            }
        }
        
        this.next();
    }

    applyStep() {
        if (this.currentStep < 0 || this.currentStep >= this.steps.length) return;
        const step = this.steps[this.currentStep];

        // 1. Terapkan state ke kanvas masing-masing struktur data
        if (this.applyStateCallback) {
            this.applyStateCallback(step);
        }

        // 2. Perbarui tampilan kode
        const pre = document.getElementById('codePre');
        const codeDisplay = document.getElementById('codeDisplay');

        if (pre) {
            if (step.line) {
                pre.setAttribute('data-line', step.line);
            } else {
                pre.removeAttribute('data-line');
            }
        }

        if (codeDisplay && step.code !== undefined) {
            codeDisplay.textContent = step.code;
            if (window.Prism) Prism.highlightElement(codeDisplay);
        }

        // 3. Perbarui pesan status
        const msgEl = document.getElementById('msg');
        if (msgEl && step.msg) {
            msgEl.textContent = step.msg;
        }

        // 4. Perbarui status tombol navigasi dan indikator step
        this.syncStepButtons();

        const counter = document.getElementById('stepCounter');
        if (counter) {
            if (this.steps.length > 1) {
                counter.style.display = 'inline-block';
                counter.textContent = `${this.currentStep + 1} / ${this.steps.length}`;
            } else {
                counter.style.display = 'none';
            }
        }

        // 5. Highlight the active line in the CodeMirror playground editors
        if (typeof pgHighlightLine === 'function') {
            pgHighlightLine(step.pgLine !== undefined ? step.pgLine : null);
        }

        // 6. Update playground console output if step carries console state
        if (typeof pgUpdateConsole === 'function' && step.consoleOut !== undefined) {
            pgUpdateConsole(step.consoleOut);
        }

        if (this.currentStep === this.steps.length - 1) {
            this.stopAuto();
        }
    }

    next() {
        if (this.currentStep < this.steps.length - 1) {
            this.currentStep++;
            this.applyStep();
        }
    }

    prev() {
        if (this.currentStep > 0) {
            this.currentStep--;
            this.applyStep();
        }
    }

    toggleAuto() {
        const btnAuto = document.getElementById('btnAuto');
        if (this.autoTimer) {
            this.stopAuto();
        } else {
            if (this.currentStep === this.steps.length - 1) return;
            if (btnAuto) btnAuto.textContent = '❚❚ Pause';
            this.autoTimer = setInterval(() => {
                this.next();
            }, this.getAutoDelay());
        }
    }

    stopAuto() {
        const btnAuto = document.getElementById('btnAuto');
        if (this.autoTimer) clearInterval(this.autoTimer);
        this.autoTimer = null;
        if (btnAuto) btnAuto.textContent = '▶ Auto';
    }
}
