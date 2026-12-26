# Security Specification — Game Archive (`آرشیو بازی‌ها`)

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}/...` belongs exclusively to `userId`. Only a signed-in user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true` can create, read, update, or delete records.
2. **No Public Enumeration / No PII**: `allow list` on `/users` is denied. User profiles do not store emails, phones, or addresses.
3. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` can never change after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **No Shadow Fields**: `create` enforces `hasAll` + `hasOnly`; `update` enforces `isValid[Entity](incoming())` and named action branches using `affectedKeys().hasOnly(...)`.
5. **Strict Bounds & URL Safety**: Every string and array is bounded by explicit `.size()` constraints matching `firebase-blueprint.json`. `coverUrl` only accepts `""`, HTTPS URLs, or generated local `/src/assets/images/...` asset paths.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get` / `list` on `/users/{userA}/games` → `PERMISSION_DENIED`.
2. **Owner Spoofing on Create**: User A creates game under `/users/{userA}/games/g1` with `ownerId: userB` → `PERMISSION_DENIED`.
3. **Unverified Email Write**: User A with `email_verified: false` writes a game → `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A creates a game including `{ isAdmin: true }` → `PERMISSION_DENIED`.
5. **Invalid ID Poisoning**: User A creates `/users/{userA}/games/bad id with spaces!` or a 200-char ID → `PERMISSION_DENIED`.
6. **Cover URL XSS / Data URI**: User A submits `coverUrl: "javascript:alert(1)"` or base64 data URI → `PERMISSION_DENIED`.
7. **Rating / Year Out of Bounds**: User A submits `rating: 99` or `releaseYear: 1200` → `PERMISSION_DENIED`.
8. **Notes DoS Payload**: User A submits `notes` with > 4000 characters → `PERMISSION_DENIED`.
9. **Unbounded Array Injection**: User A submits `tags` with 20 elements or non-string first element → `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: User A updates `createdAt` or `ownerId` on an existing game → `PERMISSION_DENIED`.
11. **Fake Client Timestamp**: User A sets `updatedAt` to a past client timestamp instead of `request.time` → `PERMISSION_DENIED`.
12. **Blanket User Listing**: Signed-in user runs `list` on `/users` → `PERMISSION_DENIED`.
