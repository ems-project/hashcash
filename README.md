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

The arguments are `target, onSubmit, onSuccess, onError, onProgress, delimiter`.
All except the target are optional. Pass `null` to skip a callback.
The progress callback receives the form and the XMLHttpRequest progress event.

By default, the client uses SHA-256, four leading hexadecimal zeros and
the separator `|`. Set `data-hashalgo` and `data-hashnoun` on the form to
override the algorithm and difficulty. The proof is cached in
`data-hashcash-value`. Clear it when changing the challenge.

## Development

Use Node.js 22.13+ and run `npm ci`.

- `npm test` builds the package and runs the regression tests with simulated browser APIs.
- `npm run typecheck` checks the TypeScript source without writing files.
- `npm run dev` builds unminified JavaScript and type declarations.
- `npm run build` (alias `npm run prod`) generates the ES module, standalone UMD bundle and TypeScript declarations in `dist/`.
