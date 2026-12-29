export interface Challenge {
    algorithm: string;
    difficulty: string;
    challenge: string;
    delimiter: string;
}
export type ProofMessage = {
    error: string;
} | {
    attempts: number;
    elapsedMs: number;
    proof?: string;
};
