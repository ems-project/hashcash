import ProofWorker from './proof.ts?worker&inline';
import type { Challenge, ProofMessage } from './proof.js';

interface SubmissionResponse {
    success?: boolean;
    ouuid?: string;
    message?: string;
}

interface ProofProgress {
    attempts: number;
    elapsedMs: number;
    done: boolean;
}

interface Job {
    timer?: number;
    worker?: Worker;
}

/** Attach proof-of-work submission handlers to descendant forms with data-hashcash. */
export default function hashcash(
    target: ParentNode,
    onSubmitCallback?: ((form: HTMLFormElement) => void) | null,
    onSuccessCallback?: ((form: HTMLFormElement, ouuid: string) => void) | null,
    onErrorCallback?: ((form: HTMLFormElement, message: string) => void) | null,
    onProgressCallback?: ((form: HTMLFormElement, event: ProgressEvent<XMLHttpRequestEventTarget>) => void) | null,
    delimiter?: string | null,
    onProofProgress?: (form: HTMLFormElement, progress: ProofProgress) => void,
): { cancel(form: HTMLFormElement): boolean } {
    const jobs = new WeakMap<HTMLFormElement, Job>();

    function cancel(form: HTMLFormElement): boolean {
        const job = jobs.get(form);
        if (!job) return false;
        jobs.delete(form);
        if (job.timer !== undefined) clearTimeout(job.timer);
        job.worker?.terminate();
        return true;
    }

    function reportError(form: HTMLFormElement, message: string): void {
        if (onErrorCallback) onErrorCallback(form, message);
        else console.log(message);
    }

    function submit(form: HTMLFormElement, proof: string): void {
        const request = new XMLHttpRequest();
        request.open('POST', String(form.getAttribute('action')), true);
        request.setRequestHeader('X-Hashcash', proof);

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
                reportError(form, String(error));
            }
        });
        request.addEventListener('error', event => reportError(form, event.toString()));
        request.send(new FormData(form));
    }

    function start(form: HTMLFormElement, job: Job): void {
        if (jobs.get(form) !== job) return;
        job.timer = undefined;
        const cached = form.getAttribute('data-hashcash-value');
        if (cached) {
            jobs.delete(form);
            submit(form, cached);
            return;
        }

        function fail(message: string): void {
            if (jobs.get(form) !== job) return;
            cancel(form);
            reportError(form, message);
        }

        const challenge: Challenge = {
            challenge: form.getAttribute('data-hashcash') ?? '',
            algorithm: form.getAttribute('data-hashalgo') || 'sha256',
            difficulty: form.getAttribute('data-hashnoun') || '4',
            delimiter: delimiter || '|',
        };
        try {
            const worker = job.worker = new ProofWorker();
            worker.onerror = event => fail(event.message || 'Hashcash worker failed');
            worker.onmessageerror = () => fail('Invalid Hashcash worker message');
            worker.onmessage = ({ data }: MessageEvent<ProofMessage>) => {
                if (jobs.get(form) !== job) return;
                if ('error' in data) return fail(data.error);
                const { attempts, elapsedMs, proof } = data;
                onProofProgress?.(form, { attempts, elapsedMs, done: proof !== undefined });
                if (proof === undefined || jobs.get(form) !== job) return;
                cancel(form);
                form.setAttribute('data-hashcash-value', proof);
                submit(form, proof);
            };
            worker.postMessage(challenge);
        } catch (error) {
            fail(String(error));
        }
    }

    for (const form of target.querySelectorAll<HTMLFormElement>('form[data-hashcash]')) {
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (jobs.has(form)) return;
            const job: Job = {};
            jobs.set(form, job);
            job.timer = setTimeout(start, 50, form, job);
            onSubmitCallback?.(form);
        });
    }
    return { cancel };
}
