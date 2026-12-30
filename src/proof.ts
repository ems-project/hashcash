import { sha224, sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { md5, ripemd160, sha1 } from '@noble/hashes/legacy.js';
import { keccak_512 } from '@noble/hashes/sha3.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export interface Challenge {
    algorithm: string;
    difficulty: string;
    challenge: string;
    delimiter: string;
}

export type ProofMessage =
    | { error: string }
    | { attempts: number; elapsedMs: number; proof?: string };

// CryptoJS.SHA3 used Keccak with a default output length of 512 bits.
const algorithms = new Map(Object.entries({
    sha224, sha256, sha384, sha512, sha1, md5, ripemd160, sha3: keccak_512,
}));

function send(message: ProofMessage): void {
    self.postMessage(message);
}

self.onmessage = ({ data }: MessageEvent<Challenge>) => {
    const { algorithm, difficulty, challenge, delimiter } = data;
    const digest = algorithms.get(algorithm.toLowerCase());
    if (!digest) return send({ error: 'Unsupported hash algorithm: ' + algorithm });
    if (!/^\d+$/.test(difficulty) || Number(difficulty) > digest.outputLen * 2) {
        return send({ error: 'Invalid Hashcash difficulty' });
    }

    const prefix = '0'.repeat(Number(difficulty));
    const encoder = new TextEncoder();
    const start = performance.now();
    let lastUpdate = start;
    for (let attempts = 1; ; attempts++) {
        const random = Math.random().toString(36).substring(2, 15);
        const proof = [difficulty, challenge, random].join(delimiter);
        const hash = bytesToHex(digest(encoder.encode(proof)));
        const now = performance.now();
        if (hash.startsWith(prefix)) {
            return send({ attempts, elapsedMs: now - start, proof });
        }
        if (now - lastUpdate >= 100) {
            send({ attempts, elapsedMs: now - start });
            lastUpdate = now;
        }
    }
};
