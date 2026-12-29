import CryptoJS from 'crypto-js';

interface SubmissionResponse {
    success?: boolean;
    ouuid?: string;
    message?: string;
}

function generateHashcash(form: HTMLFormElement, delimiter: string): string {
    const cached = form.getAttribute('data-hashcash-value');
    if (cached) return cached;

    const challenge = form.getAttribute('data-hashcash');
    const algorithm = (form.getAttribute('data-hashalgo') || 'sha256').toUpperCase();
    const digest = CryptoJS[algorithm as keyof typeof CryptoJS] as typeof CryptoJS.SHA256;
    const difficulty = form.getAttribute('data-hashnoun') || '4';
    const prefix = new RegExp(`^0{${difficulty}}`);
    const start = performance.now();
    let counter = 0;
    let value: string;
    do {
        const random = Math.random().toString(36).substring(2, 15);
        value = [difficulty, challenge, random].join(delimiter);
        counter++;
    } while (!prefix.test(digest(value).toString()));

    console.log(`Hashcash generated with ${counter} iterations in ${performance.now() - start} ms`);
    form.setAttribute('data-hashcash-value', value);
    return value;
}

/** Attach proof-of-work submission handlers to descendant forms with data-hashcash. */
export default function hashcash(
    target: ParentNode,
    onSubmitCallback?: ((form: HTMLFormElement) => void) | null,
    onSuccessCallback?: ((form: HTMLFormElement, ouuid: string) => void) | null,
    onErrorCallback?: ((form: HTMLFormElement, message: string) => void) | null,
    onProgressCallback?: ((form: HTMLFormElement, event: ProgressEvent<XMLHttpRequestEventTarget>) => void) | null,
    delimiter?: string | null,
): void {
    function submit(form: HTMLFormElement): void {
        const proof = generateHashcash(form, delimiter || '|');
        const request = new XMLHttpRequest();
        request.open('POST', String(form.getAttribute('action')), true);
        request.setRequestHeader('X-Hashcash', proof);

        function reportError(message: string): void {
            if (onErrorCallback) onErrorCallback(form, message);
            else console.log(message);
        }

        request.addEventListener('progress', event => {
            if (onProgressCallback) onProgressCallback(form, event);
            else console.log('progress');
        });
        request.addEventListener('load', event => {
            try {
                const response: SubmissionResponse = JSON.parse(request.responseText);
                if (response.ouuid && response.success) {
                    if (onSuccessCallback) onSuccessCallback(form, response.ouuid);
                    else console.log('Your submit id: ' + response.ouuid);
                    return;
                }
                throw response.message || event.toString();
            } catch (error) {
                reportError(String(error));
            }
        });
        request.addEventListener('error', event => reportError(event.toString()));
        request.send(new FormData(form));
    }

    console.log('Hashcash is initializing forms');
    for (const form of target.querySelectorAll<HTMLFormElement>('form[data-hashcash]')) {
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (onSubmitCallback) onSubmitCallback(form);
            else console.log('submit');
            // Give the browser time to render a waiting indicator before computing the proof.
            setTimeout(submit, 50, form);
        });
    }
}
