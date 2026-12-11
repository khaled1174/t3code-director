# The engine of Project Director 0.7.0, unedited

`director.ts` and `evidence.ts` exactly as released in 0.7.0, the version both of the owner's managers were refreshed to on
4 December 2026 and ran on (SHA-256 in `SHA256SUMS`). `tests/review-0.7.0.test.ts` writes records with this engine in a child process
and opens them with the current one, so the in-place upgrade that is supported from 0.8.0 on (0.7.0 to the current version) is tested
on records 0.7.0 itself wrote. The 0.5.1 fixture beside it stays for the test that already used it; 0.5.1 shapes are not chased further.
