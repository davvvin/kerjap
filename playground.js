/**
 * AlgoMotion Shared Code Playground Engine (playground.js)
 * ────────────────────────────────────────────────────────
 * Reusable dual-pane Python (Skulpt) + Java (Local / Wandbox) playground,
 * dual-pane line highlighting, console output panel, file upload + main()
 * extractor, and collapsible TECH/TIP pill helper.
 *
 * Each data-structure page instantiates `new AlgoPlayground({ ... })` with
 * only its class templates, default main(), Python bridge, and Java token parser.
 */

// ── Shared Info Panels Toggle (TECH & TIP) ───────────────────
function toggleInfoPanel(type) {
    const isTech = type === 'tech';
    const panel = document.getElementById(isTech ? 'techPanel' : 'tipPanel');
    const btn = document.getElementById(isTech ? 'btnToggleTech' : 'btnToggleTip');
    if (!panel || !btn) return;

    const isVisible = panel.style.display !== 'none';
    panel.style.display = isVisible ? 'none' : 'block';
    btn.classList.toggle('active', !isVisible);
}

class AlgoPlayground {
    constructor(config) {
        this.config = Object.assign({
            className: 'DataStructure',
            pythonMethods: [],
            classLineMap: { python: {}, java: {} },
            editorHeight: '320px',
            localJavaUrl: 'http://localhost:3001/run/java',
            wandboxUrl: 'https://wandbox.org/api/compile.json',
            wandboxCompiler: 'openjdk-jdk-22+36',
            noStepsMessage: 'No operations were detected in your main().',
            bindGlobals: true
        }, config);

        this.editor = null;
        this.lockedEditor = null;
        this.currentLang = 'python';
        this.steps = [];
        this._highlightMainHandle = null;
        this._highlightLockedHandles = [];
        this._cmLoading = false;

        if (this.config.bindGlobals) {
            this.bindGlobals();
        }
    }

    bindGlobals() {
        window.pgInstance = this;
        window.initPlaygroundEditor = () => this.initEditors();
        window.switchLang = (lang) => this.switchLang(lang);
        window.resetCode = () => this.resetCode();
        window.runCode = () => this.runCode();
        window.handleFileUpload = (ev) => this.handleFileUpload(ev);
        window.pgHighlightLine = (pgLine) => this.highlightLine(pgLine);
        window.pgUpdateConsole = (text) => this.updateConsole(text);
    }

    // ── CodeMirror Lazy Loader & Dual-Pane Setup ──────────────
    initEditors() {
        if (this.editor) {
            setTimeout(() => {
                if (this.editor) this.editor.refresh();
                if (this.lockedEditor) this.lockedEditor.refresh();
            }, 50);
            return;
        }
        if (this._cmLoading) return;
        this._cmLoading = true;

        if (typeof window.CodeMirror === 'function') {
            this._createEditors();
            return;
        }

        const loadScript = (src, cb) => {
            const s = document.createElement('script');
            s.src = src;
            s.onload = cb;
            document.head.appendChild(s);
        };
        const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16';
        loadScript(CDN + '/codemirror.min.js', () => {
            loadScript(CDN + '/mode/python/python.min.js', () => {
                loadScript(CDN + '/mode/clike/clike.min.js', () => {
                    loadScript(CDN + '/addon/selection/active-line.min.js', () => {
                        loadScript(CDN + '/addon/edit/matchbrackets.min.js', () => {
                            this._createEditors();
                        });
                    });
                });
            });
        });
    }

    _createEditors() {
        const textarea = document.getElementById('codeEditor');
        const lockedMount = document.getElementById('lockedEditorMount');
        if (!textarea || !lockedMount) return;

        const isPy = this.currentLang === 'python';
        const mode = isPy ? 'python' : 'text/x-java';
        const height = this.config.editorHeight || '320px';

        this.editor = CodeMirror.fromTextArea(textarea, {
            mode: mode,
            theme: 'algomotion',
            lineNumbers: true,
            styleActiveLine: true,
            matchBrackets: true,
            indentUnit: 4,
            tabSize: 4,
            indentWithTabs: false,
            lineWrapping: false,
            autofocus: false,
            extraKeys: {
                'Tab': (cm) => cm.replaceSelection('    '),
                'Ctrl-Enter': () => this.runCode(),
                'Cmd-Enter': () => this.runCode()
            }
        });
        this.editor.setValue(isPy ? this.config.getPythonMain() : this.config.getJavaMain());
        this.editor.setSize('100%', height);

        this.lockedEditor = CodeMirror(lockedMount, {
            value: isPy ? this.config.pythonClassLocked : this.config.javaClassLocked,
            mode: mode,
            theme: 'algomotion',
            lineNumbers: true,
            readOnly: 'nocursor',
            indentUnit: 4,
            tabSize: 4,
            lineWrapping: false
        });
        this.lockedEditor.setSize('100%', height);

        setTimeout(() => {
            if (this.editor) this.editor.refresh();
            if (this.lockedEditor) this.lockedEditor.refresh();
        }, 60);
    }

    // ── Dual-Pane Line Highlighting ───────────────────────────
    highlightLine(pgLine) {
        if (this._highlightMainHandle !== null && this.editor) {
            try { this.editor.removeLineClass(this._highlightMainHandle, 'background', 'cm-activestep'); } catch (_) { }
            this._highlightMainHandle = null;
        }
        if (this._highlightLockedHandles.length && this.lockedEditor) {
            for (const h of this._highlightLockedHandles) {
                try { this.lockedEditor.removeLineClass(h, 'background', 'cm-activestep-class'); } catch (_) { }
            }
            this._highlightLockedHandles = [];
        }
        if (pgLine === null || pgLine === undefined) return;

        let mainLine = null;
        let lockedLines = [];

        if (typeof pgLine === 'number') {
            mainLine = pgLine;
        } else if (typeof pgLine === 'object') {
            if (typeof pgLine.main === 'number') mainLine = pgLine.main;
            else if (pgLine.editor !== 'locked' && typeof pgLine.line === 'number') mainLine = pgLine.line;

            if (Array.isArray(pgLine.locked)) lockedLines = pgLine.locked;
            else if (typeof pgLine.locked === 'number') lockedLines = [pgLine.locked];
            else if (pgLine.editor === 'locked' && typeof pgLine.line === 'number') lockedLines = [pgLine.line];
        }

        if (mainLine !== null && this.editor && mainLine >= 0 && mainLine < this.editor.lineCount()) {
            this._highlightMainHandle = this.editor.addLineClass(mainLine, 'background', 'cm-activestep');
            this.editor.scrollIntoView({ line: mainLine, ch: 0 }, 60);
        }

        if (lockedLines.length && this.lockedEditor) {
            const maxL = this.lockedEditor.lineCount();
            let firstValid = null;
            for (const ln of lockedLines) {
                if (typeof ln === 'number' && ln >= 0 && ln < maxL) {
                    this._highlightLockedHandles.push(
                        this.lockedEditor.addLineClass(ln, 'background', 'cm-activestep-class')
                    );
                    if (firstValid === null) firstValid = ln;
                }
            }
            if (firstValid !== null) {
                this.lockedEditor.scrollIntoView({ line: firstValid, ch: 0 }, 60);
            }
        }
    }

    // ── Console & Error Panels ────────────────────────────────
    updateConsole(text) {
        const panel = document.getElementById('consolePanel');
        const body = document.getElementById('consoleBody');
        if (!panel || !body) return;
        const clean = (text || '').replace(/\r\n/g, '\n');
        if (clean.trim().length > 0) {
            body.textContent = clean.replace(/\n$/, '');
            panel.style.display = 'block';
            body.scrollTop = body.scrollHeight;
        } else {
            body.textContent = '';
            panel.style.display = 'none';
        }
    }

    hideError() {
        const panel = document.getElementById('errorPanel');
        if (panel) panel.style.display = 'none';
        const retryBtn = document.getElementById('pgRetryBtn');
        if (retryBtn) retryBtn.style.display = 'none';
    }

    showError(title, msg, onRetry = null) {
        const titleEl = document.getElementById('errorTitle');
        const bodyEl = document.getElementById('errorBody');
        const panel = document.getElementById('errorPanel');
        if (!panel) return;

        if (titleEl) titleEl.textContent = title || 'Error';
        if (bodyEl) bodyEl.textContent = msg || 'Unknown error';

        let retryBtn = document.getElementById('pgRetryBtn');
        if (onRetry) {
            if (!retryBtn) {
                retryBtn = document.createElement('button');
                retryBtn.id = 'pgRetryBtn';
                retryBtn.className = 'pg-btn-secondary';
                retryBtn.style.cssText = 'margin: 8px 14px 12px; font-size: 11.5px; padding: 4px 14px; border-color: rgba(248,113,113,0.4); color: #fca5a5;';
                panel.appendChild(retryBtn);
            }
            retryBtn.textContent = 'Retry Execution';
            retryBtn.onclick = () => {
                this.hideError();
                onRetry();
            };
            retryBtn.style.display = 'inline-block';
        } else if (retryBtn) {
            retryBtn.style.display = 'none';
        }
        panel.style.display = 'block';
    }

    // ── Language Switching & Reset ────────────────────────────
    switchLang(lang) {
        this.currentLang = lang;
        const tabPy = document.getElementById('tabPython');
        const tabJava = document.getElementById('tabJava');
        if (tabPy) tabPy.classList.toggle('active', lang === 'python');
        if (tabJava) tabJava.classList.toggle('active', lang === 'java');

        const mainLabel = document.getElementById('mainPaneLabel');
        if (mainLabel) {
            mainLabel.textContent = lang === 'python' ? 'main() — editable' : 'main() — editable (Java)';
        }

        const guideEl = document.getElementById('pgHeaderGuide');
        if (guideEl && this.config.guideHtml) {
            const textHtml = lang === 'python' ? this.config.guideHtml.python : this.config.guideHtml.java;
            if (textHtml) {
                guideEl.innerHTML = `<span class="guide-tag">Guide</span> <span class="guide-text">${textHtml}</span>`;
            }
        }

        if (this.editor) {
            this.editor.setOption('mode', lang === 'python' ? 'python' : 'text/x-java');
            this.editor.setValue(lang === 'python' ? this.config.getPythonMain() : this.config.getJavaMain());
        }
        if (this.lockedEditor) {
            this.lockedEditor.setOption('mode', lang === 'python' ? 'python' : 'text/x-java');
            this.lockedEditor.setValue(lang === 'python' ? this.config.pythonClassLocked : this.config.javaClassLocked);
        }
        setTimeout(() => {
            if (this.editor) this.editor.refresh();
            if (this.lockedEditor) this.lockedEditor.refresh();
        }, 30);

        this.highlightLine(null);
        this.updateConsole('');
        this.hideError();
    }

    resetCode() {
        if (!this.editor) return;
        this.editor.setValue(
            this.currentLang === 'python' ? this.config.getPythonMain() : this.config.getJavaMain()
        );
        this.highlightLine(null);
        this.updateConsole('');
        this.hideError();
    }

    // ── File Upload & main() Extraction ───────────────────────
    handleFileUpload(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;

        const filename = file.name || 'code';
        const reader = new FileReader();
        reader.onload = (e) => {
            this.processUploadedCode(filename, e.target.result);
            event.target.value = '';
        };
        reader.readAsText(file);
    }

    processUploadedCode(filename, content) {
        const isJava = filename.endsWith('.java') ||
            /\bpublic\s+class\b/.test(content) ||
            /\bpublic\s+static\s+void\s+main\b/.test(content);
        const targetLang = isJava ? 'java' : 'python';

        this.switchLang(targetLang);

        const extracted = isJava
            ? AlgoPlayground.extractJavaMain(content)
            : AlgoPlayground.extractPyMain(content);

        if (this.editor) {
            this.editor.setValue(extracted);
            setTimeout(() => this.editor.refresh(), 40);
        }

        const guideEl = document.getElementById('pgHeaderGuide');
        if (guideEl) {
            const originalHtml = guideEl.innerHTML;
            guideEl.innerHTML = `<span class="guide-tag" style="background:rgba(46,160,67,0.2); color:#56d364;">Imported</span> <span class="guide-text">Loaded from <code>${filename}</code></span>`;
            setTimeout(() => {
                if (guideEl && guideEl.innerHTML.includes('Imported')) {
                    guideEl.innerHTML = originalHtml;
                }
            }, 3500);
        }
    }

    static extractJavaMain(code) {
        const mainMatch = code.match(/public\s+static\s+void\s+main\s*\([^)]*\)\s*\{/);
        if (!mainMatch) {
            return code.replace(/^\s*(?:package|import)\s+[^;]+;\s*/gm, '').trim();
        }
        const startIdx = mainMatch.index + mainMatch[0].length;
        let depth = 1;
        let endIdx = startIdx;
        for (let i = startIdx; i < code.length; i++) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}') {
                depth--;
                if (depth === 0) { endIdx = i; break; }
            }
        }
        return AlgoPlayground.dedentText(code.substring(startIdx, endIdx));
    }

    static extractPyMain(code) {
        if (code.includes('__main__')) {
            const m = code.match(/if\s+__name__\s*==\s*['"]__main__['"]\s*:\s*\r?\n([\s\S]+)/);
            if (m && m[1]) return AlgoPlayground.dedentText(m[1]);
        }
        const lines = code.split('\n');
        let insideClass = false;
        const bodyLines = [];
        for (const l of lines) {
            if (/^class\s+/.test(l)) { insideClass = true; continue; }
            if (insideClass) {
                if (/^\s+/.test(l) || l.trim() === '') continue;
                insideClass = false;
            }
            if (!insideClass && !/^(?:import|from)\s+/.test(l)) {
                bodyLines.push(l);
            }
        }
        const res = bodyLines.join('\n').trim();
        return res || code.trim();
    }

    static dedentText(text) {
        const lines = text.split('\n');
        let minIndent = Infinity;
        for (const l of lines) {
            if (!l.trim()) continue;
            const indent = l.match(/^\s*/)[0].length;
            if (indent < minIndent) minIndent = indent;
        }
        if (minIndent === Infinity) minIndent = 0;
        return lines.map(l => l.substring(minIndent)).join('\n').trim();
    }

    // ── Inline Python Runtime Line Instrumentation ────────────
    // Wraps ClassName(...) and <obj>.<method>(...) inline (0 newlines added)
    // while skipping single/double/triple-quoted string literals and # comments.
    static instrumentPythonMain(code, className, methodNames) {
        const lines = code.split('\n');
        let tripleQuote = null;
        const safeClass = className ? className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
        const classRe = safeClass ? new RegExp(`(^|[^.\\w])${safeClass}(?=\\s*\\()`, 'g') : null;
        const safeMethods = (methodNames || []).map(m => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        const methodRe = safeMethods
            ? new RegExp(`(^|[^.\\w])([A-Za-z_]\\w*(?:\\.[A-Za-z_]\\w*)*)\\.(${safeMethods})(?=\\s*\\()`, 'g')
            : null;

        return lines.map((line, lineIdx) => {
            let out = '';
            let codeBuf = '';
            let i = 0;

            const flushCode = () => {
                if (!codeBuf) return;
                let s = codeBuf;
                if (classRe) {
                    s = s.replace(classRe, `$1(_am_line(${lineIdx}) or ${className})`);
                }
                if (methodRe) {
                    s = s.replace(methodRe, `$1(_am_line(${lineIdx}) or $2).$3`);
                }
                out += s;
                codeBuf = '';
            };

            while (i < line.length) {
                if (tripleQuote) {
                    const closeIdx = line.indexOf(tripleQuote, i);
                    if (closeIdx === -1) {
                        out += line.slice(i);
                        i = line.length;
                    } else {
                        out += line.slice(i, closeIdx + 3);
                        i = closeIdx + 3;
                        tripleQuote = null;
                    }
                    continue;
                }

                const ch = line[i];
                if (ch === '#') {
                    flushCode();
                    out += line.slice(i);
                    break;
                }
                if (ch === '"' || ch === "'") {
                    flushCode();
                    const tri = line.slice(i, i + 3);
                    if (tri === '"""' || tri === "'''") {
                        tripleQuote = tri;
                        out += tri;
                        i += 3;
                    } else {
                        let j = i + 1;
                        while (j < line.length) {
                            if (line[j] === '\\') { j += 2; continue; }
                            if (line[j] === ch) { j++; break; }
                            j++;
                        }
                        out += line.slice(i, j);
                        i = j;
                    }
                    continue;
                }
                codeBuf += ch;
                i++;
            }
            flushCode();
            return out;
        }).join('\n');
    }

    // ── Execution Entry Point ─────────────────────────────────
    runCode() {
        if (this.currentLang === 'java') {
            this._runJava();
            return;
        }
        this._runPython();
    }

    // ── Python Runner (Skulpt) ────────────────────────────────
    _runPython() {
        if (!this.editor) {
            this.showError('Editor Error', 'Editor not ready. Try reopening the playground.');
            return;
        }

        const cfg = this.config;
        const userMain = this.editor.getValue();
        const instrumentedMain = AlgoPlayground.instrumentPythonMain(
            userMain, cfg.className, cfg.pythonMethods
        );
        const classCode = cfg.pythonClassLocked;
        const bridge = cfg.pythonBridge || '';

        const classLines = classCode.split('\n').length;
        const bridgeLines = bridge.split('\n').length;
        const fullCode = classCode + '\n' + bridge + '\n' + instrumentedMain;

        this.steps = [];
        const ctx = {
            userMain,
            steps: this.steps,
            currentLine: null,
            initLine: null,
            consoleBuf: '',
            classLines: cfg.classLineMap.python || {},
            pushStep: (stepObj) => {
                this.steps.push(Object.assign({ consoleOut: ctx.consoleBuf }, stepObj));
            }
        };
        this.updateConsole('');
        this.hideError();

        const runBtn = document.getElementById('runBtn');
        if (runBtn) {
            runBtn.disabled = true;
            runBtn.textContent = 'Running...';
        }

        Sk.configure({
            output: (text) => { ctx.consoleBuf += text; },
            read: (fname) => {
                if (Sk.builtinFiles && Sk.builtinFiles['files'][fname])
                    return Sk.builtinFiles['files'][fname];
                throw 'File not found: ' + fname;
            },
            __future__: Sk.python3
        });

        Sk.builtins['_am_line'] = new Sk.builtin.func((skLn) => {
            if (skLn && skLn.v !== undefined) ctx.currentLine = parseInt(skLn.v, 10);
            return Sk.builtin.none.none$;
        });

        if (typeof cfg.setupPythonBuiltins === 'function') {
            cfg.setupPythonBuiltins(ctx);
        }

        Sk.misceval.asyncToPromise(() => {
            return Sk.importMainWithBody('<stdin>', false, fullCode, true);
        }).then(() => {
            if (runBtn) {
                runBtn.disabled = false;
                runBtn.textContent = 'Run';
            }
            if (ctx.steps.length === 0 && !ctx.consoleBuf.trim()) {
                this.showError('No Steps Recorded', cfg.noStepsMessage);
                return;
            }
            if (ctx.steps.length > 0) {
                ctx.steps[ctx.steps.length - 1].consoleOut = ctx.consoleBuf;
            }
            if (typeof cfg.onRunComplete === 'function') {
                cfg.onRunComplete('python', ctx);
            }
            this.hideError();
            const initStep = typeof cfg.buildInitStep === 'function'
                ? cfg.buildInitStep('python', 'Python', ctx)
                : {
                    code: '# Playground started',
                    line: '',
                    msg: 'Starting...',
                    pgLine: ctx.initLine !== null
                        ? { main: ctx.initLine, locked: ctx.classLines.init || null }
                        : null,
                    consoleOut: ctx.steps.length === 0 ? ctx.consoleBuf : ''
                };
            cfg.animEngine.loadSteps([initStep, ...ctx.steps]);
        }).catch((err) => {
            if (runBtn) {
                runBtn.disabled = false;
                runBtn.textContent = 'Run';
            }
            this.updateConsole(ctx.consoleBuf);
            let title = 'Python Error';
            let detail = '';
            if (err && err.tp$name) {
                title = err.tp$name;
                detail = (err.args && err.args.v && err.args.v[0] && err.args.v[0].v)
                    ? String(err.args.v[0].v) : '';
                if (err.traceback && err.traceback[0]) {
                    const rawLine = err.traceback[0].lineno;
                    const userLine = rawLine - classLines - bridgeLines;
                    if (userLine > 0) {
                        detail = 'Line ' + userLine + ' in your main(): ' + detail;
                    } else {
                        detail = '(internal) ' + detail;
                    }
                }
            } else {
                detail = String(err);
            }
            this.showError(title, detail);
        });
    }

    // ── Java Runner (Local server -> Wandbox cloud fallback) ──
    async _runJava() {
        if (!this.editor) {
            this.showError('Editor Error', 'Editor not ready.');
            return;
        }

        const cfg = this.config;
        const userMain = this.editor.getValue();
        const headerPrefix = cfg.javaClassInstrumented.replace(/\s*}\s*$/, '') +
            '\n\n    public static void main(String[] args) {\n';
        const mainStartLine = headerPrefix.split('\n').length; // 1-indexed line where userMain line 0 starts
        const fullJava = headerPrefix + userMain + '\n    }\n}';

        const runBtn = document.getElementById('runBtn');
        const runningLabel = document.getElementById('runningLabel');
        if (runBtn) {
            runBtn.disabled = true;
            runBtn.textContent = 'Running...';
        }
        if (runningLabel) {
            runningLabel.classList.add('active');
            runningLabel.innerHTML = '<span>&#9654;</span> Compiling via Cloud Java Engine...';
        }
        this.hideError();
        this.updateConsole('');

        let stdout = '';
        let stderr = '';
        const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);

        if (isLocal) {
            if (runningLabel) runningLabel.innerHTML = '<span>&#9654;</span> Checking local Java runner...';
            let usedLocal = false;
            try {
                const ctrl = new AbortController();
                const timeoutId = setTimeout(() => ctrl.abort(), 2500);
                const localResp = await fetch(cfg.localJavaUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: fullJava }),
                    signal: ctrl.signal
                });
                clearTimeout(timeoutId);

                if (localResp.ok) {
                    const data = await localResp.json();
                    if (!data.stderr || (!data.stderr.includes('javac') && !data.stderr.includes('JDK_NOT_INSTALLED'))) {
                        stdout = data.stdout || '';
                        stderr = data.stderr || '';
                        usedLocal = true;
                    }
                }
            } catch (_) {
                // Local server offline or timed out — fall through to Wandbox
            }

            if (usedLocal) {
                if (runBtn) { runBtn.disabled = false; runBtn.textContent = 'Run'; }
                if (runningLabel) runningLabel.classList.remove('active');
                this._parseJavaOutput(stdout, stderr, 'Java (Local)', mainStartLine);
                return;
            }
            if (runningLabel) runningLabel.innerHTML = '<span>&#9654;</span> Compiling via Cloud Java Engine...';
        }

        const wandboxCtrl = new AbortController();
        const wandboxTimeout = setTimeout(() => wandboxCtrl.abort(), 7000);
        try {
            const clsRegex = new RegExp(`\\b${cfg.className}\\b`, 'g');
            const wandboxCode = fullJava.replace(clsRegex, 'prog');
            const cloudResp = await fetch(cfg.wandboxUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    compiler: cfg.wandboxCompiler,
                    code: wandboxCode,
                    options: ''
                }),
                signal: wandboxCtrl.signal
            });
            clearTimeout(wandboxTimeout);

            if (!cloudResp.ok) throw new Error('Cloud API returned status ' + cloudResp.status);
            const cloudData = await cloudResp.json();
            stdout = cloudData.program_output || '';
            stderr = cloudData.compiler_error || cloudData.program_error || '';
        } catch (cloudErr) {
            clearTimeout(wandboxTimeout);
            if (runBtn) { runBtn.disabled = false; runBtn.textContent = 'Run'; }
            if (runningLabel) runningLabel.classList.remove('active');
            const isTimeout = cloudErr.name === 'AbortError';
            const msg = isTimeout
                ? 'Cloud Java compiler request timed out (7s).\nWandbox took too long to respond. Please check your connection and click Retry.'
                : 'Could not reach the Cloud Java compiler (Wandbox API).\n\nPossible causes:\n  - No internet connection\n  - Wandbox cloud service temporarily unavailable\n\nPlease check your connection and click Retry.';
            this.showError('Java Runner Error', msg, () => this._runJava());
            return;
        }

        if (runBtn) { runBtn.disabled = false; runBtn.textContent = 'Run'; }
        if (runningLabel) runningLabel.classList.remove('active');
        this._parseJavaOutput(stdout, stderr, 'Java (Cloud)', mainStartLine);
    }

    _parseJavaOutput(stdout, stderr, sourceLabel, mainStartLine) {
        const cfg = this.config;
        if (stderr && stderr.trim()) {
            const errFileRe = new RegExp(`(?:${cfg.className}|Main|prog)\\.java:(\\d+)`, 'g');
            const cleanErr = stderr
                .replace(errFileRe, (match, lineStr) => {
                    const userLine = parseInt(lineStr, 10) - mainStartLine + 1;
                    return userLine > 0 ? 'Line ' + userLine + ' in your main()' : match;
                })
                .replace(/\bprog\b/g, cfg.className);
            this.showError('Java Compile / Runtime Error', cleanErr.trim());
            return;
        }

        this.steps = [];
        const ctx = {
            steps: this.steps,
            initLine: null,
            consoleBuf: '',
            classLines: cfg.classLineMap.java || {},
            state: typeof cfg.createJavaRunState === 'function' ? cfg.createJavaRunState() : {},
            pushStep: (stepObj) => {
                this.steps.push(Object.assign({ consoleOut: ctx.consoleBuf }, stepObj));
            }
        };

        const toMainLine = (rawLn) => {
            const n = parseInt(rawLn, 10);
            if (isNaN(n) || n < mainStartLine) return null;
            return n - mainStartLine;
        };

        for (const rawLine of stdout.replace(/\r\n/g, '\n').split('\n')) {
            const trimmed = rawLine.trim();
            if (!trimmed) continue;

            if (trimmed.startsWith('__AM__:')) {
                const parts = trimmed.split(':');
                const callerLine = toMainLine(parts[1]);
                const op = parts[2];
                const payload = parts.slice(3).join(':');
                if (typeof cfg.onJavaToken === 'function') {
                    cfg.onJavaToken(op, payload, callerLine, ctx);
                }
            } else {
                ctx.consoleBuf += rawLine + '\n';
            }
        }

        if (ctx.steps.length === 0 && !ctx.consoleBuf.trim()) {
            this.showError('No Steps Recorded', cfg.noStepsMessage);
            return;
        }

        if (ctx.steps.length > 0) {
            ctx.steps[ctx.steps.length - 1].consoleOut = ctx.consoleBuf;
        }

        if (typeof cfg.onRunComplete === 'function') {
            cfg.onRunComplete('java', ctx);
        }

        const initStep = typeof cfg.buildInitStep === 'function'
            ? cfg.buildInitStep('java', sourceLabel, ctx)
            : {
                code: `// [${sourceLabel}] Initialized`,
                line: '',
                msg: `${sourceLabel}: initialized`,
                pgLine: ctx.initLine !== null
                    ? { main: ctx.initLine, locked: ctx.classLines.init || null }
                    : null,
                consoleOut: ctx.steps.length === 0 ? ctx.consoleBuf : ''
            };
        cfg.animEngine.loadSteps([initStep, ...ctx.steps]);
    }
}
