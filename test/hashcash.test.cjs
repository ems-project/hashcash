const { test } = require('node:test');
const assert = require('node:assert/strict');
const hashcash = require('..');

function makeForm(attributes = {}) {
    return {
        attributes: { action: '/submit', 'data-hashcash': 'test', ...attributes },
        getAttribute(name) { return this.attributes[name] ?? null; },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        addEventListener(name, listener) {
            assert.equal(name, 'submit');
            this.submit = () => {
                const event = { target: this };
                let prevented = false;
                event.preventDefault = () => { prevented = true; };
                listener(event);
                assert.ok(prevented);
            };
        }
    };
}

function setup(t, forms, delimiter) {
    const requests = [];
    const pending = [];
    const callbacks = {
        submit: t.mock.fn(), success: t.mock.fn(),
        error: t.mock.fn(), progress: t.mock.fn(), proof: t.mock.fn()
    };
    t.mock.method(console, 'log', () => {});
    t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
        pending.push({ delay, run: () => fn(...args) });
    });

    // Execute Vite's inline worker in an isolated context with a deterministic clock.
    const workers = [];
    const originalWorker = globalThis.Worker;
    globalThis.Worker = class {
        constructor(url) {
            workers.push(this);
            this.source = decodeURIComponent(url.slice(url.indexOf(',') + 1));
        }
        postMessage(data) { this.input = data; }
        terminate() { this.terminated = true; }
        run() {
            let time = 0;
            const self = { postMessage: data => this.onmessage({ data }) };
            require('node:vm').runInNewContext(this.source, {
                self, Math, TextEncoder, performance: { now: () => time += 100 }
            });
            self.onmessage({ data: this.input });
        }
    };
    t.after(() => {
        if (originalWorker === undefined) delete globalThis.Worker;
        else globalThis.Worker = originalWorker;
    });

    const originalXHR = globalThis.XMLHttpRequest;
    const originalFormData = globalThis.FormData;
    t.after(() => {
        if (originalXHR === undefined) delete globalThis.XMLHttpRequest;
        else globalThis.XMLHttpRequest = originalXHR;
        globalThis.FormData = originalFormData;
    });
    globalThis.FormData = class {
        constructor(form) { this.form = form; }
    };
    globalThis.XMLHttpRequest = class extends EventTarget {
        headers = {};
        open(...args) { this.openArgs = args; }
        setRequestHeader(name, value) { this.headers[name] = value; }
        send(body) { this.body = body; requests.push(this); }
    };

    const target = {
        querySelectorAll(selector) {
            assert.equal(selector, 'form[data-hashcash]');
            return forms;
        }
    };
    const controller = hashcash(target, callbacks.submit, callbacks.success, callbacks.error, callbacks.progress, delimiter, callbacks.proof);
    return { requests, pending, callbacks, controller, workers };
}

// Each sequence is bounded so a regression cannot leave the proof loop running.
function fixedRandom(t, ...inputs) {
    return t.mock.method(Math, 'random', () => {
        assert.ok(inputs.length, 'Unexpected proof attempt');
        return inputs.shift() / 1048576;
    });
}

test('submit is intercepted and the POST is deferred for 50 ms', t => {
    const first = makeForm();
    const second = makeForm({ 'data-hashcash-value': 'cached', action: '/second' });
    const { requests, pending, callbacks } = setup(t, [first, second]);
    fixedRandom(t);
    second.submit();
    assert.equal(callbacks.submit.mock.calls[0].arguments[0], second);
    assert.equal(requests.length, 0);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].delay, 50);
    pending[0].run();
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].openArgs, ['POST', '/second', true]);
    assert.equal(requests[0].headers['X-Hashcash'], 'cached');
    assert.equal(requests[0].body.form, second);
});

test('default SHA256 retries, stores the proof and reuses it on resubmission', t => {
    const form = makeForm();
    const { requests, pending, workers, callbacks } = setup(t, [form]);
    // SHA256 prefixes for the two candidates are 0001 and 0000.
    const random = fixedRandom(t, 7261, 63764);
    for (let i = 0; i < 2; i++) {
        form.submit();
        pending[i].run();
        assert.equal(workers.length, 1);
        if (i === 0) {
            assert.equal(requests.length, 0);
            workers[0].run();
            assert.ok(workers[0].terminated);
            assert.deepEqual(callbacks.proof.mock.calls.map(call => call.arguments), [
                [form, { attempts: 1, elapsedMs: 100, done: false }],
                [form, { attempts: 2, elapsedMs: 200, done: true }]
            ]);
        }
        assert.equal(random.mock.callCount(), 2);
        assert.equal(form.getAttribute('data-hashcash-value'), '4|test|26t5ljtt9');
        assert.equal(requests[i].headers['X-Hashcash'], '4|test|26t5ljtt9');
    }
});

test('algorithm, difficulty and separator can be overridden', t => {
    const form = makeForm({ 'data-hashalgo': 'sha1', 'data-hashnoun': '1' });
    const { requests, pending, workers, callbacks } = setup(t, [form], ':');
    fixedRandom(t, 1, 47);
    form.submit();
    pending[0].run();
    workers[0].run();
    assert.equal(callbacks.error.mock.callCount(), 0);
    assert.equal(requests[0].headers['X-Hashcash'], '1:test:0023a98uxr');
});

function submitted(t) {
    const form = makeForm({ 'data-hashcash-value': 'cached' });
    const { requests, pending, callbacks } = setup(t, [form]);
    fixedRandom(t);
    form.submit();
    pending[0].run();
    return { form, request: requests[0], ...callbacks };
}

test('progress forwards the event and success returns the submission id', t => {
    const { form, request, progress, success, error } = submitted(t);
    const event = new Event('progress');
    request.dispatchEvent(event);
    assert.deepEqual(progress.mock.calls[0].arguments, [form, event]);
    request.responseText = '{"success":true,"ouuid":"abc"}';
    request.dispatchEvent(new Event('load'));
    assert.deepEqual(success.mock.calls[0].arguments, [form, 'abc']);
    assert.equal(error.mock.callCount(), 0);
});

test('network errors include the submitted form', t => {
    const { form, request, success, error } = submitted(t);
    const event = new Event('error');
    request.dispatchEvent(event);
    assert.deepEqual(error.mock.calls[0].arguments, [form, event.toString()]);
    assert.equal(success.mock.callCount(), 0);
});

for (const [name, response, expected] of [
    ['server rejection', '{"success":false,"ouuid":"abc","message":"Rejected"}', 'Rejected'],
    ['missing submission id', '{"success":true}', new Event('load').toString()],
    ['malformed JSON', '<html>', /^SyntaxError/]
]) {
    test(name, t => {
        const { form, request, success, error } = submitted(t);
        request.responseText = response;
        request.dispatchEvent(new Event('load'));
        assert.equal(success.mock.callCount(), 0);
        assert.equal(error.mock.callCount(), 1);
        const [target, message] = error.mock.calls[0].arguments;
        assert.equal(target, form);
        if (expected instanceof RegExp) assert.match(message, expected);
        else assert.equal(message, expected);
    });
}

test('ES module exposes the default initializer', async () => {
    const { default: initialize } = await import('@elasticms/hashcash');
    assert.equal(typeof initialize, 'function');
});

test('standalone script exposes hashcash in the browser', () => {
    const { readFileSync } = require('node:fs');
    const { runInNewContext } = require('node:vm');
    const browser = {};
    runInNewContext(readFileSync(require.resolve('..'), 'utf8'), browser);
    assert.equal(typeof browser.hashcash, 'function');
});

test('cancel before startup only affects the selected form', t => {
    const first = makeForm();
    const second = makeForm({ 'data-hashcash-value': 'cached' });
    const { pending, workers, controller, requests } = setup(t, [first, second]);
    first.submit();
    second.submit();
    assert.equal(controller.cancel(first), true);
    assert.equal(controller.cancel(first), false);
    pending.forEach(timer => timer.run());
    assert.equal(workers.length, 0);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.form, second);
    assert.equal(controller.cancel(second), false);
});

test('cancel terminates the worker and ignores late replies after retry', t => {
    const form = makeForm();
    const { pending, workers, controller, requests, callbacks } = setup(t, [form]);
    form.submit();
    pending[0].run();
    form.submit();
    assert.equal(pending.length, 1);
    assert.equal(controller.cancel(form), true);
    assert.ok(workers[0].terminated);
    form.submit();
    pending[1].run();
    workers[0].onmessage({ data: { proof: 'stale' } });
    assert.equal(form.getAttribute('data-hashcash-value'), null);
    assert.equal(requests.length, 0);
    assert.equal(callbacks.proof.mock.callCount(), 0);
    fixedRandom(t, 63764);
    workers[1].run();
    assert.equal(requests.length, 1);
});

for (const attributes of [{ 'data-hashalgo': 'unknown' }, { 'data-hashnoun': '65' }]) {
    test('invalid configuration reports an error: ' + JSON.stringify(attributes), t => {
        const form = makeForm(attributes);
        const { pending, workers, requests, callbacks } = setup(t, [form]);
        form.submit();
        pending[0].run();
        fixedRandom(t);
        workers[0].run();
        assert.equal(callbacks.error.mock.calls[0].arguments[0], form);
        assert.ok(workers[0].terminated);
        assert.equal(requests.length, 0);
    });
}

test('worker errors release the form and reach the error callback', t => {
    const form = makeForm();
    const { pending, workers, callbacks, requests } = setup(t, [form]);
    form.submit();
    pending[0].run();
    workers[0].onerror({ message: 'Worker blocked' });
    assert.ok(workers[0].terminated);
    assert.deepEqual(callbacks.error.mock.calls[0].arguments, [form, 'Worker blocked']);
    assert.equal(requests.length, 0);
    form.submit();
    assert.equal(pending.length, 2);
});
