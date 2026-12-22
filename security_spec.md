# TinkerBlocks Classroom Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Teacher Identity**: Only verified Google accounts (`request.auth.token.email_verified == true`) whose lowercase email matches `hemantgoenka55@gmail.com` or an active `/teachers/{emailKey}` document possess `isTeacher()` privileges.
2. **Student Isolation**: Students may read/write ONLY their own `/students/{uid}`, `/users/{uid}/projects/*`, `/users/{uid}/circuits/*`, and `/users/{uid}/activity/*`. They can NEVER list `/students`, list `/registrationCodes`, list `/teachers`, or read another student's workspace.
3. **Code-Gated Self-Registration**: A `/students/{uid}` profile can ONLY be created when backed by (a) an active `class` code in `/registrationCodes/{code}`, (b) an atomically claimed `individual` code in `/registrationCodes/{code}` (`claimedByUid == request.auth.uid`), or (c) an atomically created `/claimedCodes/{code}` matching `/codeSettings/pattern` (`enabled == true`).
4. **Field-Level Grading Separation**: Students CANNOT set or alter `teacherGrade`, `teacherRemark`, `reviewedBy`, or `reviewedAt` on their own projects or circuits. Teachers CANNOT overwrite student code (`workspaceJson`), circuit parts/wires, or delete student projects/circuits; teachers can ONLY update grading fields + `updatedAt`.
5. **Append-Only Activity Log**: `/users/{uid}/activity/{eventId}` allows `create` by owner (with `createdAt == request.time`) and `get`/`list` by owner or teacher; `update` and `delete` are permanently denied.
6. **Temporal & Structural Integrity**: Every document enforces strict `keys().hasAll` + `keys().hasOnly`, bounded string/array lengths, `isValidId` path hygiene, immutable `createdAt`/`uid`/`ownerUid`, and server-enforced `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Teacher Privilege Escalation**: Student attempts `setDoc('/teachers/student_gmail_com', { active: true, ... })` -> DENIED.
2. **Unverified Email Spoofing**: User with `email: 'hemantgoenka55@gmail.com'` and `email_verified: false` attempts `list('/students')` -> DENIED.
3. **Cross-Student Roster Scraping**: Student A attempts `list('/students')` -> DENIED.
4. **Cross-Student Project Snooping**: Student A attempts `get('/users/studentB/projects/p1')` -> DENIED.
5. **Self-Grading Attack**: Student A updates `/users/studentA/projects/p1` adding `{ teacherGrade: 'A+', teacherRemark: 'Great!' }` -> DENIED by `affectedKeys().hasOnly(...)`.
6. **Registration Code Scraping**: Student A attempts `list('/registrationCodes')` -> DENIED.
7. **Forged Student Registration (No Valid Code)**: Attacker creates `/students/{uid}` with `registrationCode: 'FAKE-999'` without a valid active code or claimed lock -> DENIED.
8. **Double-Claiming Individual Code**: Student B attempts to update `/registrationCodes/TB-7A-01` where `claimedByUid == 'studentA'` -> DENIED (`existing().claimedByUid == ''`).
9. **Ghost Shadow Field Injection**: Student A creates `/users/studentA/projects/p2` with extra field `isAdmin: true` -> DENIED by `keys().hasOnly(...)`.
10. **Timestamp Spoofing**: Student A creates `/users/studentA/activity/ev1` with client timestamp instead of `serverTimestamp()` (`request.time`) -> DENIED.
11. **Path ID Poisoning**: Attacker writes `/users/studentA/projects/../../../../evil` or a 300-character ID -> DENIED by `isValidId`.
12. **Teacher Destructive Tampering**: Teacher attempts to overwrite `workspaceJson` or `delete` `/users/studentA/projects/p1` -> DENIED (`affectedKeys().hasOnly(['teacherGrade', 'teacherRemark', 'reviewedBy', 'reviewedAt', 'updatedAt'])` and `allow delete: isOwner(userId)`).
