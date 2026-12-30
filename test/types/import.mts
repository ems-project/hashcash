import hashcash from '@elasticms/hashcash';

const controller = hashcash(
    document,
    form => form.reset(),
    (form, id) => console.log(form.action, id.toUpperCase()),
    (form, message) => console.error(form.action, message),
    (form, event) => console.log(form.action, event.loaded),
    null,
    (form, progress) => {
        if (!progress.done && progress.elapsedMs > 5000) controller.cancel(form);
    },
);
