import hashcash from '@elasticms/hashcash';

hashcash(
    document,
    form => form.reset(),
    (form, id) => console.log(form.action, id.toUpperCase()),
    (form, message) => console.error(form.action, message),
    (form, event) => console.log(form.action, event.loaded),
);
