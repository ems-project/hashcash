interface ProofProgress {
    attempts: number;
    elapsedMs: number;
    done: boolean;
}
/** Attach proof-of-work submission handlers to descendant forms with data-hashcash. */
export default function hashcash(target: ParentNode, onSubmitCallback?: ((form: HTMLFormElement) => void) | null, onSuccessCallback?: ((form: HTMLFormElement, ouuid: string) => void) | null, onErrorCallback?: ((form: HTMLFormElement, message: string) => void) | null, onProgressCallback?: ((form: HTMLFormElement, event: ProgressEvent<XMLHttpRequestEventTarget>) => void) | null, delimiter?: string | null, onProofProgress?: (form: HTMLFormElement, progress: ProofProgress) => void): {
    cancel(form: HTMLFormElement): boolean;
};
export {};
