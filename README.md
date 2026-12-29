# @elasticms/hashcash

Submit HTML forms with a browser-generated Hashcash proof in the
`X-Hashcash` request header.

```sh
npm install @elasticms/hashcash
```

```html
<form action="/submit" data-hashcash="server-issued-challenge">
  <button type="submit">Send</button>
</form>
```

```ts
import hashcash from '@elasticms/hashcash';

hashcash(
    document,
    form => console.log('Submitting', form),
    (form, ouuid) => console.log('Submitted', ouuid),
    (form, message) => console.error(message),
);
```

For a standalone browser script, load `dist/main.js` and call
`window.hashcash(document)` after the forms have been rendered.
CommonJS consumers can use `require('@elasticms/hashcash')`.

The arguments are `target, onSubmit, onSuccess, onError, onProgress, delimiter, onProofProgress`.
All except the target are optional. Pass `null` to skip a callback.
The original `onProgress` callback receives the form and the XMLHttpRequest progress event.

By default, the client uses SHA-256, four leading hexadecimal zeros and
the separator `|`. Set `data-hashalgo` and `data-hashnoun` on the form to
override the algorithm and difficulty. The proof is cached in
`data-hashcash-value`. Clear it when changing the challenge.

## Proof progress and cancellation

The bundled Web Worker uses `@noble/hashes`. No separate worker file is needed.
If your site restricts workers with a Content Security Policy, the inline
worker needs `blob:` in `worker-src`. Worker startup failures go to `onError`.

Use this example instead of the initialization above. Give the form the ID
`contact` and place these controls inside it.

```html
<button type="button" id="cancel" disabled>Cancel calculation</button>
<span id="status" role="status"></span>
<span id="attempts"></span>
```

```ts
import hashcash from '@elasticms/hashcash';

const form = document.querySelector<HTMLFormElement>('#contact')!;
const cancel = form.querySelector<HTMLButtonElement>('#cancel')!;
const status = form.querySelector('#status')!;
const count = form.querySelector('#attempts')!;

function update(message: string, computing = false) {
    status.textContent = message;
    cancel.disabled = !computing;
    count.textContent = '';
}

const controller = hashcash(
    form.parentElement!, // this example assumes one Hashcash form in the container
    f => f.dataset.hashcashValue ? update('Sending') : update('Calculating proof', true),
    () => update('Sent'),
    (_, message) => update(message),
    null,
    null,
    (_, { attempts, elapsedMs, done }) => {
        if (done) update('Sending');
        else count.textContent = attempts + ' attempts in ' + Math.round(elapsedMs) + ' ms';
    },
);
cancel.addEventListener('click', () => {
    if (controller.cancel(form)) update('Calculation cancelled');
});
```

The worker reports attempts and elapsed milliseconds roughly every 100 ms,
then emits a final update with `done: true`. Cached proofs skip calculation
and these updates. The number of attempts needed is unpredictable.
Keep frequent updates outside the live region to avoid repeated announcements.

`cancel(form)` returns true when it stops a pending timer or running worker.
Cancellation is silent and allows immediate resubmission. It does not abort
an HTTP request already sent. Repeated submissions during calculation are ignored.
Cancel pending work before changing the challenge and clearing the cached proof.

Supported algorithm names are `sha256`, `sha224`, `sha384`, `sha512`, `sha1`,
`md5`, `ripemd160` and `sha3` (legacy CryptoJS Keccak-512). Names are
case-insensitive. Unknown algorithms and invalid difficulty values trigger
`onError` without submitting the form.

## Development

Use Node.js 22.13+ and run `npm ci`.

- `npm test` builds the package and runs the regression tests with simulated browser APIs.
- `npm run typecheck` checks the TypeScript source without writing files.
- `npm run dev` builds unminified JavaScript and type declarations.
- `npm run build` (alias `npm run prod`) generates the ES module, standalone UMD bundle and TypeScript declarations in `dist/`.
