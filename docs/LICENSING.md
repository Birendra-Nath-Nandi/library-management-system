# Licensing

## Current status: proprietary

**Copyright © 2026 Birendra Nath Nandi and Team. All rights reserved.**

The project has **not yet been submitted or graded**. Until it has been submitted and graded, no permission is granted to use, copy, modify, merge, publish, distribute, sublicense, sell, host or deploy the code or documentation, in whole or in part, for any purpose.

The repository is shared only so the instructor, examiners and project team can review it for academic evaluation. Viewing or cloning it does not grant any right to use it.

The full terms are in the root [LICENSE](../LICENSE).

---

## After submission and grading: MIT

Once the project has been submitted and graded, it will be released under the **MIT License** (SPDX identifier: `MIT`).

The MIT License is short and permissive. In summary, others will be allowed to:

- use, copy and modify the code,
- merge it into other projects,
- publish and distribute it,
- sublicense it,
- use it commercially,

provided they include the copyright notice and permission notice in copies or substantial portions of the software. The software is provided “as is”, without warranty.

### Relicensing steps

At that point:

1. Replace the root `LICENSE` file with the standard MIT License text.
2. Keep the copyright line: `Copyright (c) 2026 Birendra Nath Nandi and Team`.
3. Update the README licence section to say the project is MIT-licensed.
4. Change `"license"` in `package.json` from `"UNLICENSED"` to `"MIT"` (the package is also `"private": true`, which prevents accidental npm publication).
5. Optionally add an SPDX identifier to source files.

Until step 1 is complete, the proprietary terms in `LICENSE` remain in force.

---

## Why the full MIT text is not included yet

Including the complete MIT text now could make GitHub's licence detector display the repository as MIT-licensed, which would contradict the current “all rights reserved” terms. The future licence is named here for clarity, but it does not take effect until the `LICENSE` file is replaced.

---

## Third-party components

Third-party dependencies remain under their own licences (predominantly MIT, ISC or Apache-2.0). Nothing in the project licence restricts rights you already have under those licences. Their notices are shipped with the packages in `node_modules`.
