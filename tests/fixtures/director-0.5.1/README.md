# The engine of Project Director 0.5.1, unedited

`director.ts` and `evidence.ts` exactly as released in 0.5.1, the version installed on the owner's machine (SHA-256 in `SHA256SUMS`).
`tests/review-0.6.5.test.ts` writes records with this engine in a child process and opens them with the current one, so the
upgrade that will really happen (0.5.1 to the current version) is tested on records 0.5.1 itself wrote. Records written by
0.6.0 to 0.6.5 were never installed anywhere and are not supported.
